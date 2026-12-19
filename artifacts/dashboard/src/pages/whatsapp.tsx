import { useMemo, useState, useEffect, useRef } from "react";
import { Plus, Smartphone, Power, PowerOff, Trash2, Settings2, Send, MessageCircle, QrCode, Bot } from "lucide-react";
import {
  useGetWhatsappStatus, getGetWhatsappStatusQueryKey, useConnectWhatsapp, useDisconnectWhatsapp, useSimulateIncomingMessage,
  useListWhatsappMessages, getListWhatsappMessagesQueryKey,
} from "@workspace/api-client-react";
import { PageHeader, Panel, Empty, ErrorBox, Rows, Mono, Pill, Field } from "@/components/kit";
import { Confirm } from "@/components/confirm";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { api, useWaAccounts, usePromoGroups, useInvalidate, type WaAccount } from "@/lib/api";
import { ago, date, errMsg } from "@/lib/format";

const ROLES = ["customer", "reseller", "promo"] as const;

function AddDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const [label, setLabel] = useState("");
  const [role, setRole] = useState<string>("customer");
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const inv = useInvalidate();
  const submit = async () => {
    if (!label.trim()) return;
    setBusy(true);
    try { await api("whatsapp/accounts", { method: "POST", body: { label: label.trim(), role } }); toast({ title: "Number added", description: "Hit Connect to pair it." }); inv("/api/whatsapp", "/api/me"); setLabel(""); onOpenChange(false); }
    catch (e) { toast({ title: "Couldn't add number", description: errMsg(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card">
        <DialogHeader><DialogTitle className="font-display text-2xl">Link a number</DialogTitle><DialogDescription>Each number can serve customers, resellers, or post promotions.</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <Field label="Label"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Main store line" data-testid="input-account-label" /></Field>
          <Field label="Role">
            <div className="grid grid-cols-3 gap-2">{ROLES.map((r) => <button key={r} type="button" onClick={() => setRole(r)} className={`press rounded-xl border p-3 text-sm capitalize ${role === r ? "border-primary bg-accent text-accent-foreground" : "border-card-border"}`} data-testid={`button-role-${r}`}>{r}</button>)}</div>
          </Field>
          <Button className="w-full" onClick={submit} disabled={busy || !label.trim()} data-testid="button-create-account">Add number</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ acc, onClose }: { acc: WaAccount; onClose: () => void }) {
  const [f, setF] = useState({ label: acc.label, role: acc.role, replyOn: acc.replyOn, promoOn: acc.promoOn, promoGroupJid: acc.promoGroupJid ?? "", promoAudience: acc.promoAudience ?? "customer" });
  const groups = usePromoGroups(acc.state === "connected" ? acc.id : null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const inv = useInvalidate();
  const save = async () => {
    setBusy(true);
    const g = groups.data?.find((x) => x.jid === f.promoGroupJid);
    try {
      await api(`whatsapp/accounts/${acc.id}`, { method: "PATCH", body: { ...f, promoGroupJid: f.promoGroupJid || null, promoGroupName: g?.name ?? acc.promoGroupName ?? null } });
      toast({ title: "Number updated" }); inv("/api/whatsapp"); onClose();
    } catch (e) { toast({ title: "Couldn't save", description: errMsg(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-card">
        <DialogHeader><DialogTitle className="font-display text-2xl">{acc.label}</DialogTitle><DialogDescription>{acc.phone ? `+${acc.phone}` : "Not paired yet"}</DialogDescription></DialogHeader>
        <div className="space-y-4">
          <Field label="Label"><Input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} data-testid="input-edit-label" /></Field>
          <Field label="Role"><Select value={f.role} onValueChange={(v) => setF({ ...f, role: v })}><SelectTrigger data-testid="select-edit-role"><SelectValue /></SelectTrigger><SelectContent>{ROLES.map((r) => <SelectItem key={r} value={r} className="capitalize">{r}</SelectItem>)}</SelectContent></Select></Field>
          <div className="space-y-3 rounded-xl bg-muted/60 p-3">
            <label className="flex items-center justify-between text-sm">Bot replies on this number<Switch checked={f.replyOn} onCheckedChange={(v) => setF({ ...f, replyOn: v })} data-testid="switch-reply-on" /></label>
            <label className="flex items-center justify-between text-sm">Scheduled promotions<Switch checked={f.promoOn} onCheckedChange={(v) => setF({ ...f, promoOn: v })} data-testid="switch-promo-on" /></label>
          </div>
          <Field label="Promo group" hint={acc.state !== "connected" ? "Connect the number to load its groups." : undefined}>
            <Select value={f.promoGroupJid || "none"} onValueChange={(v) => setF({ ...f, promoGroupJid: v === "none" ? "" : v })} disabled={acc.state !== "connected"}>
              <SelectTrigger data-testid="select-promo-group"><SelectValue placeholder={acc.promoGroupName ?? "Choose a group"} /></SelectTrigger>
              <SelectContent><SelectItem value="none">No group</SelectItem>{acc.promoGroupJid && !groups.data?.some((g) => g.jid === acc.promoGroupJid) && <SelectItem value={acc.promoGroupJid}>{acc.promoGroupName ?? acc.promoGroupJid}</SelectItem>}{(groups.data ?? []).map((g) => <SelectItem key={g.jid} value={g.jid}>{g.name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Promo audience" hint="Which price list promotions show.">
            <Select value={f.promoAudience} onValueChange={(v) => setF({ ...f, promoAudience: v })}><SelectTrigger data-testid="select-promo-audience"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="customer">Customer prices</SelectItem><SelectItem value="reseller">Reseller prices</SelectItem></SelectContent></Select>
          </Field>
          <Button className="w-full" onClick={save} disabled={busy} data-testid="button-save-account">Save</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function AccountCard({ a, i }: { a: WaAccount; i: number }) {
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const inv = useInvalidate();
  const act = async (path: string, method: string, ok: string) => {
    setBusy(true);
    try { await api(path, { method }); toast({ title: ok }); inv("/api/whatsapp", "/api/me"); }
    catch (e) { toast({ title: "Action failed", description: errMsg(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const live = a.state === "connected";
  return (
    <div className="rise lift flex flex-col rounded-2xl border border-card-border bg-card" style={{ animationDelay: `${i * 60}ms` }} data-testid={`card-account-${a.id}`}>
      <div className="flex items-start justify-between gap-3 p-5">
        <div className="flex items-center gap-3">
          <div className={`grid size-10 place-items-center rounded-xl ${live ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}><Smartphone className="size-5" /></div>
          <div><div className="font-semibold">{a.label}</div><Mono className="text-muted-foreground">{a.phone ? `+${a.phone}` : "unpaired"}</Mono></div>
        </div>
        <Pill status={a.state} />
      </div>
      <div className="flex flex-wrap gap-1.5 px-5"><Pill tone="ink">{a.role}</Pill>{a.replyOn && <Pill tone="ok">replies on</Pill>}{a.promoOn && <Pill tone="hot">promo{a.promoGroupName ? ` · ${a.promoGroupName}` : ""}</Pill>}</div>
      {a.state === "qr" && a.qr && (
        <div className="m-5 mb-0 rounded-xl bg-secondary p-4 text-center text-secondary-foreground">
          <img src={a.qr} alt="Scan to pair" className="mx-auto size-48 rounded-lg bg-[hsl(40_45%_98%)] p-2" data-testid={`img-qr-${a.id}`} />
          <div className="mt-3 text-xs opacity-75">WhatsApp → Linked devices → Link a device</div>
        </div>
      )}
      {a.state === "connecting" && <div className="m-5 mb-0 flex items-center gap-2 rounded-xl bg-muted p-3 text-sm"><QrCode className="size-4 animate-pulse text-primary" />Preparing QR code…</div>}
      {a.message && <p className="px-5 pt-3 text-xs text-muted-foreground">{a.message}</p>}
      <div className="mt-auto flex items-center gap-1 border-t border-card-border p-3 pt-3 mt-5">
        {live || a.state === "qr" || a.state === "connecting"
          ? <Button size="sm" variant="outline" onClick={() => act(`whatsapp/accounts/${a.id}/disconnect`, "POST", "Disconnected")} disabled={busy} data-testid={`button-disconnect-${a.id}`}><PowerOff className="size-4" />Disconnect</Button>
          : <Button size="sm" onClick={() => act(`whatsapp/accounts/${a.id}/connect`, "POST", "Pairing started")} disabled={busy} data-testid={`button-connect-${a.id}`}><Power className="size-4" />Connect</Button>}
        <Button size="sm" variant="ghost" onClick={() => setEdit(true)} data-testid={`button-edit-account-${a.id}`}><Settings2 className="size-4" />Edit</Button>
        <div className="flex-1" />
        <Confirm trigger={<Button size="icon" variant="ghost" className="text-destructive" data-testid={`button-delete-account-${a.id}`}><Trash2 className="size-4" /></Button>} title={`Remove ${a.label}?`} body="The session is logged out and the bot stops replying from this number." action="Remove" onConfirm={() => act(`whatsapp/accounts/${a.id}`, "DELETE", "Number removed")} />
      </div>
      {edit && <EditDialog acc={a} onClose={() => setEdit(false)} />}
    </div>
  );
}

function Simulator() {
  const [phone, setPhone] = useState("919812345678");
  const [name, setName] = useState("Test buyer");
  const [text, setText] = useState("");
  const [active, setActive] = useState<string | null>(null);
  const all = useListWhatsappMessages(undefined, { query: { refetchInterval: 5000, queryKey: getListWhatsappMessagesQueryKey() } });
  const threadPhone = active ?? phone;
  const thread = useListWhatsappMessages({ phone: threadPhone }, { query: { enabled: !!threadPhone, refetchInterval: 4000, queryKey: getListWhatsappMessagesQueryKey({ phone: threadPhone }) } });
  const sim = useSimulateIncomingMessage();
  const inv = useInvalidate();
  const { toast } = useToast();
  const endRef = useRef<HTMLDivElement>(null);
  const convos = useMemo(() => {
    const m = new Map<string, { phone: string; last: string; at: string }>();
    for (const x of all.data ?? []) { const c = m.get(x.phone); if (!c || new Date(x.createdAt) > new Date(c.at)) m.set(x.phone, { phone: x.phone, last: x.body, at: x.createdAt }); }
    return [...m.values()].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  }, [all.data]);
  const msgs = useMemo(() => [...(thread.data ?? [])].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()), [thread.data]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  const send = () => {
    if (!text.trim() || !phone.trim()) return;
    sim.mutate({ data: { phone: phone.trim(), name: name || undefined, text } }, {
      onSuccess: () => { setText(""); setActive(phone.trim()); inv("/api/whatsapp/messages", "/api/orders", "/api/dashboard"); },
      onError: (e) => toast({ title: "Simulator failed", description: errMsg(e), variant: "destructive" }),
    });
  };
  return (
    <Panel title="Conversations & simulator" action={<Bot className="size-4 text-primary" />} className="overflow-hidden">
      <div className="grid md:grid-cols-[260px_1fr]">
        <div className="max-h-[560px] overflow-y-auto border-b border-card-border md:border-b-0 md:border-r">
          {all.isLoading ? <Rows n={4} /> : all.error ? <ErrorBox error={all.error} retry={() => all.refetch()} /> : !convos.length ? <div className="p-6 text-center text-sm text-muted-foreground">No conversations yet. Send a test message.</div> :
            convos.map((c) => (
              <button key={c.phone} onClick={() => { setActive(c.phone); setPhone(c.phone); }} className={`w-full border-b border-card-border px-4 py-3 text-left transition-colors ${threadPhone === c.phone ? "bg-accent" : "hover:bg-muted/50"}`} data-testid={`button-thread-${c.phone}`}>
                <div className="flex justify-between"><Mono className="font-semibold">+{c.phone}</Mono><span className="text-[10px] text-muted-foreground">{ago(c.at)}</span></div>
                <div className="mt-0.5 truncate text-xs text-muted-foreground">{c.last}</div>
              </button>
            ))}
        </div>
        <div className="flex h-[560px] flex-col bg-[hsl(40_30%_92%)]">
          <div className="flex gap-2 border-b border-card-border bg-card p-3">
            <Input value={phone} onChange={(e) => { setPhone(e.target.value); setActive(null); }} placeholder="Phone" className="font-mono" data-testid="input-sim-phone" />
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" data-testid="input-sim-name" />
          </div>
          <div className="flex-1 space-y-2 overflow-y-auto p-4">
            {thread.isLoading ? <Rows n={3} h="h-10" /> : !msgs.length ? <div className="grid h-full place-items-center text-center text-sm text-muted-foreground"><div><MessageCircle className="mx-auto mb-2 size-6" />Say "hi" to see how your bot greets a customer.</div></div> :
              msgs.map((m) => (
                <div key={m.id} className={`flex ${m.direction === "in" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[78%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-[13px] shadow-sm ${m.direction === "in" ? "rounded-tr-sm bg-secondary text-secondary-foreground" : "rounded-tl-sm bg-card"}`} data-testid={`msg-${m.id}`}>
                    {m.body}<div className="mt-1 text-right text-[10px] opacity-50">{date(m.createdAt, "HH:mm")}</div>
                  </div>
                </div>
              ))}
            <div ref={endRef} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2 border-t border-card-border bg-card p-3">
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type as the customer…" data-testid="input-sim-text" />
            <Button type="submit" size="icon" disabled={sim.isPending || !text.trim()} data-testid="button-sim-send"><Send className="size-4" /></Button>
          </form>
        </div>
      </div>
    </Panel>
  );
}

export default function Whatsapp() {
  const accounts = useWaAccounts();
  const status = useGetWhatsappStatus({ query: { refetchInterval: 5000, queryKey: getGetWhatsappStatusQueryKey() } });
  const connect = useConnectWhatsapp();
  const disconnect = useDisconnectWhatsapp();
  const inv = useInvalidate();
  const { toast } = useToast();
  const [adding, setAdding] = useState(false);
  const s = status.data;
  const live = (accounts.data ?? []).filter((a) => a.state === "connected").length;
  return (
    <div>
      <PageHeader eyebrow="Channel" title="WhatsApp" desc={`${live} of ${accounts.data?.length ?? 0} numbers live.`} actions={<Button onClick={() => setAdding(true)} data-testid="button-add-number"><Plus className="size-4" />Add number</Button>} />
      {s && (
        <div className="rise mb-6 flex flex-col gap-3 rounded-2xl bg-secondary p-4 text-secondary-foreground sm:flex-row sm:items-center">
          <span className="relative flex size-3">{s.state === "connected" && <span className="pulse-dot absolute inset-0 rounded-full bg-primary" />}<span className={`relative size-3 rounded-full ${s.state === "connected" ? "bg-primary" : "bg-secondary-foreground/30"}`} /></span>
          <div className="flex-1 text-sm"><b className="capitalize">{s.mode === "simulator" ? "Simulator mode" : `Primary session ${s.state}`}</b><span className="opacity-70"> · {s.message ?? (s.phone ? `+${s.phone}` : "No live account linked yet")}</span></div>
          {s.state === "connected"
            ? <Button size="sm" variant="outline" className="border-secondary-foreground/20 bg-transparent text-secondary-foreground hover:bg-secondary-foreground/10" disabled={disconnect.isPending} onClick={() => disconnect.mutate(undefined, { onSuccess: () => inv("/api/whatsapp"), onError: (e) => toast({ title: "Failed", description: errMsg(e), variant: "destructive" }) })} data-testid="button-primary-disconnect">Disconnect primary</Button>
            : <Button size="sm" disabled={connect.isPending} onClick={() => connect.mutate(undefined, { onSuccess: () => inv("/api/whatsapp"), onError: (e) => toast({ title: "Failed", description: errMsg(e), variant: "destructive" }) })} data-testid="button-primary-connect">Connect primary</Button>}
          {s.state === "qr" && s.qr && <img src={s.qr} alt="QR" className="size-28 rounded-lg bg-[hsl(40_45%_98%)] p-1.5" />}
        </div>
      )}
      {accounts.isLoading ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"><Rows n={1} h="h-56" /><Rows n={1} h="h-56" /></div> : accounts.error ? <Panel><ErrorBox error={accounts.error} retry={() => accounts.refetch()} /></Panel> : !accounts.data?.length ? (
        <Panel><Empty icon={<Smartphone />} title="No numbers linked" desc="Add your first WhatsApp number and scan the QR to start taking orders." action={<Button onClick={() => setAdding(true)} data-testid="button-empty-add-number"><Plus className="size-4" />Add number</Button>} /></Panel>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{accounts.data.map((a, i) => <AccountCard key={a.id} a={a} i={i} />)}</div>
      )}
      <div className="mt-8"><Simulator /></div>
      <AddDialog open={adding} onOpenChange={setAdding} />
    </div>
  );
}
