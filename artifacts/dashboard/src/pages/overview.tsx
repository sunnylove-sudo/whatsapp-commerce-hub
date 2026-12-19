import type { ReactNode } from "react";
import { Link } from "wouter";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Mail, CalendarClock, ArrowUpRight, PackageX, ReceiptText, TrendingUp } from "lucide-react";
import {
  useGetDashboardSummary, useGetSalesTrend, useGetTopProducts, useListOrders, useListProducts, useGetSettings,
} from "@workspace/api-client-react";
import { useMe } from "@/lib/api";
import { money, num, ago, date } from "@/lib/format";
import { PageHeader, Panel, Stat, Pill, Empty, ErrorBox, Rows, Mono } from "@/components/kit";
import { Skeleton } from "@/components/ui/skeleton";

function Banner({ icon, tone, title, body, href, cta }: { icon: ReactNode; tone: "hot" | "ink"; title: string; body: string; href: string; cta: string }) {
  return (
    <div className={`rise flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center ${tone === "hot" ? "bg-accent text-accent-foreground" : "bg-secondary text-secondary-foreground"}`}>
      <div className={`grid size-10 shrink-0 place-items-center rounded-xl ${tone === "hot" ? "bg-primary text-primary-foreground" : "bg-primary/20 text-primary"}`}>{icon}</div>
      <div className="flex-1"><div className="font-semibold">{title}</div><div className="text-sm opacity-75">{body}</div></div>
      <Link href={href} className="press inline-flex items-center gap-1 rounded-lg bg-background/90 px-3.5 py-2 text-sm font-medium text-foreground" data-testid={`link-banner-${href.slice(1)}`}>{cta}<ArrowUpRight className="size-3.5" /></Link>
    </div>
  );
}

export default function Overview() {
  const { data: settings } = useGetSettings();
  const cur = settings?.currency ?? "INR";
  const summary = useGetDashboardSummary();
  const trend = useGetSalesTrend();
  const top = useGetTopProducts();
  const orders = useListOrders();
  const products = useListProducts();
  const { data: me } = useMe();
  const s = summary.data;
  const low = (products.data ?? []).filter((p) => p.active && p.stock <= p.lowStockThreshold).sort((a, b) => a.stock - b.stock);
  const daysLeft = me?.activeUntil ? Math.ceil((new Date(me.activeUntil).getTime() - Date.now()) / 86400000) : null;
  const maxTop = Math.max(1, ...(top.data ?? []).map((t) => t.revenue));
  const trendData = (trend.data ?? []).slice(-14);

  return (
    <div>
      <PageHeader eyebrow={new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })} title={settings?.storeName ? `${settings.storeName}` : "Overview"} desc="Everything moving through your counter, right now." />

      <div className="mb-6 space-y-3">
        {me && !me.gmail.connected && <Banner tone="hot" icon={<Mail className="size-5" />} title="Gmail isn't connected" body="Payments won't auto-match until your bank alert inbox is linked." href="/settings" cta="Connect Gmail" />}
        {me && (me.expired || (daysLeft !== null && daysLeft <= 5)) && <Banner tone="ink" icon={<CalendarClock className="size-5" />} title={me.expired ? "Your plan has expired" : `Plan ends in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`} body={me.expired ? "The bot has stopped taking orders. Renew to resume." : `Active until ${date(me.activeUntil)}. Renew to avoid downtime.`} href="/plan" cta="Renew plan" />}
      </div>

      {summary.error ? <ErrorBox error={summary.error} retry={() => summary.refetch()} /> : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {!s ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-2xl bg-muted" />) : <>
            <Stat tone="hot" label="Total revenue" value={money(s.totalRevenue, cur)} hint={`${money(s.todayRevenue, cur)} today`} testId="text-total-revenue" />
            <Stat tone="ink" label="Orders" value={num(s.totalOrders)} hint={`${s.pendingOrders} pending · ${s.unpaidOrders} unpaid`} delay={60} testId="text-total-orders" />
            <Stat label="Customers" value={num(s.totalCustomers)} hint="unique numbers" delay={120} />
            <Stat label="Stock alerts" value={s.lowStockCount + s.outOfStockCount} hint={`${s.outOfStockCount} out · ${s.activeProducts} active products`} delay={180} />
          </>}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Panel title="Revenue · last 14 days" action={<TrendingUp className="size-4 text-primary" />} style={{ animationDelay: "120ms" }}>
          {trend.isLoading ? <Rows n={1} h="h-64" /> : trend.error ? <ErrorBox error={trend.error} retry={() => trend.refetch()} /> : (
            <div className="h-72 px-2 pb-3 pt-5">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ left: 0, right: 12, top: 4, bottom: 0 }}>
                  <defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="hsl(13 100% 56%)" stopOpacity={0.35} /><stop offset="100%" stopColor="hsl(13 100% 56%)" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid stroke="hsl(36 20% 86%)" strokeDasharray="3 4" vertical={false} />
                  <XAxis dataKey="date" tickFormatter={(d) => date(d, "d MMM")} tick={{ fontSize: 11, fill: "hsl(230 12% 40%)" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "hsl(230 12% 40%)" }} axisLine={false} tickLine={false} width={48} />
                  <Tooltip contentStyle={{ background: "hsl(231 36% 11%)", border: 0, borderRadius: 10, color: "hsl(40 40% 95%)", fontSize: 12 }} labelFormatter={(d) => date(String(d), "EEE, d MMM")} formatter={(v: number, n) => [n === "revenue" ? money(v, cur) : v, n]} />
                  <Area type="monotone" dataKey="revenue" stroke="hsl(13 100% 56%)" strokeWidth={2.5} fill="url(#rev)" />
                  <Area type="monotone" dataKey="orders" stroke="hsl(231 36% 22%)" strokeWidth={1.5} fill="transparent" strokeDasharray="4 3" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel title="Top sellers" style={{ animationDelay: "180ms" }}>
          {top.isLoading ? <Rows n={4} /> : top.error ? <ErrorBox error={top.error} retry={() => top.refetch()} /> : !top.data?.length ? <Empty icon={<TrendingUp />} title="No sales yet" desc="Your best sellers will rank here." /> : (
            <ol className="space-y-4 p-5">
              {top.data.slice(0, 6).map((t, i) => (
                <li key={t.productId} data-testid={`row-top-${t.productId}`}>
                  <div className="flex items-baseline justify-between gap-3 text-sm"><span className="truncate"><Mono className="mr-2 text-muted-foreground">0{i + 1}</Mono>{t.name}</span><span className="font-semibold tnum">{money(t.revenue, cur)}</span></div>
                  <div className="mt-1.5 flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${(t.revenue / maxTop) * 100}%` }} /></div><Mono className="text-muted-foreground">{t.unitsSold}u</Mono></div>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Panel title="Recent orders" action={<Link href="/orders" className="text-xs font-medium text-primary hover:underline" data-testid="link-all-orders">View all</Link>} style={{ animationDelay: "220ms" }}>
          {orders.isLoading ? <Rows /> : orders.error ? <ErrorBox error={orders.error} retry={() => orders.refetch()} /> : !orders.data?.length ? <Empty icon={<ReceiptText />} title="No orders yet" desc="When customers message your bot, orders appear here." /> : (
            <div className="divide-y divide-card-border">
              {orders.data.slice(0, 7).map((o) => (
                <Link key={o.id} href={`/orders?id=${o.id}`} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-muted/50" data-testid={`row-order-${o.id}`}>
                  <Mono className="w-20 shrink-0 text-foreground/70">{o.orderNumber}</Mono>
                  <div className="min-w-0 flex-1"><div className="truncate text-sm">{o.customerName || o.customerPhone}</div><div className="truncate text-xs text-muted-foreground">{o.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")}</div></div>
                  <Pill status={o.paymentStatus} />
                  <div className="w-20 text-right text-sm font-semibold tnum">{money(o.total, cur)}</div>
                  <div className="hidden w-20 text-right text-xs text-muted-foreground sm:block">{ago(o.createdAt)}</div>
                </Link>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Low stock" action={<Link href="/stock" className="text-xs font-medium text-primary hover:underline" data-testid="link-stock">Restock</Link>} style={{ animationDelay: "260ms" }}>
          {products.isLoading ? <Rows n={4} /> : products.error ? <ErrorBox error={products.error} retry={() => products.refetch()} /> : !low.length ? <Empty icon={<PackageX />} title="Shelves are full" desc="Every active product is above its threshold." /> : (
            <ul className="divide-y divide-card-border">
              {low.slice(0, 8).map((p) => (
                <li key={p.id} className="flex items-center justify-between px-5 py-3" data-testid={`row-lowstock-${p.id}`}>
                  <div className="min-w-0"><div className="truncate text-sm font-medium">{p.name}</div><div className="text-xs text-muted-foreground">threshold {p.lowStockThreshold}</div></div>
                  <span className={`font-display text-xl font-bold tnum ${p.stock === 0 ? "text-destructive" : "text-[hsl(var(--warn))]"}`}>{p.stock}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
