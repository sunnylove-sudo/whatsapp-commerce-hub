import { useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useClerk, useUser } from "@clerk/react";
import {
  LayoutGrid, ReceiptText, Landmark, Users, Package, Layers, Gift, MessageCircle, Megaphone,
  RefreshCcw, Settings, Gem, ShieldCheck, LogOut, Menu, X, Ban, Lock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useMe, ApiError } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

const groups = [
  { label: "Operate", items: [
    { href: "/", label: "Overview", icon: LayoutGrid },
    { href: "/orders", label: "Orders", icon: ReceiptText },
    { href: "/payments", label: "Payments", icon: Landmark },
    { href: "/customers", label: "Customers", icon: Users },
  ] },
  { label: "Catalog", items: [
    { href: "/products", label: "Products", icon: Package },
    { href: "/stock", label: "Stock", icon: Layers },
    { href: "/giveaways", label: "Giveaways", icon: Gift },
  ] },
  { label: "Channel", items: [
    { href: "/whatsapp", label: "WhatsApp", icon: MessageCircle },
    { href: "/promotions", label: "Promotions", icon: Megaphone },
    { href: "/replacements", label: "Replacements", icon: RefreshCcw },
  ] },
  { label: "Account", items: [
    { href: "/settings", label: "Settings", icon: Settings },
    { href: "/plan", label: "My Plan", icon: Gem },
  ] },
];

export function Brand({ light = true }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <img src={`${basePath}/logo.svg`} alt="" className="size-8" />
      <div className="leading-none">
        <div className={cn("font-display text-[15px] font-bold", light ? "text-sidebar-accent-foreground" : "text-foreground")}>Commerce Hub</div>
        <div className={cn("font-mono text-[9.5px] uppercase tracking-[0.2em]", light ? "text-sidebar-foreground/50" : "text-muted-foreground")}>for WhatsApp</div>
      </div>
    </div>
  );
}

function Nav({ isAdmin, onNav }: { isAdmin: boolean; onNav: () => void }) {
  const [loc] = useLocation();
  const all = isAdmin ? [...groups, { label: "Staff", items: [{ href: "/admin", label: "Admin", icon: ShieldCheck }] }] : groups;
  return (
    <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-2">
      {all.map((g) => (
        <div key={g.label}>
          <div className="mb-1.5 px-3 font-mono text-[10px] uppercase tracking-[0.2em] text-sidebar-foreground/40">{g.label}</div>
          {g.items.map((it) => {
            const active = it.href === "/" ? loc === "/" : loc.startsWith(it.href);
            return (
              <Link key={it.href} href={it.href} onClick={onNav} data-testid={`link-nav-${it.label.toLowerCase().replace(/\s/g, "-")}`}
                className={cn("group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] transition-colors",
                  active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-sidebar-foreground/75 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground")}>
                <span className={cn("absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r bg-sidebar-primary transition-opacity", active ? "opacity-100" : "opacity-0")} />
                <it.icon className={cn("size-4 transition-colors", active ? "text-sidebar-primary" : "group-hover:text-sidebar-primary")} />
                {it.label}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function UserFooter() {
  const { user } = useUser();
  const { signOut } = useClerk();
  const { data: me } = useMe();
  const name = user?.fullName || user?.primaryEmailAddress?.emailAddress || "Merchant";
  const initials = name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");
  return (
    <div className="m-3 rounded-xl border border-sidebar-border bg-sidebar-accent/50 p-3">
      <div className="flex items-center gap-3">
        {user?.imageUrl ? <img src={user.imageUrl} alt="" className="size-9 rounded-lg object-cover" /> :
          <div className="grid size-9 place-items-center rounded-lg bg-sidebar-primary font-display text-sm font-bold text-sidebar-primary-foreground">{initials}</div>}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium text-sidebar-accent-foreground" data-testid="text-username">{name}</div>
          <div className="font-mono text-[10px] uppercase tracking-wider text-sidebar-primary">{me?.plan ?? "…"} plan</div>
        </div>
        <button onClick={() => signOut({ redirectUrl: basePath || "/" })} title="Sign out" data-testid="button-signout"
          className="press grid size-8 place-items-center rounded-md text-sidebar-foreground/60 hover:bg-sidebar hover:text-sidebar-primary">
          <LogOut className="size-4" />
        </button>
      </div>
    </div>
  );
}

function Gate({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  const { signOut } = useClerk();
  return (
    <div className="grid min-h-[100dvh] place-items-center bg-secondary px-6 text-secondary-foreground grid-paper">
      <div className="rise max-w-md text-center">
        <div className="mx-auto mb-6 grid size-16 place-items-center rounded-2xl bg-primary text-primary-foreground [&_svg]:size-7">{icon}</div>
        <h1 className="font-display text-4xl font-bold">{title}</h1>
        <p className="mt-3 text-secondary-foreground/70">{body}</p>
        <button onClick={() => signOut({ redirectUrl: basePath || "/" })} className="press mt-8 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground" data-testid="button-gate-signout">Sign out</button>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const me = useMe();
  if (me.isLoading) {
    return <div className="flex min-h-[100dvh]"><div className="hidden w-64 bg-sidebar md:block" /><div className="flex-1 space-y-4 p-10"><Skeleton className="h-10 w-64 bg-muted" /><Skeleton className="h-40 w-full bg-muted" /></div></div>;
  }
  if (me.error instanceof ApiError && me.error.status === 403) {
    return <Gate icon={<Lock />} title="Not your counter." body="This workspace belongs to another merchant. Sign in with the owner account to continue." />;
  }
  if (me.data?.status === "suspended") {
    return <Gate icon={<Ban />} title="Account paused." body="Your store has been suspended by the operator. Your bot is not replying and orders are on hold. Reach out to support to restore access." />;
  }
  const sidebar = (
    <>
      <div className="flex h-16 items-center justify-between px-5"><Link href="/" onClick={() => setOpen(false)}><Brand /></Link>
        <button className="md:hidden text-sidebar-foreground" onClick={() => setOpen(false)} data-testid="button-close-nav"><X className="size-5" /></button></div>
      <Nav isAdmin={!!me.data?.isAdmin} onNav={() => setOpen(false)} />
      <UserFooter />
    </>
  );
  return (
    <div className="min-h-[100dvh] bg-background">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-sidebar md:flex">{sidebar}</aside>
      <div className={cn("fixed inset-0 z-40 md:hidden", open ? "pointer-events-auto" : "pointer-events-none")}>
        <div className={cn("absolute inset-0 bg-secondary/60 transition-opacity", open ? "opacity-100" : "opacity-0")} onClick={() => setOpen(false)} />
        <aside className={cn("absolute inset-y-0 left-0 flex w-72 flex-col bg-sidebar transition-transform duration-300", open ? "translate-x-0" : "-translate-x-full")}>{sidebar}</aside>
      </div>
      <div className="sticky top-0 z-20 flex h-14 items-center justify-between border-b bg-background/85 px-4 backdrop-blur md:hidden">
        <Brand light={false} />
        <button onClick={() => setOpen(true)} className="press grid size-9 place-items-center rounded-lg bg-secondary text-secondary-foreground" data-testid="button-open-nav"><Menu className="size-4" /></button>
      </div>
      <main className="md:pl-64"><div className="mx-auto max-w-[1280px] px-4 py-7 md:px-10 md:py-10">{children}</div></main>
    </div>
  );
}
