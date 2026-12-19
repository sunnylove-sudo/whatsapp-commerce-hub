import { Link } from "wouter";
import { ArrowRight, Check, Mail, QrCode, Zap, Smartphone, ShieldCheck, Layers, Bitcoin, RefreshCcw } from "lucide-react";
import { Brand } from "@/components/app-shell";

const chat = [
  { d: "in", t: "hi, need 2x Spotify 3M" },
  { d: "out", t: "Order #WA-4182 · 2 x Spotify Premium 3M\nTotal: Rs 418\nPay to UPI below, exact amount please." },
  { d: "in", t: "paid, UTR 3127 9045 1182" },
  { d: "out", t: "Payment matched from Gmail in 6s.\nYour codes:\nSPT-9KQ2-XM71\nSPT-4HD8-PL03" },
];

const features = [
  { icon: Smartphone, title: "Many numbers, one brain", body: "Link customer, reseller and promo numbers. Each replies with its own prices and rules." },
  { icon: Mail, title: "Gmail does the checking", body: "Bank alerts land in your inbox. We read the UTR and amount, match the order, release the codes." },
  { icon: Zap, title: "Codes out in seconds", body: "Stock is a list of codes. One sold, one sent. Reserved codes never double-ship." },
  { icon: Bitcoin, title: "UPI and USDT", body: "Exact-amount UPI QR per order, or BEP20 / Binance Pay at your own rate." },
  { icon: RefreshCcw, title: "Warranty on autopilot", body: "Replacement windows per product. The bot handles claims and re-delivers from stock." },
  { icon: Layers, title: "Promos that post themselves", body: "Schedule product drops into your community groups, or blast a custom post now." },
];

export default function Landing() {
  return (
    <div className="min-h-[100dvh] bg-background text-foreground overflow-x-hidden">
      <header className="sticky top-0 z-30 border-b border-border/60 bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
          <Brand light={false} />
          <div className="flex items-center gap-2">
            <Link href="/sign-in" className="press rounded-lg px-3.5 py-2 text-sm font-medium hover:bg-muted" data-testid="link-signin">Sign in</Link>
            <Link href="/sign-up" className="press rounded-lg bg-secondary px-4 py-2 text-sm font-medium text-secondary-foreground" data-testid="link-signup">Open a store</Link>
          </div>
        </div>
      </header>

      <section className="relative">
        <div className="absolute inset-0 grid-paper [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="relative mx-auto grid max-w-6xl gap-14 px-5 pb-20 pt-16 md:grid-cols-[1.15fr_.85fr] md:pt-24">
          <div>
            <div className="rise inline-flex items-center gap-2 rounded-full border border-primary/30 bg-accent px-3 py-1 font-mono text-[11px] uppercase tracking-[0.16em] text-accent-foreground">
              <span className="relative flex size-2"><span className="pulse-dot absolute inset-0 rounded-full bg-primary" /><span className="relative size-2 rounded-full bg-primary" /></span>
              Bot online · 3 numbers live
            </div>
            <h1 className="rise mt-6 font-display text-[clamp(2.8rem,7vw,5.6rem)] font-extrabold leading-[0.92]" style={{ animationDelay: "80ms" }}>
              Sell codes in chat.<br /><span className="text-primary">Get paid</span> while<br />you sleep.
            </h1>
            <p className="rise mt-6 max-w-lg text-lg text-muted-foreground" style={{ animationDelay: "160ms" }}>
              The operations console for digital-goods merchants on WhatsApp. Orders come in through your bot, UPI and USDT payments match from Gmail, coupon codes go out instantly.
            </p>
            <div className="rise mt-9 flex flex-wrap gap-3" style={{ animationDelay: "240ms" }}>
              <Link href="/sign-up" className="press group inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3.5 font-medium text-primary-foreground" data-testid="link-hero-signup">
                Start selling <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <Link href="/sign-in" className="press inline-flex items-center rounded-xl border border-foreground/15 px-6 py-3.5 font-medium hover:bg-card" data-testid="link-hero-signin">I already have a store</Link>
            </div>
            <dl className="rise mt-12 grid max-w-md grid-cols-3 gap-6" style={{ animationDelay: "320ms" }}>
              {[["6.4s", "median pay-to-code"], ["0", "manual UTR checks"], ["24/7", "bot uptime"]].map(([v, l]) => (
                <div key={l}><dt className="font-display text-2xl font-bold">{v}</dt><dd className="text-xs text-muted-foreground">{l}</dd></div>
              ))}
            </dl>
          </div>

          <div className="rise relative mx-auto w-full max-w-[340px]" style={{ animationDelay: "200ms" }}>
            <div className="absolute -inset-6 -z-10 rotate-6 rounded-[2.5rem] bg-primary/90" />
            <div className="rounded-[2.2rem] border-[6px] border-secondary bg-secondary p-1 shadow-2xl">
              <div className="rounded-[1.8rem] bg-[hsl(40_30%_93%)] overflow-hidden">
                <div className="flex items-center gap-2.5 bg-secondary px-4 py-3 text-secondary-foreground">
                  <img src={`${import.meta.env.BASE_URL}logo.svg`} className="size-7" alt="" />
                  <div><div className="text-sm font-semibold">Pixel Vault Store</div><div className="text-[10px] opacity-60">bot · online</div></div>
                </div>
                <div className="space-y-2.5 p-3.5">
                  {chat.map((m, i) => (
                    <div key={i} className={`rise flex ${m.d === "out" ? "justify-start" : "justify-end"}`} style={{ animationDelay: `${600 + i * 450}ms` }}>
                      <div className={`max-w-[82%] whitespace-pre-line rounded-2xl px-3 py-2 text-[12.5px] leading-snug ${m.d === "out" ? "rounded-tl-sm bg-card" : "rounded-tr-sm bg-secondary text-secondary-foreground"}`}>
                        {m.t.split("\n").map((l, j) => <div key={j} className={/^[A-Z]{3}-/.test(l) ? "font-mono text-primary font-semibold" : ""}>{l}</div>)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="border-y border-secondary bg-secondary py-3.5 text-secondary-foreground overflow-hidden">
        <div className="marquee flex w-max gap-10 font-mono text-xs uppercase tracking-[0.2em]">
          {Array.from({ length: 2 }).flatMap((_, k) => ["Netflix codes", "Steam wallet", "Spotify premium", "Canva pro", "ChatGPT plus", "Game top-ups", "VPN keys", "Gift cards"].map((t) => (
            <span key={t + k} className="flex items-center gap-10">{t}<span className="text-primary">/</span></span>
          )))}
        </div>
      </div>

      <section className="mx-auto max-w-6xl px-5 py-24">
        <div className="mb-14 max-w-2xl">
          <div className="font-mono text-xs uppercase tracking-[0.2em] text-primary">How a sale flows</div>
          <h2 className="mt-3 font-display text-4xl font-bold md:text-5xl">Four steps. You touch none of them.</h2>
        </div>
        <ol className="grid gap-px overflow-hidden rounded-2xl border border-card-border bg-card-border md:grid-cols-4">
          {[["01", "Customer messages", "Your bot greets, shows the catalog and takes the order."], ["02", "Exact-amount QR", "A UPI QR with the paisa-precise total, or USDT details."], ["03", "Gmail match", "The bank alert arrives. UTR and amount are matched to the order."], ["04", "Code delivered", "The next unsold code is sent in chat and marked sold."]].map(([n, t, b]) => (
            <li key={n} className="bg-card p-7">
              <div className="font-mono text-sm text-primary">{n}</div>
              <div className="mt-6 font-display text-xl font-bold">{t}</div>
              <p className="mt-2 text-sm text-muted-foreground">{b}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="bg-secondary py-24 text-secondary-foreground">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="max-w-2xl font-display text-4xl font-bold md:text-5xl">Everything a code shop needs. <span className="text-primary">Nothing it doesn't.</span></h2>
          <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="group">
                <div className="grid size-11 place-items-center rounded-xl border border-secondary-foreground/15 text-primary transition-colors group-hover:bg-primary group-hover:text-primary-foreground"><f.icon className="size-5" /></div>
                <h3 className="mt-5 font-display text-lg font-bold">{f.title}</h3>
                <p className="mt-2 text-sm text-secondary-foreground/65">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-24 md:grid-cols-2 md:items-center">
        <div>
          <div className="font-mono text-xs uppercase tracking-[0.2em] text-primary">The console</div>
          <h2 className="mt-3 font-display text-4xl font-bold">One screen for the whole counter.</h2>
          <ul className="mt-8 space-y-3.5">
            {["Approve or reject payment proofs in one tap", "Bulk-paste 500 codes, duplicates skipped", "Low-stock alerts before customers notice", "Live QR pairing for every number", "Bot simulator to test replies before going live"].map((t) => (
              <li key={t} className="flex items-start gap-3 text-sm"><span className="mt-0.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground"><Check className="size-3" /></span>{t}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-card-border bg-card p-5 shadow-[0_30px_60px_-30px_hsl(var(--foreground)/.35)]">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-primary p-4 text-primary-foreground"><div className="font-mono text-[10px] uppercase tracking-widest opacity-75">Today</div><div className="mt-2 font-display text-2xl font-bold">Rs 18,742</div></div>
            <div className="rounded-xl bg-secondary p-4 text-secondary-foreground"><div className="font-mono text-[10px] uppercase tracking-widest opacity-75">Orders</div><div className="mt-2 font-display text-2xl font-bold">63</div></div>
          </div>
          <div className="mt-4 space-y-2">
            {[["WA-4182", "Spotify 3M", "paid"], ["WA-4181", "Steam Rs 500", "submitted"], ["WA-4180", "Canva Pro 1Y", "paid"]].map(([o, p, s]) => (
              <div key={o} className="flex items-center justify-between rounded-lg bg-background px-3 py-2.5 text-sm"><span className="font-mono text-xs">{o}</span><span className="text-muted-foreground">{p}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] ${s === "paid" ? "bg-[hsl(var(--ok)/.12)] text-[hsl(var(--ok))]" : "bg-[hsl(var(--warn)/.14)] text-[hsl(36_80%_32%)]"}`}>{s}</span></div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-dashed border-primary/40 bg-accent/50 px-3 py-2.5 text-xs text-accent-foreground"><QrCode className="size-4" /> Payment Rs 209 matched · UTR 312790451182</div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-24">
        <div className="relative overflow-hidden rounded-3xl bg-primary px-8 py-16 text-primary-foreground md:px-16">
          <div className="absolute -right-16 -top-16 size-72 rounded-full border-[40px] border-primary-foreground/10" />
          <ShieldCheck className="size-8" />
          <h2 className="mt-5 max-w-xl font-display text-4xl font-bold md:text-5xl">Your next order is already typing.</h2>
          <p className="mt-3 max-w-md opacity-85">Link a number, paste your codes, connect Gmail. Most stores are live in under fifteen minutes.</p>
          <Link href="/sign-up" className="press mt-8 inline-flex items-center gap-2 rounded-xl bg-secondary px-6 py-3.5 font-medium text-secondary-foreground" data-testid="link-cta-signup">Open your store <ArrowRight className="size-4" /></Link>
        </div>
      </section>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-5 text-xs text-muted-foreground sm:flex-row">
          <Brand light={false} /><span>Built for merchants who answer in seconds.</span>
        </div>
      </footer>
    </div>
  );
}
