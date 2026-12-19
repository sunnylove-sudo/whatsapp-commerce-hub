import { useState, type FormEvent } from "react";
import { Plus, Package, Pencil, Trash2, Search } from "lucide-react";
import { useListProducts, useCreateProduct, useUpdateProduct, useDeleteProduct, useGetSettings, type Product, type ProductInput } from "@workspace/api-client-react";
import { PageHeader, Panel, Empty, ErrorBox, Rows, Mono, Pill, Field } from "@/components/kit";
import { Confirm } from "@/components/confirm";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useInvalidate } from "@/lib/api";
import { money, errMsg } from "@/lib/format";

type Form = { name: string; description: string; category: string; sku: string; price: string; resellerPrice: string; warrantyDays: string; claimWindowDays: string; autoReplacement: boolean; lowStockThreshold: string; active: boolean };
const blank: Form = { name: "", description: "", category: "", sku: "", price: "", resellerPrice: "", warrantyDays: "", claimWindowDays: "7", autoReplacement: true, lowStockThreshold: "5", active: true };
const toForm = (p: Product): Form => ({ name: p.name, description: p.description ?? "", category: p.category ?? "", sku: p.sku ?? "", price: String(p.price), resellerPrice: p.resellerPrice == null ? "" : String(p.resellerPrice), warrantyDays: p.warrantyDays == null ? "" : String(p.warrantyDays), claimWindowDays: String(p.claimWindowDays), autoReplacement: p.autoReplacement, lowStockThreshold: String(p.lowStockThreshold), active: p.active });
const optNum = (s: string) => (s.trim() === "" ? null : Number(s));

function ProductDialog({ open, onOpenChange, product }: { open: boolean; onOpenChange: (v: boolean) => void; product: Product | null }) {
  const [f, setF] = useState<Form>(blank);
  const [lastKey, setLastKey] = useState<string>("");
  const key = `${open}-${product?.id ?? "new"}`;
  if (key !== lastKey) { setLastKey(key); setF(product ? toForm(product) : blank); }
  const { toast } = useToast();
  const inv = useInvalidate();
  const create = useCreateProduct();
  const update = useUpdateProduct();
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!f.name.trim() || f.price === "") { toast({ title: "Name and price are required", variant: "destructive" }); return; }
    const data: ProductInput = { name: f.name.trim(), description: f.description, category: f.category, sku: f.sku, price: Number(f.price), resellerPrice: optNum(f.resellerPrice), warrantyDays: optNum(f.warrantyDays), claimWindowDays: Number(f.claimWindowDays || 0), autoReplacement: f.autoReplacement, lowStockThreshold: Number(f.lowStockThreshold || 0), active: f.active };
    const opts = { onSuccess: () => { toast({ title: product ? "Product updated" : "Product created" }); inv("/api/products", "/api/dashboard"); onOpenChange(false); }, onError: (e: unknown) => toast({ title: "Couldn't save", description: errMsg(e), variant: "destructive" }) };
    if (product) update.mutate({ id: product.id, data }, opts); else create.mutate({ data }, opts);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto bg-card sm:max-w-2xl">
        <DialogHeader><DialogTitle className="font-display text-2xl">{product ? "Edit product" : "New product"}</DialogTitle><DialogDescription>Each coupon code you upload counts as one unit of stock.</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Field label="Name"><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Spotify Premium 3 months" data-testid="input-product-name" /></Field></div>
          <div className="sm:col-span-2"><Field label="Description"><Textarea value={f.description} onChange={(e) => set("description", e.target.value)} rows={2} data-testid="input-product-description" /></Field></div>
          <Field label="Category"><Input value={f.category} onChange={(e) => set("category", e.target.value)} placeholder="Streaming" data-testid="input-product-category" /></Field>
          <Field label="SKU"><Input value={f.sku} onChange={(e) => set("sku", e.target.value)} placeholder="SPT-3M" data-testid="input-product-sku" /></Field>
          <Field label="Price"><Input type="number" step="0.01" min="0" value={f.price} onChange={(e) => set("price", e.target.value)} data-testid="input-product-price" /></Field>
          <Field label="Reseller price" hint="Shown on reseller numbers. Blank uses price."><Input type="number" step="0.01" min="0" value={f.resellerPrice} onChange={(e) => set("resellerPrice", e.target.value)} data-testid="input-product-reseller-price" /></Field>
          <Field label="Warranty days" hint="Blank auto-detects from name. 0 means no warranty."><Input type="number" min="0" value={f.warrantyDays} onChange={(e) => set("warrantyDays", e.target.value)} data-testid="input-product-warranty" /></Field>
          <Field label="Claim window days" hint="Replacement cadence in days."><Input type="number" min="0" value={f.claimWindowDays} onChange={(e) => set("claimWindowDays", e.target.value)} data-testid="input-product-claim-window" /></Field>
          <Field label="Low stock threshold"><Input type="number" min="0" value={f.lowStockThreshold} onChange={(e) => set("lowStockThreshold", e.target.value)} data-testid="input-product-threshold" /></Field>
          <div className="space-y-3 rounded-xl bg-muted/60 p-3">
            <label className="flex items-center justify-between text-sm">Auto replacement<Switch checked={f.autoReplacement} onCheckedChange={(v) => set("autoReplacement", v)} data-testid="switch-product-autoreplace" /></label>
            <label className="flex items-center justify-between text-sm">Active in catalog<Switch checked={f.active} onCheckedChange={(v) => set("active", v)} data-testid="switch-product-active" /></label>
          </div>
          <div className="flex justify-end gap-2 sm:col-span-2"><Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button type="submit" disabled={create.isPending || update.isPending} data-testid="button-save-product">{product ? "Save changes" : "Create product"}</Button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function Products() {
  const q = useListProducts();
  const { data: settings } = useGetSettings();
  const cur = settings?.currency ?? "INR";
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [term, setTerm] = useState("");
  const { toast } = useToast();
  const inv = useInvalidate();
  const update = useUpdateProduct();
  const del = useDeleteProduct();
  const rows = (q.data ?? []).filter((p) => !term || `${p.name} ${p.category ?? ""} ${p.sku ?? ""}`.toLowerCase().includes(term.toLowerCase()));
  const openNew = () => { setEditing(null); setOpen(true); };
  return (
    <div>
      <PageHeader eyebrow="Catalog" title="Products" desc="What your bot sells, at what price, with what warranty." actions={<Button onClick={openNew} data-testid="button-new-product"><Plus className="size-4" />New product</Button>} />
      <Panel>
        <div className="border-b border-card-border p-4"><div className="relative max-w-md"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search name, category, SKU" className="pl-9" data-testid="input-search-products" /></div></div>
        {q.isLoading ? <Rows /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : !rows.length ? <Empty icon={<Package />} title={term ? "No match" : "Your shelf is empty"} desc={term ? "Try another search." : "Add your first product, then upload its codes in Stock."} action={!term && <Button onClick={openNew} data-testid="button-empty-new-product"><Plus className="size-4" />Add product</Button>} /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground"><th className="px-5 py-3 font-normal">Product</th><th className="px-5 py-3 text-right font-normal">Price</th><th className="px-5 py-3 text-right font-normal">Stock</th><th className="px-5 py-3 text-right font-normal">Sold</th><th className="px-5 py-3 font-normal">Warranty</th><th className="px-5 py-3 font-normal">Active</th><th className="px-5 py-3" /></tr></thead>
              <tbody className="divide-y divide-card-border">
                {rows.map((p) => (
                  <tr key={p.id} className={`transition-colors hover:bg-muted/40 ${p.active ? "" : "opacity-60"}`} data-testid={`row-product-${p.id}`}>
                    <td className="px-5 py-3"><div className="font-medium">{p.name}</div><div className="text-xs text-muted-foreground">{[p.category, p.sku].filter(Boolean).join(" · ") || "Uncategorised"}</div></td>
                    <td className="px-5 py-3 text-right tnum"><div className="font-semibold">{money(p.price, cur)}</div>{p.resellerPrice != null && <div className="text-xs text-muted-foreground">R {money(p.resellerPrice, cur)}</div>}</td>
                    <td className="px-5 py-3 text-right"><span className={`font-display text-lg font-bold tnum ${p.stock === 0 ? "text-destructive" : p.stock <= p.lowStockThreshold ? "text-[hsl(var(--warn))]" : ""}`}>{p.stock}</span></td>
                    <td className="px-5 py-3 text-right tnum">{p.soldCount}</td>
                    <td className="px-5 py-3">{p.effectiveWarrantyDays ? <Pill tone={p.autoReplacement ? "hot" : "mute"}>{p.effectiveWarrantyDays}d{p.autoReplacement ? ` · every ${p.claimWindowDays}d` : " · manual"}</Pill> : <Mono className="text-muted-foreground">none</Mono>}</td>
                    <td className="px-5 py-3"><Switch checked={p.active} onCheckedChange={(v) => update.mutate({ id: p.id, data: { active: v } }, { onSuccess: () => inv("/api/products", "/api/dashboard"), onError: (e) => toast({ title: "Couldn't update", description: errMsg(e), variant: "destructive" }) })} data-testid={`switch-active-${p.id}`} /></td>
                    <td className="px-5 py-3"><div className="flex justify-end gap-1">
                      <Button size="icon" variant="ghost" onClick={() => { setEditing(p); setOpen(true); }} data-testid={`button-edit-product-${p.id}`}><Pencil className="size-4" /></Button>
                      <Confirm trigger={<Button size="icon" variant="ghost" className="text-destructive" data-testid={`button-delete-product-${p.id}`}><Trash2 className="size-4" /></Button>} title={`Delete ${p.name}?`} body="Unsold codes for this product will be removed too. Past orders stay intact."
                        onConfirm={() => del.mutate({ id: p.id }, { onSuccess: () => { toast({ title: "Product deleted" }); inv("/api/products", "/api/dashboard"); }, onError: (e) => toast({ title: "Couldn't delete", description: errMsg(e), variant: "destructive" }) })} />
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <ProductDialog open={open} onOpenChange={setOpen} product={editing} />
    </div>
  );
}
