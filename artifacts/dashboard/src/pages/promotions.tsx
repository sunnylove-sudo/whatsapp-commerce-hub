import { useState } from "react";
import { Megaphone, Send, ImagePlus, X, Zap, Clock } from "lucide-react";
import { useListProducts } from "@workspace/api-client-react";
import { PageHeader, Panel, Empty, ErrorBox, Rows, Pill, Field } from "@/components/kit";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { api, usePromoOverview, useWaAccounts, useInvalidate } from "@/lib/api";
import { ago, errMsg, fileToDataUrl } from "@/lib/format";

/* eslint-disable @typescript-eslint/no-explicit-any */
const str = (v: any) => (v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

export default function Promotions() {
  const ov = usePromoOverview();
  const accounts = useWaAccounts();
  const products = useListProducts();
  const promoAccs = (accounts.data ?? []).filter((a) => a.role === "promo" || a.promoOn);
  const [pid, setPid] = useState("auto");
  const [accId, setAccId] = useState("all");
  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [sel, setSel] = useState<number[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const { toast } = useToast();
  const inv = useInvalidate();
  const run = async (k: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(k);
    try { await fn(); toast({ title: ok }); inv("/api/promo"); return true; }
    catch (e) { toast({ title: "Couldn't send", description: errMsg(e), variant: "destructive" }); return false; }
    finally { setBusy(null); }
  };
  const d = ov.data;
  const schedule = d?.schedule;
  return (
    <div>
      <PageHeader eyebrow="Broadcast" title="Promotions" desc="Product drops posted to your community groups on a schedule, or right now." />
      {ov.isLoading ? <Rows n={2} h="h-24" /> : ov.error ? <Panel><ErrorBox error={ov.error} retry={() => ov.refetch()} /></Panel> : d && (
        <div className="mb-6 grid gap-3 md:grid-cols-3">
          <div className="rise rounded-2xl bg-secondary p-5 text-secondary-foreground"><div className="font-mono text-[11px] uppercase tracking-widest opacity-70">Scheduler</div><div className="mt-2 flex items-center gap-2 font-display text-2xl font-bold">{d.enabled ? "Running" : "Off"}{d.enabled && <span className="relative flex size-2.5"><span className="pulse-dot absolute inset-0 rounded-full bg-primary" /><span className="relative size-2.5 rounded-full bg-primary" /></span>}</div></div>
          <div className="rise rounded-2xl border border-card-border bg-card p-5" style={{ animationDelay: "60ms" }}><div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Promo accounts</div><div className="mt-2 font-display text-2xl font-bold">{d.accounts?.length ?? 0}</div></div>
          <div className="rise rounded-2xl border border-card-border bg-card p-5" style={{ animationDelay: "120ms" }}><div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Schedule</div><div className="mt-2 flex items-start gap-2 text-sm"><Clock className="mt-0.5 size-4 shrink-0 text-primary" /><span className="line-clamp-3">{schedule == null ? "Not configured" : typeof schedule === "object" ? Object.entries(schedule).map(([k, v]) => `${k}: ${str(v)}`).join(" · ") : str(schedule)}</span></div></div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Promote a product now" action={<Zap className="size-4 text-primary" />}>
          <div className="space-y-4 p-5">
            <Field label="Product"><Select value={pid} onValueChange={setPid}><SelectTrigger data-testid="select-promo-product"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="auto">Next in rotation</SelectItem>{(products.data ?? []).filter((p) => p.active).map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.name}</SelectItem>)}</SelectContent></Select></Field>
            <Field label="Account"><Select value={accId} onValueChange={setAccId}><SelectTrigger data-testid="select-promo-account"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All promo accounts</SelectItem>{promoAccs.map((a) => <SelectItem key={a.id} value={String(a.id)}>{a.label}</SelectItem>)}</SelectContent></Select></Field>
            <Button className="w-full" disabled={busy === "now"} onClick={() => run("now", () => api("promo/send-now", { method: "POST", body: { productId: pid === "auto" ? undefined : Number(pid), accountId: accId === "all" ? undefined : Number(accId) } }), "Promotion posted")} data-testid="button-promo-send-now"><Megaphone className="size-4" />Post now</Button>
          </div>
        </Panel>

        <Panel title="Compose custom post">
          <div className="space-y-4 p-5">
            <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Weekend drop: Netflix 4K at Rs 149. Reply BUY to grab one." data-testid="input-promo-text" />
            <div className="flex items-center gap-3">
              {image ? <div className="relative"><img src={image} alt="" className="size-16 rounded-lg object-cover" /><button onClick={() => setImage(null)} className="absolute -right-2 -top-2 grid size-5 place-items-center rounded-full bg-secondary text-secondary-foreground" data-testid="button-remove-image"><X className="size-3" /></button></div> :
                <label className="press flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-input px-3 py-2 text-sm text-muted-foreground hover:border-primary hover:text-primary"><ImagePlus className="size-4" />Add image<input type="file" accept="image/*" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setImage(await fileToDataUrl(f)); }} data-testid="input-promo-image" /></label>}
            </div>
            <div>
              <div className="mb-2 text-xs font-medium text-foreground/80">Send from</div>
              {!promoAccs.length ? <p className="text-sm text-muted-foreground">No promo accounts. Set a number's role to promo on the WhatsApp page.</p> :
                <div className="flex flex-wrap gap-2">{promoAccs.map((a) => (
                  <label key={a.id} className={`press flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${sel.includes(a.id) ? "border-primary bg-accent" : "border-card-border"}`}>
                    <Checkbox checked={sel.includes(a.id)} onCheckedChange={(v) => setSel((s) => v ? [...s, a.id] : s.filter((x) => x !== a.id))} data-testid={`checkbox-promo-account-${a.id}`} />{a.label}<Pill status={a.state} />
                  </label>))}</div>}
            </div>
            <Button className="w-full" disabled={busy === "custom" || !text.trim() || !sel.length} onClick={async () => { if (await run("custom", () => api("promo/custom", { method: "POST", body: { text, image: image ?? undefined, accountIds: sel } }), "Broadcast sent")) { setText(""); setImage(null); } }} data-testid="button-promo-custom-send"><Send className="size-4" />Broadcast</Button>
          </div>
        </Panel>
      </div>

      <Panel title="Recent posts" className="mt-6">
        {!d?.recentPosts?.length ? <Empty icon={<Megaphone />} title="Nothing posted yet" desc="Scheduled and manual posts will be logged here." /> : (
          <div className="divide-y divide-card-border">
            {d.recentPosts.slice(0, 20).map((p: any, i: number) => (
              <div key={p.id ?? i} className="flex items-start gap-3 px-5 py-3 text-sm" data-testid={`row-post-${i}`}>
                <Megaphone className="mt-0.5 size-4 shrink-0 text-primary" />
                <div className="min-w-0 flex-1"><div className="font-medium">{str(p.productName ?? p.product ?? p.title ?? "Custom post")}</div><div className="line-clamp-2 text-xs text-muted-foreground">{str(p.text ?? p.body ?? p.accountLabel ?? p.groupName ?? "")}</div></div>
                <span className="shrink-0 text-xs text-muted-foreground">{ago(p.createdAt ?? p.sentAt ?? p.at)}</span>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
