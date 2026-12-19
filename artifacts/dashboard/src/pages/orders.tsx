import { useEffect, useMemo, useState } from "react";
import { useSearch, useLocation } from "wouter";
import { Search, ReceiptText, Check, X, Copy, Phone, Save } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import {
  useListOrders, useGetOrder, getGetOrderQueryKey, useUpdateOrderStatus, useApproveOrderPayment, useRejectOrderPayment, useGetSettings,
  type OrderStatus,
} from "@workspace/api-client-react";
import { PageHeader, Panel, Empty, ErrorBox, Rows, Mono, Pill } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { api, useInvalidate } from "@/lib/api";
import { money, ago, date, errMsg } from "@/lib/format";

const STATUSES: OrderStatus[] = ["pending", "confirmed", "shipped", "delivered", "cancelled"];
const FILTERS = ["all", ...STATUSES] as const;

function ReplacementPhone({ id }: { id: number }) {
  const { toast } = useToast();
  const q = useQuery({ queryKey: ["/api/orders/replacement-phone", id], queryFn: () => api<{ phone: string | null }>(`orders/${id}/replacement-phone`) });
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setVal(q.data?.phone ?? ""); }, [q.data?.phone]);
  const save = async () => {
    setBusy(true);
    try { await api(`orders/${id}/replacement-phone`, { method: "PUT", body: { phone: val } }); toast({ title: "Replacement number saved" }); q.refetch(); }
    catch (e) { toast({ title: "Couldn't save", description: errMsg(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  return (
    <div>
      <div className="mb-2 font-mono text-[10.5px] uppercase tracking-widest text-muted-foreground">Replacement phone</div>
      <div className="flex gap-2">
        <div className="relative flex-1"><Phone className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder={q.isLoading ? "Loading…" : "Same as customer"} value={val} onChange={(e) => setVal(e.target.value)} data-testid="input-replacement-phone" /></div>
        <Button variant="secondary" onClick={save} disabled={busy || q.isLoading} data-testid="button-save-replacement-phone"><Save className="size-4" />Save</Button>
      </div>
      <p className="mt-1.5 text-[11px] text-muted-foreground">Warranty replacements for this order are sent to this number.</p>
    </div>
  );
}

function OrderDetail({ id, cur, onClose }: { id: number; cur: string; onClose: () => void }) {
  const { toast } = useToast();
  const inv = useInvalidate();
  const q = useGetOrder(id, { query: { enabled: !!id, queryKey: getGetOrderQueryKey(id) } });
  const status = useUpdateOrderStatus();
  const approve = useApproveOrderPayment();
  const reject = useRejectOrderPayment();
  const done = (t: string) => ({ onSuccess: () => { toast({ title: t }); inv("/api/orders", "/api/dashboard", "/api/products", "/api/customers"); }, onError: (e: unknown) => toast({ title: "Action failed", description: errMsg(e), variant: "destructive" }) });
  const o = q.data;
  return (
    <SheetContent className="w-full overflow-y-auto border-l-card-border bg-background sm:max-w-lg">
      <SheetHeader className="text-left">
        <SheetTitle className="font-display text-2xl">{o ? <Mono className="text-2xl">{o.orderNumber}</Mono> : "Order"}</SheetTitle>
        <SheetDescription>{o ? `${o.customerName || "Customer"} · +${o.customerPhone.replace(/^\+/, "")} · ${date(o.createdAt, "d MMM, HH:mm")}` : "Loading order…"}</SheetDescription>
      </SheetHeader>
      {q.isLoading ? <div className="mt-6 space-y-3"><Skeleton className="h-24 bg-muted" /><Skeleton className="h-40 bg-muted" /></div> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : o && (
        <div className="mt-6 space-y-6">
          <div className="flex flex-wrap items-center gap-2"><Pill status={o.status} /><Pill status={o.paymentStatus}>payment {o.paymentStatus}</Pill>{o.paidAt && <span className="text-xs text-muted-foreground">paid {ago(o.paidAt)}</span>}</div>

          {(o.paymentStatus === "submitted" || o.paymentStatus === "unpaid") && (
            <div className="rounded-2xl bg-secondary p-4 text-secondary-foreground">
              <div className="text-sm font-semibold">{o.paymentStatus === "submitted" ? "Customer says they paid" : "Awaiting payment"}</div>
              {o.paymentNote && <div className="mt-2 rounded-lg bg-secondary-foreground/10 p-2.5"><Mono>{o.paymentNote}</Mono></div>}
              <div className="mt-3 flex gap-2">
                <Button className="flex-1" onClick={() => approve.mutate({ id }, done("Payment approved, codes delivered"))} disabled={approve.isPending} data-testid="button-approve-payment"><Check className="size-4" />Approve</Button>
                <Button variant="outline" className="flex-1 border-secondary-foreground/20 bg-transparent text-secondary-foreground hover:bg-secondary-foreground/10" onClick={() => reject.mutate({ id }, done("Payment rejected"))} disabled={reject.isPending} data-testid="button-reject-payment"><X className="size-4" />Reject</Button>
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 font-mono text-[10.5px] uppercase tracking-widest text-muted-foreground">Items</div>
            <div className="divide-y divide-card-border rounded-xl border border-card-border bg-card">
              {o.items.map((it, i) => <div key={i} className="flex justify-between px-4 py-2.5 text-sm"><span>{it.quantity} x {it.name}</span><span className="tnum">{money(it.unitPrice * it.quantity, cur)}</span></div>)}
              <div className="flex justify-between px-4 py-3 font-semibold"><span>Total</span><span className="tnum text-primary" data-testid="text-order-total">{money(o.total, cur)}</span></div>
            </div>
          </div>

          <div>
            <div className="mb-2 font-mono text-[10.5px] uppercase tracking-widest text-muted-foreground">Coupon codes ({o.coupons.length})</div>
            {!o.coupons.length ? <div className="rounded-xl border border-dashed border-card-border p-4 text-center text-sm text-muted-foreground">No codes reserved yet.</div> : (
              <div className="space-y-1.5">
                {o.coupons.map((c, i) => (
                  <button key={i} onClick={() => { navigator.clipboard?.writeText(c.code); toast({ title: "Code copied" }); }} className="press group flex w-full items-center justify-between rounded-lg border border-dashed border-primary/40 bg-accent/40 px-3 py-2 text-left" data-testid={`button-copy-code-${i}`}>
                    <div><div className="text-[11px] text-muted-foreground">{c.productName}</div><Mono className="font-semibold text-accent-foreground">{c.code}</Mono></div>
                    <Copy className="size-4 text-muted-foreground group-hover:text-primary" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 font-mono text-[10.5px] uppercase tracking-widest text-muted-foreground">Order status</div>
            <Select value={o.status} onValueChange={(v) => status.mutate({ id, data: { status: v as OrderStatus } }, done(`Marked ${v}`))}>
              <SelectTrigger data-testid="select-order-status"><SelectValue /></SelectTrigger>
              <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}</SelectContent>
            </Select>
          </div>

          <ReplacementPhone id={id} />
          <Button variant="ghost" className="w-full" onClick={onClose} data-testid="button-close-order">Close</Button>
        </div>
      )}
    </SheetContent>
  );
}

export default function Orders() {
  const search = useSearch();
  const [, setLoc] = useLocation();
  const selected = Number(new URLSearchParams(search).get("id")) || null;
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");
  const [pay, setPay] = useState<"all" | "submitted" | "unpaid" | "paid">("all");
  const [term, setTerm] = useState("");
  const q = useListOrders(filter === "all" ? undefined : { status: filter });
  const { data: settings } = useGetSettings();
  const cur = settings?.currency ?? "INR";
  const rows = useMemo(() => {
    const t = term.toLowerCase();
    return (q.data ?? []).filter((o) => (pay === "all" || o.paymentStatus === pay) && (!t || o.orderNumber.toLowerCase().includes(t) || o.customerPhone.includes(t) || (o.customerName ?? "").toLowerCase().includes(t)));
  }, [q.data, term, pay]);
  const awaiting = (q.data ?? []).filter((o) => o.paymentStatus === "submitted").length;

  return (
    <div>
      <PageHeader eyebrow="Ledger" title="Orders" desc={awaiting ? `${awaiting} payment proof${awaiting > 1 ? "s" : ""} waiting for your review.` : "Every order your bot has taken."} />
      <Panel>
        <div className="space-y-3 border-b border-card-border p-4">
          <div className="flex flex-col gap-3 md:flex-row">
            <div className="relative flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Order number, phone or name" className="pl-9" data-testid="input-search-orders" /></div>
            <Select value={pay} onValueChange={(v) => setPay(v as typeof pay)}>
              <SelectTrigger className="md:w-48" data-testid="select-payment-filter"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="all">Any payment</SelectItem><SelectItem value="submitted">Needs review</SelectItem><SelectItem value="unpaid">Unpaid</SelectItem><SelectItem value="paid">Paid</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="flex gap-1 overflow-x-auto">
            {FILTERS.map((f) => <button key={f} onClick={() => setFilter(f)} data-testid={`button-filter-${f}`} className={`press shrink-0 rounded-full px-3.5 py-1.5 text-xs capitalize transition-colors ${filter === f ? "bg-secondary text-secondary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}>{f}</button>)}
          </div>
        </div>
        {q.isLoading ? <Rows n={7} /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : !rows.length ? <Empty icon={<ReceiptText />} title="Nothing here" desc={term || filter !== "all" || pay !== "all" ? "No orders match these filters." : "Orders show up the moment a customer checks out in chat."} /> : (
          <div className="divide-y divide-card-border">
            {rows.map((o, i) => (
              <button key={o.id} onClick={() => setLoc(`/orders?id=${o.id}`)} className="rise grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 text-left transition-colors hover:bg-muted/50 md:grid-cols-[110px_1fr_120px_110px_100px]" style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }} data-testid={`row-order-${o.id}`}>
                <Mono className="font-semibold">{o.orderNumber}</Mono>
                <div className="col-span-2 min-w-0 md:col-span-1 order-3 md:order-none"><div className="truncate text-sm">{o.customerName || `+${o.customerPhone}`}</div><div className="truncate text-xs text-muted-foreground">{o.items.map((x) => `${x.quantity}x ${x.name}`).join(", ")}</div></div>
                <div className="hidden md:block"><Pill status={o.paymentStatus} /></div>
                <div className="hidden md:block"><Pill status={o.status} /></div>
                <div className="text-right"><div className="font-semibold tnum">{money(o.total, cur)}</div><div className="text-[11px] text-muted-foreground">{ago(o.createdAt)}</div></div>
              </button>
            ))}
          </div>
        )}
      </Panel>
      <Sheet open={!!selected} onOpenChange={(v) => !v && setLoc("/orders")}>
        {selected && <OrderDetail id={selected} cur={cur} onClose={() => setLoc("/orders")} />}
      </Sheet>
    </div>
  );
}
