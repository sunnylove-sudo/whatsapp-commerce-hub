import type { ReactNode } from "react";
import { SignIn, SignUp } from "@clerk/react";
import { Link } from "wouter";
import { Brand } from "@/components/app-shell";

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function AuthFrame({ children, mode }: { children: ReactNode; mode: "in" | "up" }) {
  return (
    <div className="grid min-h-[100dvh] bg-background md:grid-cols-[1fr_1.1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden bg-secondary p-10 text-secondary-foreground md:flex">
        <div className="absolute inset-0 grid-paper opacity-40" />
        <Link href="/" className="relative" data-testid="link-auth-home"><Brand /></Link>
        <div className="relative">
          <div className="font-mono text-xs uppercase tracking-[0.2em] text-primary">{mode === "in" ? "Welcome back" : "Day one"}</div>
          <h1 className="mt-4 font-display text-5xl font-extrabold leading-[0.95]">{mode === "in" ? <>The counter<br />kept running<br /><span className="text-primary">without you.</span></> : <>Your shop,<br />inside every<br /><span className="text-primary">chat window.</span></>}</h1>
          <div className="mt-10 space-y-2 font-mono text-xs text-secondary-foreground/70">
            <div>&gt; order WA-4183 received</div><div>&gt; payment Rs 209 matched via gmail</div><div className="text-primary">&gt; code delivered in 5.8s</div>
          </div>
        </div>
        <div className="relative text-xs text-secondary-foreground/50">UPI · USDT BEP20 · Binance Pay</div>
      </div>
      <div className="flex items-center justify-center px-4 py-10">{children}</div>
    </div>
  );
}

export function SignInPage() {
  return <AuthFrame mode="in"><SignIn routing="path" path={`${basePath}/sign-in`} signUpUrl={`${basePath}/sign-up`} /></AuthFrame>;
}
export function SignUpPage() {
  return <AuthFrame mode="up"><SignUp routing="path" path={`${basePath}/sign-up`} signInUrl={`${basePath}/sign-in`} /></AuthFrame>;
}
