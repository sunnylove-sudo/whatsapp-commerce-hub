import { Link } from "wouter";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="relative grid min-h-[100dvh] place-items-center overflow-hidden bg-background px-6 grid-paper">
      <div className="rise text-center">
        <div className="font-mono text-xs uppercase tracking-[0.25em] text-primary">Error 404 · unmatched route</div>
        <div className="font-display text-[clamp(7rem,22vw,15rem)] font-extrabold leading-none text-secondary">4<span className="text-primary">0</span>4</div>
        <p className="mx-auto max-w-sm text-muted-foreground">This page never arrived. Like a message sent to a number that isn't on WhatsApp.</p>
        <Link href="/" className="press mt-8 inline-flex items-center gap-2 rounded-lg bg-secondary px-5 py-2.5 text-sm font-medium text-secondary-foreground" data-testid="link-home"><ArrowLeft className="size-4" />Back to the counter</Link>
      </div>
    </div>
  );
}
