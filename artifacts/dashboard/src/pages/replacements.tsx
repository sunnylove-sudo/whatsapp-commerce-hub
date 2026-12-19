import { useState } from "react";
import { RefreshCcw, Check, X } from "lucide-react";
import { PageHeader, Panel, Empty, ErrorBox, Rows, Mono, Pill } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { api, useReplacements, useInvalidate } from "@/lib/api";
import { ago, errMsg } from "@/lib/format";

const TABS = ["pending_stock", "delivered", "rejected", "all"] as const;

export default function Replacements() {
  const q = useReplacements();
  const [tab, setTab] = useState<(typeof TABS)[number]>("pending_stock");
  const [busy, setBusy] = useState<number | null>(null);
  const { toast } = useToast();
  const inv = useInvalidate();
  const rows = (q.data ?? []).filter((r) => tab === "all" || r.status === tab);
  const count = (s: string) => (q.data ?? []).filter((r) => r.status === s).length;
  const act = async (id: number, kind: "deliver" | "reject") => {
    setBusy(id);
    try { await api(`replacements/${id}/${kind}`, { method: "POST" }); toast({ title: kind === "deliver" ? "Replacement delivered" : "Request rejected" }); inv("/api/replacements", "/api/products"); }
    catch (e) { toast({ title: "Action failed", description: errMsg(e), variant: "destructive" }); }
    finally { setBusy(null); }
  };
  return (
    <div>
      <PageHeader eyebrow="Warranty" title="Replacements" desc="Claims the bot couldn't settle on its own, usually because stock ran dry." />
      <div className="mb-4 flex gap-1 overflow-x-auto">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={`press shrink-0 rounded-full px-4 py-2 text-xs capitalize ${tab === t ? "bg-secondary text-secondary-foreground" : "bg-card text-muted-foreground border border-card-border"}`} data-testid={`button-tab-${t}`}>{t.replace("_", " ")}{t !== "all" && <span className="ml-1.5 opacity-60">{count(t)}</span>}</button>)}
      </div>
      <Panel>
        {q.isLoading ? <Rows /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : !rows.length ? <Empty icon={<RefreshCcw />} title={tab === "pending_stock" ? "No one is waiting" : "Nothing here"} desc={tab === "pending_stock" ? "All warranty claims have been handled." : undefined} /> : (
          <div className="divide-y divide-card-border">
            {rows.map((r) => (
              <div key={r.id} className="flex flex-col gap-3 px-5 py-4 md:flex-row md:items-center" data-testid={`row-replacement-${r.id}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><span className="font-medium">{r.productName}</span><Pill status={r.status} /></div>
                  <div className="mt-0.5 text-xs text-muted-foreground"><Mono>{r.orderNumber}</Mono> · {r.customerName || "Customer"} · +{r.customerPhone} · {ago(r.createdAt)}</div>
                  {r.note && <div className="mt-1 text-xs italic text-muted-foreground">{r.note}</div>}
                </div>
                {r.status === "pending_stock" && <div className="flex gap-2">
                  <Button size="sm" onClick={() => act(r.id, "deliver")} disabled={busy === r.id} data-testid={`button-deliver-${r.id}`}><Check className="size-4" />Deliver</Button>
                  <Button size="sm" variant="outline" onClick={() => act(r.id, "reject")} disabled={busy === r.id} data-testid={`button-reject-${r.id}`}><X className="size-4" />Reject</Button>
                </div>}
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
