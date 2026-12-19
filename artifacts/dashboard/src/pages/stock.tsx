import { useMemo, useState } from "react";
import { Upload, Layers, Trash2, Search, History } from "lucide-react";
import {
  useListProducts, useListProductCoupons, getListProductCouponsQueryKey, useAddProductCoupons, useDeleteCoupon, useListStockMovements,
} from "@workspace/api-client-react";
import { PageHeader, Panel, Empty, ErrorBox, Rows, Mono, Pill } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useInvalidate } from "@/lib/api";
import { ago, errMsg } from "@/lib/format";

export default function Stock() {
  const products = useListProducts();
  const [pid, setPid] = useState<number | null>(null);
  const productId = pid ?? products.data?.[0]?.id ?? 0;
  const product = products.data?.find((p) => p.id === productId);
  const coupons = useListProductCoupons(productId, { query: { enabled: !!productId, queryKey: getListProductCouponsQueryKey(productId) } });
  const moves = useListStockMovements();
  const add = useAddProductCoupons();
  const del = useDeleteCoupon();
  const { toast } = useToast();
  const inv = useInvalidate();
  const [codes, setCodes] = useState("");
  const [filter, setFilter] = useState<"all" | "available" | "reserved" | "sold">("available");
  const [term, setTerm] = useState("");
  const count = codes.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).length;
  const list = useMemo(() => (coupons.data ?? []).filter((c) => (filter === "all" || c.status === filter) && (!term || c.code.toLowerCase().includes(term.toLowerCase()))), [coupons.data, filter, term]);

  const upload = () => {
    if (!productId || !count) return;
    add.mutate({ id: productId, data: { codes } }, {
      onSuccess: (r) => { toast({ title: `${r.added} codes added`, description: r.skipped ? `${r.skipped} duplicates or blanks skipped` : undefined }); setCodes(""); inv("/api/products", "/api/stock-movements", "/api/dashboard"); },
      onError: (e) => toast({ title: "Upload failed", description: errMsg(e), variant: "destructive" }),
    });
  };

  return (
    <div>
      <PageHeader eyebrow="Inventory" title="Stock" desc="Paste codes in, watch them go out." />
      {products.isLoading ? <Rows n={3} h="h-24" /> : products.error ? <ErrorBox error={products.error} retry={() => products.refetch()} /> : !products.data?.length ? <Panel><Empty icon={<Layers />} title="Add a product first" desc="Codes belong to a product. Create one in Products." /></Panel> : (
        <>
          <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
            <Panel title="Bulk upload">
              <div className="space-y-4 p-5">
                <Select value={String(productId)} onValueChange={(v) => setPid(Number(v))}>
                  <SelectTrigger data-testid="select-stock-product"><SelectValue /></SelectTrigger>
                  <SelectContent>{products.data.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.name} · {p.stock} left</SelectItem>)}</SelectContent>
                </Select>
                {product && <div className="grid grid-cols-3 gap-2 text-center">
                  {[["In stock", product.stock], ["Sold", product.soldCount], ["Alert at", product.lowStockThreshold]].map(([l, v]) => <div key={l} className="rounded-xl bg-muted/70 py-3"><div className="font-display text-xl font-bold tnum">{v}</div><div className="text-[11px] text-muted-foreground">{l}</div></div>)}
                </div>}
                <Textarea value={codes} onChange={(e) => setCodes(e.target.value)} rows={9} placeholder={"ABCD-1234-EFGH\nWXYZ-5678-IJKL\nor comma, separated, codes"} className="font-mono text-xs" data-testid="input-codes" />
                <Button className="w-full" onClick={upload} disabled={!count || add.isPending} data-testid="button-upload-codes"><Upload className="size-4" />{add.isPending ? "Uploading…" : count ? `Add ${count} code${count > 1 ? "s" : ""}` : "Paste codes to add"}</Button>
              </div>
            </Panel>

            <Panel title={`Codes${product ? ` · ${product.name}` : ""}`}>
              <div className="flex flex-col gap-2 border-b border-card-border p-4 sm:flex-row">
                <div className="relative flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Find a code" className="pl-9" data-testid="input-search-codes" /></div>
                <div className="flex rounded-lg bg-muted p-1 text-xs">{(["available", "reserved", "sold", "all"] as const).map((k) => <button key={k} onClick={() => setFilter(k)} className={`press rounded-md px-2.5 py-1.5 capitalize ${filter === k ? "bg-card font-medium shadow-sm" : "text-muted-foreground"}`} data-testid={`button-coupon-filter-${k}`}>{k}</button>)}</div>
              </div>
              {coupons.isLoading ? <Rows /> : coupons.error ? <ErrorBox error={coupons.error} retry={() => coupons.refetch()} /> : !list.length ? <Empty icon={<Layers />} title="No codes" desc={filter === "available" ? "This product is out of stock. Upload codes on the left." : "Nothing in this view."} /> : (
                <div className="max-h-[440px] divide-y divide-card-border overflow-y-auto">
                  {list.map((c) => (
                    <div key={c.id} className="flex items-center gap-3 px-5 py-2.5" data-testid={`row-coupon-${c.id}`}>
                      <Mono className="flex-1 truncate">{c.code}</Mono>
                      {c.orderNumber && <Mono className="text-muted-foreground">{c.orderNumber}</Mono>}
                      <Pill status={c.status} />
                      {c.status === "available" ? <Button size="icon" variant="ghost" className="size-8 text-destructive" onClick={() => del.mutate({ id: c.id }, { onSuccess: () => { toast({ title: "Code removed" }); inv("/api/products", "/api/stock-movements"); }, onError: (e) => toast({ title: "Couldn't delete", description: errMsg(e), variant: "destructive" }) })} data-testid={`button-delete-coupon-${c.id}`}><Trash2 className="size-4" /></Button> : <span className="w-8" />}
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          <Panel title="Stock movements" className="mt-6" action={<History className="size-4 text-muted-foreground" />}>
            {moves.isLoading ? <Rows n={4} /> : moves.error ? <ErrorBox error={moves.error} retry={() => moves.refetch()} /> : !moves.data?.length ? <Empty icon={<History />} title="No movement yet" /> : (
              <div className="divide-y divide-card-border">
                {moves.data.slice(0, 30).map((m) => (
                  <div key={m.id} className="flex items-center gap-4 px-5 py-2.5 text-sm" data-testid={`row-movement-${m.id}`}>
                    <span className={`w-14 font-mono font-semibold tnum ${m.change > 0 ? "text-[hsl(var(--ok))]" : "text-primary"}`}>{m.change > 0 ? "+" : ""}{m.change}</span>
                    <span className="flex-1 truncate">{m.productName}</span>
                    <span className="hidden flex-1 truncate text-muted-foreground sm:block">{m.reason}</span>
                    <span className="text-xs text-muted-foreground">{ago(m.createdAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
