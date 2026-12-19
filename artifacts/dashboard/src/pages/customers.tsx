import { useMemo, useState } from "react";
import { Search, Users } from "lucide-react";
import { useListCustomers, useGetSettings } from "@workspace/api-client-react";
import { PageHeader, Panel, Empty, ErrorBox, Rows, Mono } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { money, ago } from "@/lib/format";

export default function Customers() {
  const q = useListCustomers();
  const { data: settings } = useGetSettings();
  const cur = settings?.currency ?? "INR";
  const [term, setTerm] = useState("");
  const [sort, setSort] = useState<"spent" | "orders" | "recent">("recent");
  const rows = useMemo(() => {
    const t = term.toLowerCase();
    const list = (q.data ?? []).filter((c) => !t || c.phone.includes(t) || (c.name ?? "").toLowerCase().includes(t));
    return [...list].sort((a, b) => sort === "spent" ? b.totalSpent - a.totalSpent : sort === "orders" ? b.orderCount - a.orderCount : new Date(b.lastOrderAt ?? 0).getTime() - new Date(a.lastOrderAt ?? 0).getTime());
  }, [q.data, term, sort]);
  return (
    <div>
      <PageHeader eyebrow="Directory" title="Customers" desc={`${q.data?.length ?? 0} people have ordered through your bot.`} />
      <Panel>
        <div className="flex flex-col gap-3 border-b border-card-border p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search by phone or name" className="pl-9" data-testid="input-search-customers" /></div>
          <div className="flex rounded-lg bg-muted p-1 text-xs">
            {(["recent", "spent", "orders"] as const).map((k) => <button key={k} onClick={() => setSort(k)} data-testid={`button-sort-${k}`} className={`press rounded-md px-3 py-1.5 capitalize ${sort === k ? "bg-card font-medium shadow-sm" : "text-muted-foreground"}`}>{k}</button>)}
          </div>
        </div>
        {q.isLoading ? <Rows /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : !rows.length ? <Empty icon={<Users />} title={term ? "No match" : "No customers yet"} desc={term ? "Try a different number or name." : "Customers are created automatically on their first order."} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground"><th className="px-5 py-3 font-normal">Customer</th><th className="px-5 py-3 font-normal">Phone</th><th className="px-5 py-3 text-right font-normal">Orders</th><th className="px-5 py-3 text-right font-normal">Spent</th><th className="px-5 py-3 text-right font-normal">Last order</th></tr></thead>
              <tbody className="divide-y divide-card-border">
                {rows.map((c) => (
                  <tr key={c.id} className="transition-colors hover:bg-muted/40" data-testid={`row-customer-${c.id}`}>
                    <td className="px-5 py-3"><div className="flex items-center gap-3"><div className="grid size-8 place-items-center rounded-lg bg-secondary text-xs font-bold text-secondary-foreground">{(c.name || c.phone).slice(0, 2).toUpperCase()}</div>{c.name || <span className="text-muted-foreground">Unnamed</span>}</div></td>
                    <td className="px-5 py-3"><Mono>+{c.phone.replace(/^\+/, "")}</Mono></td>
                    <td className="px-5 py-3 text-right tnum">{c.orderCount}</td>
                    <td className="px-5 py-3 text-right font-semibold tnum">{money(c.totalSpent, cur)}</td>
                    <td className="px-5 py-3 text-right text-muted-foreground">{ago(c.lastOrderAt)}</td>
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
