import { BufferJSON, initAuthCreds, proto, type AuthenticationCreds, type AuthenticationState, type SignalDataTypeMap } from "@whiskeysockets/baileys";
import { db, waAuthTable } from "@workspace/db";
import { eq, inArray, like, notLike } from "drizzle-orm";

// Account 1 keeps the original un-prefixed keys so the existing link survives; other accounts use "acc<id>:".
const prefixOf = (id: number) => (id === 1 ? "" : "acc" + id + ":");
const write = (key: string, data: unknown) => {
  const value = JSON.stringify(data, BufferJSON.replacer);
  return db.insert(waAuthTable).values({ key, value }).onConflictDoUpdate({ target: waAuthTable.key, set: { value } });
};

export async function hasSavedLogin(id: number) {
  const [r] = await db.select({ key: waAuthTable.key }).from(waAuthTable).where(eq(waAuthTable.key, prefixOf(id) + "creds"));
  return !!r;
}

export async function clearSavedLogin(id: number) {
  await db.delete(waAuthTable).where(id === 1 ? notLike(waAuthTable.key, "acc%:%") : like(waAuthTable.key, "acc" + id + ":%"));
}

export async function useDbAuthState(accId: number): Promise<{ state: AuthenticationState; saveCreds: () => Promise<void> }> {
  const px = prefixOf(accId);
  const [row] = await db.select().from(waAuthTable).where(eq(waAuthTable.key, px + "creds"));
  const creds: AuthenticationCreds = row ? JSON.parse(row.value, BufferJSON.reviver) : initAuthCreds();
  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const keys = ids.map((id) => px + type + "-" + id);
          const rows = keys.length ? await db.select().from(waAuthTable).where(inArray(waAuthTable.key, keys)) : [];
          const byKey = new Map(rows.map((r) => [r.key, r.value]));
          const out: { [id: string]: SignalDataTypeMap[typeof type] } = {};
          for (const id of ids) {
            const v = byKey.get(px + type + "-" + id);
            if (!v) continue;
            let parsed = JSON.parse(v, BufferJSON.reviver);
            if (type === "app-state-sync-key") parsed = proto.Message.AppStateSyncKeyData.fromObject(parsed);
            out[id] = parsed;
          }
          return out;
        },
        set: async (data) => {
          for (const type of Object.keys(data) as (keyof SignalDataTypeMap)[]) {
            for (const [id, value] of Object.entries(data[type] ?? {})) {
              if (value) await write(px + type + "-" + id, value);
              else await db.delete(waAuthTable).where(eq(waAuthTable.key, px + type + "-" + id));
            }
          }
        },
      },
    },
    saveCreds: async () => { await write(px + "creds", creds); },
  };
}
