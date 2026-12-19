import { Link } from "wouter";
import { Inbox, Mail, RefreshCw } from "lucide-react";
import { useGetSettings } from "@workspace/api-client-react";
import { usePaymentEmails, useMe } from "@/lib/api";
import { PageHeader, Panel, Empty, ErrorBox, Rows, Mono, Pill } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { money, ago, date } from "@/lib/format";

export default function Payments() {
  const q = usePaymentEmails();
  const { data: me } = useMe();
  const { data: settings } = useGetSettings();
  const cur = settings?.currency ?? "INR";
  const d = q.data;
  const matched = d?.emails.filter((e) => e.orderNumber).length ?? 0;
  return (
    <div>
      <PageHeader eyebrow="Gmail watcher" title="Payments" desc="Bank alerts read from your inbox and matched to orders by amount and UTR."
        actions={<Button variant="outline" onClick={() => q.refetch()} disabled={q.isFetching} data-testid="button-refresh-payments"><RefreshCw className={`size-4 ${q.isFetching ? "animate-spin" : ""}`} />Refresh</Button>} />
      <div className="mb-6 grid gap-3 md:grid-cols-3">
        <div className="rise flex items-center gap-4 rounded-2xl bg-secondary p-5 text-secondary-foreground">
          <span className="relative flex size-3">{d?.active && <span className="pulse-dot absolute inset-0 rounded-full bg-primary" />}<span className={`relative size-3 rounded-full ${d?.active ? "bg-primary" : "bg-secondary-foreground/30"}`} /></span>
          <div><div className="font-display text-xl font-bold" data-testid="status-watcher">{q.isLoading ? "Checking…" : d?.active ? "Watching inbox" : "Watcher idle"}</div><div className="text-xs opacity-70">{me?.gmail.email ?? "No inbox linked"} · checked {ago(d?.lastChecked)}</div></div>
        </div>
        <div className="rise rounded-2xl border border-card-border bg-card p-5" style={{ animationDelay: "60ms" }}><div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Emails parsed</div><div className="mt-2 font-display text-3xl font-bold tnum">{d?.emails.length ?? 0}</div></div>
        <div className="rise rounded-2xl border border-card-border bg-card p-5" style={{ animationDelay: "120ms" }}><div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Matched to orders</div><div className="mt-2 font-display text-3xl font-bold tnum text-primary">{matched}</div></div>
      </div>
      {d?.lastError && <div className="rise mb-6 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><b className="text-destructive">Last error:</b> {d.lastError}</div>}
      <Panel title="Incoming payment emails">
        {q.isLoading ? <Rows /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : !d?.emails.length ? (
          <Empty icon={me?.gmail.connected ? <Inbox /> : <Mail />} title={me?.gmail.connected ? "Inbox is quiet" : "Connect Gmail to start"} desc={me?.gmail.connected ? "New UPI credit alerts will show up here within a minute." : "Link the inbox that receives your bank's UPI credit alerts."}
            action={!me?.gmail.connected && <Link href="/settings" className="press rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground" data-testid="link-connect-gmail">Open settings</Link>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground"><th className="px-5 py-3 font-normal">Received</th><th className="px-5 py-3 font-normal">UTR</th><th className="px-5 py-3 text-right font-normal">Amount</th><th className="px-5 py-3 font-normal">Order</th></tr></thead>
              <tbody className="divide-y divide-card-border">
                {d.emails.map((e) => (
                  <tr key={e.id} className="hover:bg-muted/40" data-testid={`row-payment-${e.id}`}>
                    <td className="px-5 py-3"><div>{date(e.receivedAt, "d MMM, HH:mm")}</div><div className="text-xs text-muted-foreground">{ago(e.receivedAt)}</div></td>
                    <td className="px-5 py-3"><Mono>{e.utr ?? "—"}</Mono></td>
                    <td className="px-5 py-3 text-right font-semibold tnum">{money(e.amount, cur)}</td>
                    <td className="px-5 py-3">{e.orderNumber ? <Pill tone="ok"><Mono>{e.orderNumber}</Mono></Pill> : <Pill tone="mute">unmatched</Pill>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
