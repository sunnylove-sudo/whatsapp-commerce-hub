import { useEffect, useRef, type ComponentType, type ReactNode } from "react";
import { ClerkProvider, Show, useClerk } from "@clerk/react";
import { publishableKeyFromHost } from "@clerk/react/internal";
import { shadcn } from "@clerk/themes";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { Switch, Route, Redirect, useLocation, Router as WouterRouter } from "wouter";
import { ErrorBoundary } from "@/components/error-boundary";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/app-shell";
import NotFound from "@/pages/not-found";
import Landing from "@/pages/landing";
import { SignInPage, SignUpPage } from "@/pages/auth";
import Overview from "@/pages/overview";
import Orders from "@/pages/orders";
import Payments from "@/pages/payments";
import Products from "@/pages/products";
import Stock from "@/pages/stock";
import Customers from "@/pages/customers";
import Whatsapp from "@/pages/whatsapp";
import Replacements from "@/pages/replacements";
import Giveaways from "@/pages/giveaways";
import Promotions from "@/pages/promotions";
import SettingsPage from "@/pages/settings";
import PlanPage from "@/pages/plan";
import Admin from "@/pages/admin";

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, refetchOnWindowFocus: false } } });

const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

if (!clerkPubKey) {
  throw new Error("Missing VITE_CLERK_PUBLISHABLE_KEY in .env file");
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "hsl(13 100% 56%)",
    colorForeground: "hsl(230 35% 12%)",
    colorMutedForeground: "hsl(230 12% 40%)",
    colorDanger: "hsl(350 72% 47%)",
    colorBackground: "hsl(40 45% 98.5%)",
    colorInput: "hsl(40 33% 95%)",
    colorInputForeground: "hsl(230 35% 12%)",
    colorNeutral: "hsl(230 35% 12%)",
    fontFamily: "'Geist', system-ui, sans-serif",
    borderRadius: "0.75rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox: "bg-[hsl(40_45%_98.5%)] rounded-2xl w-[440px] max-w-full overflow-hidden border border-[hsl(36_20%_84%)] shadow-[0_30px_60px_-30px_hsl(230_35%_12%/.35)]",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "font-['Bricolage_Grotesque'] text-2xl font-bold text-[hsl(230_35%_12%)]",
    headerSubtitle: "text-[hsl(230_12%_40%)]",
    socialButtonsBlockButtonText: "text-[hsl(230_35%_12%)] font-medium",
    formFieldLabel: "text-[hsl(230_35%_12%)] text-xs font-medium",
    footerActionLink: "text-[hsl(13_90%_48%)] font-semibold hover:text-[hsl(13_100%_40%)]",
    footerActionText: "text-[hsl(230_12%_40%)]",
    dividerText: "text-[hsl(230_12%_40%)]",
    identityPreviewEditButton: "text-[hsl(13_90%_48%)]",
    formFieldSuccessText: "text-[hsl(160_68%_30%)]",
    alertText: "text-[hsl(230_35%_12%)]",
    logoBox: "h-10 justify-start",
    logoImage: "h-10 w-10",
    socialButtonsBlockButton: "border border-[hsl(36_20%_80%)] bg-[hsl(40_33%_95%)] hover:bg-[hsl(38_25%_90%)]",
    formButtonPrimary: "bg-[hsl(13_100%_56%)] text-[hsl(40_45%_98%)] font-semibold shadow-none",
    formFieldInput: "bg-[hsl(40_33%_95%)] border-[hsl(36_18%_80%)] text-[hsl(230_35%_12%)]",
    footerAction: "justify-center",
    dividerLine: "bg-[hsl(36_20%_84%)]",
    alert: "border border-[hsl(350_72%_47%/.3)] bg-[hsl(350_72%_47%/.06)]",
    otpCodeFieldInput: "border-[hsl(36_18%_80%)] text-[hsl(230_35%_12%)]",
    formFieldRow: "gap-3",
    main: "gap-5",
  },
};

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) {
        qc.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener, qc]);
  return null;
}

function Protected({ children }: { children: ReactNode }) {
  return (
    <>
      <Show when="signed-in"><AppShell>{children}</AppShell></Show>
      <Show when="signed-out"><Redirect to="/" /></Show>
    </>
  );
}

const guard = (C: ComponentType) => () => <Protected><C /></Protected>;

function Home() {
  return (
    <>
      <Show when="signed-in"><AppShell><Overview /></AppShell></Show>
      <Show when="signed-out"><Landing /></Show>
    </>
  );
}

const routes: [string, ComponentType][] = [
  ["/orders", Orders], ["/payments", Payments], ["/products", Products], ["/stock", Stock],
  ["/customers", Customers], ["/whatsapp", Whatsapp], ["/replacements", Replacements], ["/giveaways", Giveaways],
  ["/promotions", Promotions], ["/settings", SettingsPage], ["/plan", PlanPage], ["/admin", Admin],
];
const guarded = routes.map(([p, C]) => [p, guard(C)] as const);

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();
  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: { start: { title: "Back to the counter", subtitle: "Sign in to run your WhatsApp store" } },
        signUp: { start: { title: "Open your store", subtitle: "Start selling codes inside WhatsApp" } },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      <QueryClientProvider client={queryClient}>
        <ClerkQueryClientCacheInvalidator />
        <TooltipProvider>
          <RoutedErrorBoundary>
            <Switch>
              <Route path="/" component={Home} />
              <Route path="/sign-in/*?" component={SignInPage} />
              <Route path="/sign-up/*?" component={SignUpPage} />
              {guarded.map(([p, C]) => <Route key={p} path={p} component={C} />)}
              <Route component={NotFound} />
            </Switch>
          </RoutedErrorBoundary>
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  return (
    <WouterRouter base={basePath}>
      <ClerkProviderWithRoutes />
    </WouterRouter>
  );
}

export default App;
