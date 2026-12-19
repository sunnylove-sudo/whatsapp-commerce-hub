import { useEffect, useState } from "react";
import { Save, Mail, Unplug, ImagePlus, X, Store, Wallet, Bot, KeyRound, ExternalLink } from "lucide-react";
import { useGetSettings, getGetSettingsQueryKey, useUpdateSettings, type Settings } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { PageHeader, Panel, ErrorBox, Rows, Field, Mono, Pill } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { api, useMe, useInvalidate } from "@/lib/api";
import { errMsg, fileToDataUrl } from "@/lib/format";

type F = { storeName: string; currency: string; greetingTemplate: string; adminPhone: string; upiId: string; paymentInstructions: string; paymentQrImage: string | null; binanceId: string; bep20Address: string; usdtRate: string; autoDeliverOnObserved: boolean };
const toF = (s: Settings): F => ({ storeName: s.storeName, currency: s.currency, greetingTemplate: s.greetingTemplate, adminPhone: s.adminPhone ?? "", upiId: s.upiId ?? "", paymentInstructions: s.paymentInstructions ?? "", paymentQrImage: s.paymentQrImage ?? null, binanceId: s.binanceId ?? "", bep20Address: s.bep20Address ?? "", usdtRate: s.usdtRate == null ? "" : String(s.usdtRate), autoDeliverOnObserved: s.autoDeliverOnObserved });
const nz = (s: string) => (s.trim() ? s.trim() : null);

function Gmail() {
  const me = useMe();
  const inv = useInvalidate();
  const { toast } = useToast();
  const [cid, setCid] = useState("");
  const [sec, setSec] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const g = me.data?.gmail;
  const run = async (k: string, fn: () => Promise<void>) => { setBusy(k); try { await fn(); } catch (e) { toast({ title: "Gmail action failed", description: errMsg(e), variant: "destructive" }); } finally { setBusy(null); } };
  return (
    <Panel title="Gmail payment matching" action={g?.connected ? <Pill tone="ok">connected</Pill> : <Pill tone="mute">not connected</Pill>}>
      {me.isLoading ? <Rows n={2} /> : me.error ? <ErrorBox error={me.error} retry={() => me.refetch()} /> : g && (
        <div className="space-y-5 p-5">
          {g.connected ? (
            <div className="flex flex-col gap-3 rounded-xl bg-secondary p-4 text-secondary-foreground sm:flex-row sm:items-center">
              <Mail className="size-5 text-primary" />
              <div className="flex-1"><div className="font-semibold" data-testid="text-gmail-email">{g.email}</div><div className="text-xs opacity-70">{g.workspace ? "Workspace account" : "Personal account"} · bank alerts are read every minute</div></div>
              <Button variant="outline" size="sm" className="border-secondary-foreground/20 bg-transparent text-secondary-foreground hover:bg-secondary-foreground/10" disabled={busy === "dc"} onClick={() => run("dc", async () => { await api("gmail/disconnect", { method: "POST" }); toast({ title: "Gmail disconnected" }); inv("/api/me", "/api/payments"); })} data-testid="button-gmail-disconnect"><Unplug className="size-4" />Disconnect</Button>
            </div>
          ) : (
            <>
              <ol className="space-y-1.5 text-sm text-muted-foreground">
                <li><Mono className="text-primary">01</Mono> Create an OAuth client (Web application) in Google Cloud Console.</li>
                <li><Mono className="text-primary">02</Mono> Add this redirect URI: <Mono className="break-all rounded bg-muted px-1.5 py-0.5 text-foreground">{g.redirectUri}</Mono></li>
                <li><Mono className="text-primary">03</Mono> Paste the client ID and secret, then connect.</li>
              </ol>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="OAuth Client ID"><Input value={cid} onChange={(e) => setCid(e.target.value)} placeholder={g.available ? "Saved. Enter to replace" : "xxxx.apps.googleusercontent.com"} data-testid="input-gmail-client-id" /></Field>
                <Field label="OAuth Client Secret"><Input type="password" value={sec} onChange={(e) => setSec(e.target.value)} placeholder={g.available ? "••••••••" : "GOCSPX-…"} data-testid="input-gmail-client-secret" /></Field>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" disabled={!cid || !sec || busy === "cred"} onClick={() => run("cred", async () => { await api("gmail/credentials", { method: "POST", body: { clientId: cid.trim(), clientSecret: sec.trim() } }); toast({ title: "Credentials saved" }); setCid(""); setSec(""); inv("/api/me"); })} data-testid="button-gmail-save-credentials"><KeyRound className="size-4" />Save credentials</Button>
                <Button disabled={!g.available || busy === "conn"} onClick={() => run("conn", async () => { const r = await api<{ url: string }>("gmail/connect"); window.location.href = r.url; })} data-testid="button-gmail-connect"><ExternalLink className="size-4" />Connect Gmail</Button>
              </div>
            </>
          )}
        </div>
      )}
    </Panel>
  );
}

export default function SettingsPage() {
  const q = useGetSettings();
  const qc = useQueryClient();
  const upd = useUpdateSettings();
  const { toast } = useToast();
  const [f, setF] = useState<F | null>(null);
  useEffect(() => { if (q.data && !f) setF(toF(q.data)); }, [q.data, f]);
  const set = <K extends keyof F>(k: K, v: F[K]) => setF((p) => (p ? { ...p, [k]: v } : p));
  const save = () => {
    if (!f) return;
    upd.mutate({ data: { storeName: f.storeName, currency: f.currency, greetingTemplate: f.greetingTemplate, adminPhone: nz(f.adminPhone), upiId: nz(f.upiId), paymentInstructions: nz(f.paymentInstructions), paymentQrImage: f.paymentQrImage, binanceId: nz(f.binanceId), bep20Address: nz(f.bep20Address), usdtRate: f.usdtRate === "" ? null : Number(f.usdtRate), autoDeliverOnObserved: f.autoDeliverOnObserved } }, {
      onSuccess: (s) => { qc.setQueryData(getGetSettingsQueryKey(), s); toast({ title: "Settings saved" }); },
      onError: (e) => toast({ title: "Couldn't save", description: errMsg(e), variant: "destructive" }),
    });
  };
  return (
    <div>
      <PageHeader eyebrow="Configuration" title="Settings" desc="How your store talks, gets paid, and checks payments." actions={<Button onClick={save} disabled={!f || upd.isPending} data-testid="button-save-settings"><Save className="size-4" />{upd.isPending ? "Saving…" : "Save changes"}</Button>} />
      {q.isLoading || (!f && !q.error) ? <Rows n={4} h="h-28" /> : q.error ? <Panel><ErrorBox error={q.error} retry={() => q.refetch()} /></Panel> : f && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            <Panel title="Store" action={<Store className="size-4 text-primary" />}>
              <div className="grid gap-4 p-5 sm:grid-cols-[1fr_120px]">
                <Field label="Store name"><Input value={f.storeName} onChange={(e) => set("storeName", e.target.value)} data-testid="input-store-name" /></Field>
                <Field label="Currency"><Input value={f.currency} onChange={(e) => set("currency", e.target.value.toUpperCase())} className="font-mono" data-testid="input-currency" /></Field>
                <div className="sm:col-span-2"><Field label="Admin WhatsApp" hint="Receives payment proofs. Can reply APPROVE or REJECT with the order number."><Input value={f.adminPhone} onChange={(e) => set("adminPhone", e.target.value)} placeholder="919812345678" className="font-mono" data-testid="input-admin-phone" /></Field></div>
              </div>
            </Panel>
            <Panel title="Bot voice" action={<Bot className="size-4 text-primary" />}>
              <div className="p-5"><Field label="Greeting template" hint="Use {name} for the customer's name."><Textarea rows={5} value={f.greetingTemplate} onChange={(e) => set("greetingTemplate", e.target.value)} data-testid="input-greeting" /></Field></div>
            </Panel>
          </div>
          <Panel title="Payments" action={<Wallet className="size-4 text-primary" />}>
            <div className="grid gap-6 p-5 lg:grid-cols-2">
              <div className="space-y-4">
                <div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">UPI</div>
                <Field label="UPI ID" hint="A QR with the exact order amount is generated per order."><Input value={f.upiId} onChange={(e) => set("upiId", e.target.value)} placeholder="store@okaxis" className="font-mono" data-testid="input-upi-id" /></Field>
                <Field label="Payment instructions"><Textarea rows={3} value={f.paymentInstructions} onChange={(e) => set("paymentInstructions", e.target.value)} data-testid="input-payment-instructions" /></Field>
                <Field label="Manual payment QR">
                  {f.paymentQrImage ? <div className="relative w-fit"><img src={f.paymentQrImage} alt="Payment QR" className="size-32 rounded-xl border border-card-border object-contain bg-card" /><button onClick={() => set("paymentQrImage", null)} className="absolute -right-2 -top-2 grid size-6 place-items-center rounded-full bg-secondary text-secondary-foreground" data-testid="button-remove-qr"><X className="size-3.5" /></button></div> :
                    <label className="press flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-dashed border-input px-4 py-3 text-sm text-muted-foreground hover:border-primary hover:text-primary"><ImagePlus className="size-4" />Upload QR image<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const file = e.target.files?.[0]; if (file) set("paymentQrImage", await fileToDataUrl(file)); }} data-testid="input-payment-qr" /></label>}
                </Field>
              </div>
              <div className="space-y-4">
                <div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">USDT</div>
                <Field label="Binance Pay ID"><Input value={f.binanceId} onChange={(e) => set("binanceId", e.target.value)} className="font-mono" data-testid="input-binance-id" /></Field>
                <Field label="BEP20 address"><Input value={f.bep20Address} onChange={(e) => set("bep20Address", e.target.value)} placeholder="0x…" className="font-mono" data-testid="input-bep20" /></Field>
                <Field label="Rate (per 1 USDT)"><Input type="number" step="0.01" value={f.usdtRate} onChange={(e) => set("usdtRate", e.target.value)} data-testid="input-usdt-rate" /></Field>
                <label className="flex items-start justify-between gap-4 rounded-xl bg-muted/60 p-4">
                  <div><div className="text-sm font-medium">Auto-deliver on observed payment</div><div className="text-xs text-muted-foreground">Release codes as soon as the gateway sees the payment, no admin review.{q.data && !q.data.autoPaymentConnected && " Gateway not configured on server."}</div></div>
                  <Switch checked={f.autoDeliverOnObserved} onCheckedChange={(v) => set("autoDeliverOnObserved", v)} data-testid="switch-auto-deliver" />
                </label>
              </div>
            </div>
          </Panel>
          <Gmail />
        </div>
      )}
    </div>
  );
}
