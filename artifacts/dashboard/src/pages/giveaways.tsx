import { useState } from "react";
import { Gift, Plus, Trash2 } from "lucide-react";
import { useListProducts } from "@workspace/api-client-react";
import { PageHeader, Panel, Empty, ErrorBox, Rows, Mono, Pill, Field } from "@/components/kit";
import { Confirm } from "@/components/confirm";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { api, useGiveaways, useInvalidate } from "@/lib/api";
import { ago, errMsg } from "@/lib/format";

export default function Giveaways() {
  const q = useGiveaways();
  const products = useListProducts();
  const [code, setCode] = useState("");
  const [pid, setPid] = useState("");
  const [limit, setLimit] = useState("50");
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const inv = useInvalidate();
  const call = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast({ title: ok }); inv("/api/giveaways", "/api/products"); return true; }
    catch (e) { toast({ title: "Action failed", description: errMsg(e), variant: "destructive" }); return false; }
  };
  const create = async () => {
    if (!code.trim() || !pid) return;
    setBusy(true);
    if (await call(() => api("giveaways", { method: "POST", body: { code: code.trim().toUpperCase(), productId: Number(pid), limit: Number(limit) } }), "Giveaway live")) setCode("");
    setBusy(false);
  };
  return (
    <div>
      <PageHeader eyebrow="Growth" title="Giveaways" desc="Customers send /redeem CODE and get a free code until the limit runs out." />
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <Panel title="New campaign" className="h-fit">
          <div className="space-y-4 p-5">
            <Field label="Redeem code" hint={`Customers type /redeem ${code.trim().toUpperCase() || "CODE"}`}><Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="DIWALI25" className="font-mono uppercase" data-testid="input-giveaway-code" /></Field>
            <Field label="Product"><Select value={pid} onValueChange={setPid}><SelectTrigger data-testid="select-giveaway-product"><SelectValue placeholder="Choose product" /></SelectTrigger><SelectContent>{(products.data ?? []).map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.name} · {p.stock} in stock</SelectItem>)}</SelectContent></Select></Field>
            <Field label="User limit"><Input type="number" min="1" value={limit} onChange={(e) => setLimit(e.target.value)} data-testid="input-giveaway-limit" /></Field>
            <Button className="w-full" onClick={create} disabled={busy || !code.trim() || !pid} data-testid="button-create-giveaway"><Plus className="size-4" />Launch giveaway</Button>
          </div>
        </Panel>
        <Panel title="Campaigns">
          {q.isLoading ? <Rows /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : !q.data?.length ? <Empty icon={<Gift />} title="No giveaways yet" desc="A free code is the fastest way to grow a WhatsApp list." /> : (
            <div className="divide-y divide-card-border">
              {q.data.map((g) => {
                const pct = Math.min(100, (g.redeemed / Math.max(1, g.limit)) * 100);
                return (
                  <div key={g.id} className="px-5 py-4" data-testid={`row-giveaway-${g.id}`}>
                    <div className="flex items-center gap-3">
                      <Mono className="rounded-md bg-secondary px-2 py-1 font-semibold text-secondary-foreground">{g.code}</Mono>
                      <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{g.productName}</div><div className="text-xs text-muted-foreground">created {ago(g.createdAt)}</div></div>
                      <Pill status={g.active ? "active" : "paused"} />
                      <Switch checked={g.active} onCheckedChange={(v) => call(() => api(`giveaways/${g.id}`, { method: "PATCH", body: { active: v } }), v ? "Resumed" : "Paused")} data-testid={`switch-giveaway-${g.id}`} />
                      <Confirm trigger={<Button size="icon" variant="ghost" className="text-destructive" data-testid={`button-delete-giveaway-${g.id}`}><Trash2 className="size-4" /></Button>} title={`Delete ${g.code}?`} body="Customers will no longer be able to redeem this code." onConfirm={() => call(() => api(`giveaways/${g.id}`, { method: "DELETE" }), "Giveaway deleted")} />
                    </div>
                    <div className="mt-3 flex items-center gap-3"><div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div><Mono className="tnum">{g.redeemed}/{g.limit}</Mono></div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
