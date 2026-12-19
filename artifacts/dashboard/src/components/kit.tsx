import type { ReactNode, CSSProperties } from "react";
import { AlertTriangle, RotateCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

export function PageHeader({ eyebrow, title, desc, actions }: { eyebrow?: string; title: string; desc?: string; actions?: ReactNode }) {
  return (
    <header className="rise mb-7 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div>
        {eyebrow && <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.18em] text-primary">{eyebrow}</div>}
        <h1 className="font-display text-3xl font-bold md:text-[2.4rem] leading-none" data-testid="text-page-title">{title}</h1>
        {desc && <p className="mt-2 max-w-xl text-sm text-muted-foreground">{desc}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ children, className, style, title, action }: { children: ReactNode; className?: string; style?: CSSProperties; title?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cn("rise rounded-2xl border border-card-border bg-card", className)} style={style}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 border-b border-card-border px-5 py-3.5">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.08em] text-foreground/80">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone = "default", delay = 0, testId }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "hot" | "ink"; delay?: number; testId?: string }) {
  return (
    <div
      className={cn("rise lift rounded-2xl border p-5",
        tone === "hot" && "border-transparent bg-primary text-primary-foreground",
        tone === "ink" && "border-transparent bg-secondary text-secondary-foreground",
        tone === "default" && "border-card-border bg-card")}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className={cn("font-mono text-[11px] uppercase tracking-[0.16em]", tone === "default" ? "text-muted-foreground" : "opacity-75")}>{label}</div>
      <div className="mt-3 font-display text-3xl font-bold tnum" data-testid={testId}>{value}</div>
      {hint && <div className={cn("mt-1.5 text-xs", tone === "default" ? "text-muted-foreground" : "opacity-80")}>{hint}</div>}
    </div>
  );
}

const pillTones: Record<string, string> = {
  ok: "bg-[hsl(var(--ok)/.12)] text-[hsl(var(--ok))]",
  warn: "bg-[hsl(var(--warn)/.14)] text-[hsl(36_80%_32%)]",
  bad: "bg-destructive/10 text-destructive",
  hot: "bg-primary/12 text-accent-foreground",
  mute: "bg-muted text-muted-foreground",
  ink: "bg-secondary text-secondary-foreground",
};
const statusTone: Record<string, keyof typeof pillTones> = {
  paid: "ok", delivered: "ok", connected: "ok", active: "ok", available: "ok",
  submitted: "warn", pending: "warn", pending_stock: "warn", connecting: "warn", qr: "warn", reserved: "warn", confirmed: "hot", shipped: "hot",
  failed: "bad", cancelled: "bad", rejected: "bad", suspended: "bad", unpaid: "mute", disconnected: "mute", sold: "ink", paused: "mute",
};
export function Pill({ children, tone, status, className }: { children?: ReactNode; tone?: keyof typeof pillTones; status?: string; className?: string }) {
  const t = tone ?? (status ? statusTone[status] ?? "mute" : "mute");
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium capitalize whitespace-nowrap", pillTones[t], className)} data-testid={status ? `status-${status}` : undefined}>
      <span className="size-1.5 rounded-full bg-current" />
      {children ?? status?.replace(/_/g, " ")}
    </span>
  );
}

export function Empty({ icon, title, desc, action }: { icon: ReactNode; title: string; desc?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="relative mb-5 grid size-16 place-items-center rounded-2xl border border-dashed border-primary/40 bg-accent/60 text-primary [&_svg]:size-7">
        {icon}
        <span className="absolute -right-1 -top-1 size-3 rounded-full bg-primary" />
      </div>
      <div className="font-display text-lg font-bold">{title}</div>
      {desc && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{desc}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorBox({ error, retry }: { error?: unknown; retry?: () => void }) {
  return (
    <div className="m-4 flex flex-col items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 sm:flex-row sm:items-center">
      <AlertTriangle className="size-5 shrink-0 text-destructive" />
      <div className="flex-1 text-sm"><b>Could not load this.</b> <span className="text-muted-foreground">{error instanceof Error ? error.message : "The server didn't answer."}</span></div>
      {retry && <button onClick={retry} className="press inline-flex items-center gap-1.5 rounded-lg bg-secondary px-3 py-1.5 text-xs font-medium text-secondary-foreground" data-testid="button-retry"><RotateCw className="size-3.5" />Retry</button>}
    </div>
  );
}

export function Rows({ n = 5, h = "h-12" }: { n?: number; h?: string }) {
  return <div className="space-y-2 p-4">{Array.from({ length: n }).map((_, i) => <Skeleton key={i} className={cn(h, "rounded-xl bg-muted")} style={{ opacity: 1 - i * 0.14 }} />)}</div>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-foreground/80">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  );
}

export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("font-mono text-[12px] tracking-tight", className)}>{children}</span>;
}
