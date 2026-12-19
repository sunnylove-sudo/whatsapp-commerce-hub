import { useState } from "react";
import { Redirect } from "wouter";
import { ShieldCheck, Search, Pencil } from "lucide-react";
import { PageHeader, Panel, Empty, ErrorBox, Rows, Mono, Pill, Field } from "@/components/kit";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { api, useMe, useAdminUsers, usePlans, useInvalidate, type AdminUser } from "@/lib/api";
import { date, errMsg } from "@/lib/format";

function EditUser({ u, onClose }: { u: AdminUser; onClose: () => void }) {
  const plans = usePlans();
  const [f, setF] = useState({ plan: u.plan, maxNumbers: String(u.maxNumbers), maxProducts: String(u.maxProducts), activeUntil: u.activeUntil ? u.activeUntil.slice(0, 10) : "", status: u.status });
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  const inv = useInvalidate();
  const save = async () => {
    setBusy(true);
    try { await api(`admin/users/${u.id}`, { method: "PATCH", body: { plan: f.plan, maxNumbers: Number(f.maxNumbers), maxProducts: Number(f.maxProducts), activeUntil: f.activeUntil ? new Date(f.activeUntil).toISOString() : null, status: f.status } }); toast({ title: "Account updated" }); inv("/api/admin"); onClose(); }
    catch (e) { toast({ title: "Couldn't update", description: errMsg(e), variant: "destructive" }); }
    finally { setBusy(false); }
  };
  const planKeys = Array.from(new Set([u.plan, ...(plans.data?.plans.map((p) => p.key) ?? [])]));
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-card">
        <DialogHeader><DialogTitle className="font-display text-2xl">{u.name || u.email}</DialogTitle><DialogDescription>{u.email}</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Plan"><Select value={f.plan} onValueChange={(v) => setF({ ...f, plan: v })}><SelectTrigger data-testid="select-admin-plan"><SelectValue /></SelectTrigger><SelectContent>{planKeys.map((k) => <SelectItem key={k} value={k} className="capitalize">{k}</SelectItem>)}</SelectContent></Select></Field>
          <Field label="Status"><Select value={f.status} onValueChange={(v) => setF({ ...f, status: v })}><SelectTrigger data-testid="select-admin-status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="active">Active</SelectItem><SelectItem value="suspended">Suspended</SelectItem></SelectContent></Select></Field>
          <Field label="Max numbers"><Input type="number" min="0" value={f.maxNumbers} onChange={(e) => setF({ ...f, maxNumbers: e.target.value })} data-testid="input-admin-max-numbers" /></Field>
          <Field label="Max products"><Input type="number" min="0" value={f.maxProducts} onChange={(e) => setF({ ...f, maxProducts: e.target.value })} data-testid="input-admin-max-products" /></Field>
          <div className="sm:col-span-2"><Field label="Active until"><Input type="date" value={f.activeUntil} onChange={(e) => setF({ ...f, activeUntil: e.target.value })} data-testid="input-admin-active-until" /></Field></div>
        </div>
        <Button onClick={save} disabled={busy} data-testid="button-admin-save">Save account</Button>
      </DialogContent>
    </Dialog>
  );
}

export default function Admin() {
  const me = useMe();
  const q = useAdminUsers(!!me.data?.isAdmin);
  const [term, setTerm] = useState("");
  const [edit, setEdit] = useState<AdminUser | null>(null);
  if (me.data && !me.data.isAdmin) return <Redirect to="/" />;
  const rows = (q.data?.users ?? []).filter((u) => !term || `${u.email} ${u.name ?? ""}`.toLowerCase().includes(term.toLowerCase()));
  return (
    <div>
      <PageHeader eyebrow="Staff only" title="Admin" desc={`${q.data?.total ?? 0} registered merchant accounts.`} />
      <Panel>
        <div className="border-b border-card-border p-4"><div className="relative max-w-md"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search email or name" className="pl-9" data-testid="input-search-users" /></div></div>
        {q.isLoading || me.isLoading ? <Rows /> : q.error ? <ErrorBox error={q.error} retry={() => q.refetch()} /> : !rows.length ? <Empty icon={<ShieldCheck />} title="No accounts" /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground"><th className="px-5 py-3 font-normal">Account</th><th className="px-5 py-3 font-normal">Plan</th><th className="px-5 py-3 text-right font-normal">Numbers</th><th className="px-5 py-3 text-right font-normal">Products</th><th className="px-5 py-3 text-right font-normal">Orders</th><th className="px-5 py-3 font-normal">Gmail</th><th className="px-5 py-3 font-normal">Until</th><th className="px-5 py-3 font-normal">Status</th><th className="px-5 py-3" /></tr></thead>
              <tbody className="divide-y divide-card-border">
                {rows.map((u) => (
                  <tr key={u.id} className="hover:bg-muted/40" data-testid={`row-user-${u.id}`}>
                    <td className="px-5 py-3"><div className="font-medium">{u.name || "—"}</div><div className="text-xs text-muted-foreground">{u.email} · joined {date(u.createdAt)}</div></td>
                    <td className="px-5 py-3 capitalize">{u.plan}</td>
                    <td className="px-5 py-3 text-right tnum">{u.numbers}<span className="text-muted-foreground">/{u.maxNumbers}</span></td>
                    <td className="px-5 py-3 text-right tnum">{u.products}<span className="text-muted-foreground">/{u.maxProducts}</span></td>
                    <td className="px-5 py-3 text-right tnum">{u.orders}</td>
                    <td className="px-5 py-3">{u.gmail ? <Mono className="text-xs">{u.gmailEmail ?? "linked"}</Mono> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-5 py-3 whitespace-nowrap">{date(u.activeUntil)}</td>
                    <td className="px-5 py-3"><Pill status={u.status} /></td>
                    <td className="px-5 py-3"><Button size="icon" variant="ghost" onClick={() => setEdit(u)} data-testid={`button-edit-user-${u.id}`}><Pencil className="size-4" /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {edit && <EditUser u={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
