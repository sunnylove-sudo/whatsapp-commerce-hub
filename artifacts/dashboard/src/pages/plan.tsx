import { useState } from "react";
import { Gem, Check, QrCode, Bitcoin, Copy, X } from "lucide-react";
import { PageHeader, Panel, ErrorBox, Rows, Mono, Pill } from "@/components/kit";
import { Confirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { api, usePlans, useMe, useInvalidate, type BuyResp, type Plan } from "@/lib/api";
import { money, date, ago, errMsg } from "@/lib/format";

function CopyRow({ label, value }: { label: string; value: string }) {
  const { toast } = useToast();
  return (
    <button onClick={() => { navigator.clipboard?.writeText(value); toast({ title: `${label} copied` }); }} className="press flex w-full items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2.5 text-left" data-testid={`button-copy-${label.toLowerCase().replace(/\s/g, "-")}`}>
      <div className="min-w-0"><div className="text-[11px] text-muted-foreground">{label}</div><Mono className="block truncate">{value}</Mono></div><Copy className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

export default function PlanPage() {
  const q = usePlans();
  const { data: me } = useMe();
  const inv = useInvalidate();
  const { toast } = useToast();
  const [buy, setBuy] = useState<{ plan: Plan; res: BuyResp } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const start = async (plan: Plan, method: "upi" | "usdt") => {
    setBusy(plan.key + method);
    try { const res = await api<BuyResp>("plans/buy", { method: "POST", body: { planKey: plan.key, method } }); setBuy({ plan, res }); inv("/api/plans"); }
    catch (e) { toast({ title: "Couldn't start purchase", description: errMsg(e), variant: "destructive" }); }
    finally { setBusy(null); }
  };
  const cancel = async () => {
    try { await api("plans/cancel", { method: "POST" }); toast({ title: "Pending order cancelled" }); setBuy(null); inv("/api/plans"); }
    catch (e) { toast({ title: "Couldn't cancel", description: errMsg(e), variant: "destructive" }); }
  };
  const d = q.data;
  const cur = d?.plans.find((p) => p.key === d.current.plan);
  return (
    <div>
      <PageHeader eyebrow="Billing" title="My plan" desc="Pay in UPI or USDT. Plans activate automatically once the payment is matched." />
      {q.isLoading ? <Rows n={3} h="h-32" /> : q.error ? <Panel><ErrorBox error={q.error} retry={() => q.refetch()} /></Panel> : d && (
        <>
          <div className="rise relative mb-6 overflow-hidden rounded-3xl bg-secondary p-7 text-secondary-foreground">
            <div className="absolute -right-10 -top-10 size-56 rounded-full border-[30px] border-primary/25" />
            <div className="relative grid gap-6 md:grid-cols-[1fr_auto_auto_auto] md:items-end">
              <div><div className="font-mono text-[11px] uppercase tracking-[0.2em] text-primary">Current plan</div><div className="mt-2 font-display text-4xl font-extrabold capitalize" data-testid="text-current-plan">{cur?.name ?? d.current.plan}</div>
                <div className="mt-1 text-sm opacity-70">{d.current.expired ? "Expired" : "Active until"} {date(d.current.activeUntil)}{d.lastPaidAt && ` · last paid ${ago(d.lastPaidAt)}`}</div></div>
              <div><div className="text-xs opacity-60">Numbers</div><div className="font-display text-2xl font-bold tnum">{me?.numbers ?? "–"}<span className="opacity-50">/{me?.maxNumbers ?? cur?.maxNumbers ?? "–"}</span></div></div>
              <div><div className="text-xs opacity-60">Products</div><div className="font-display text-2xl font-bold tnum">{me?.products ?? "–"}<span className="opacity-50">/{me?.maxProducts ?? cur?.maxProducts ?? "–"}</span></div></div>
              <div>{d.current.expired ? <Pill tone="bad">expired</Pill> : <Pill tone="ok">active</Pill>}</div>
            </div>
          </div>

          {d.open && (
            <div className="rise mb-6 flex flex-col gap-3 rounded-2xl border border-primary/40 bg-accent p-4 text-accent-foreground sm:flex-row sm:items-center">
              <div className="flex-1 text-sm"><b>Pending purchase:</b> {d.plans.find((p) => p.key === d.open?.planKey)?.name ?? d.open.planKey} · exact amount <Mono className="font-semibold">{money(d.open.amount)}</Mono></div>
              <Confirm trigger={<Button size="sm" variant="outline" data-testid="button-cancel-plan-order"><X className="size-4" />Cancel order</Button>} title="Cancel pending purchase?" body="If you already paid, wait for it to match instead." action="Cancel order" onConfirm={cancel} />
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {d.plans.map((p, i) => {
              const isCur = p.key === d.current.plan;
              return (
                <div key={p.key} className={`rise lift flex flex-col rounded-2xl border p-6 ${isCur ? "border-primary bg-card ring-2 ring-primary/20" : "border-card-border bg-card"}`} style={{ animationDelay: `${i * 70}ms` }} data-testid={`card-plan-${p.key}`}>
                  <div className="flex items-center justify-between"><div className="font-display text-xl font-bold">{p.name}</div>{isCur && <Pill tone="hot">current</Pill>}</div>
                  <div className="mt-4 flex items-baseline gap-1"><span className="font-display text-4xl font-extrabold tnum">{money(p.price)}</span><span className="text-sm text-muted-foreground">/ {p.days} days</span></div>
                  <ul className="mt-5 space-y-2 text-sm">
                    {[`${p.maxNumbers} WhatsApp numbers`, `${p.maxProducts} products`, "Gmail payment matching", "Instant code delivery"].map((t) => <li key={t} className="flex items-center gap-2"><Check className="size-4 text-primary" />{t}</li>)}
                  </ul>
                  <div className="mt-6 grid flex-1 grid-cols-2 items-end gap-2">
                    <Button onClick={() => start(p, "upi")} disabled={!!busy} data-testid={`button-buy-upi-${p.key}`}><QrCode className="size-4" />UPI</Button>
                    <Button variant="secondary" onClick={() => start(p, "usdt")} disabled={!!busy || !d.usdt} data-testid={`button-buy-usdt-${p.key}`}><Bitcoin className="size-4" />USDT</Button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
      <Dialog open={!!buy} onOpenChange={(v) => !v && setBuy(null)}>
        <DialogContent className="bg-card">
          {buy && <>
            <DialogHeader><DialogTitle className="font-display text-2xl flex items-center gap-2"><Gem className="size-5 text-primary" />{buy.plan.name}</DialogTitle><DialogDescription>Send the exact amount. Your plan activates automatically once the payment is matched.</DialogDescription></DialogHeader>
            <div className="rounded-2xl bg-secondary p-5 text-center text-secondary-foreground"><div className="font-mono text-[11px] uppercase tracking-widest opacity-70">Pay exactly</div><div className="mt-1 font-display text-4xl font-extrabold tnum" data-testid="text-pay-amount">{buy.res.method === "usdt" ? `${buy.res.amount} USDT` : money(buy.res.amount)}</div></div>
            {buy.res.method === "upi" ? (
              <div className="space-y-3"><img src={buy.res.qr} alt="UPI QR" className="mx-auto size-56 rounded-xl border border-card-border bg-[hsl(40_45%_98%)] p-2" data-testid="img-plan-qr" /><CopyRow label="UPI ID" value={buy.res.upiId} /></div>
            ) : (
              <div className="space-y-2">{buy.res.address && <CopyRow label="BEP20 address" value={buy.res.address} />}{buy.res.binanceId && <CopyRow label="Binance ID" value={buy.res.binanceId} />}</div>
            )}
            <div className="flex gap-2"><Button variant="ghost" className="flex-1" onClick={cancel} data-testid="button-cancel-purchase">Cancel purchase</Button><Button className="flex-1" onClick={() => setBuy(null)} data-testid="button-done-purchase">I've paid</Button></div>
          </>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
