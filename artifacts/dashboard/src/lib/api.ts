import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function api<T = unknown>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(import.meta.env.BASE_URL + "api/" + path.replace(/^\//, ""), {
    method: init?.method ?? "GET",
    credentials: "include",
    headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = (data && typeof data === "object" && "error" in data ? String((data as { error: unknown }).error) : "") || res.statusText || "Request failed";
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export function invalidate(qc: QueryClient, ...prefixes: string[]) {
  return qc.invalidateQueries({
    predicate: (q) => {
      const k = q.queryKey[0];
      return typeof k === "string" && prefixes.some((p) => k.startsWith(p));
    },
  });
}

export function useInvalidate() {
  const qc = useQueryClient();
  return (...p: string[]) => invalidate(qc, ...p);
}

export type Me = {
  email: string; name: string | null; plan: string; maxNumbers: number; maxProducts: number;
  activeUntil: string | null; status: "active" | "suspended" | string; isAdmin: boolean; expired: boolean;
  numbers: number; products: number;
  gmail: { connected: boolean; workspace: boolean; email: string | null; available: boolean; redirectUri: string };
};
export type Plan = { key: string; name: string; price: number; days: number; maxNumbers: number; maxProducts: number };
export type PlansResp = { plans: Plan[]; current: { plan: string; activeUntil: string | null; expired: boolean }; open: { id: number; planKey: string; amount: number } | null; usdt: boolean; lastPaidAt: string | null };
export type BuyResp = { id: number; method: "upi"; amount: number; upiId: string; qr: string } | { id: number; method: "usdt"; amount: number; address: string; binanceId: string };
export type AdminUser = { id: number; email: string; name: string | null; plan: string; maxNumbers: number; maxProducts: number; activeUntil: string | null; status: string; gmail: boolean; gmailEmail: string | null; createdAt: string; numbers: number; products: number; orders: number };
export type PaymentEmails = { active: boolean; lastChecked: string | null; lastError: string | null; emails: { id: number; amount: number; utr: string | null; receivedAt: string; orderNumber: string | null }[] };
export type WaAccount = { id: number; label: string; role: "customer" | "reseller" | "promo" | string; replyOn: boolean; promoOn: boolean; promoGroupJid: string | null; promoGroupName: string | null; promoAudience: string | null; state: string; qr: string | null; phone: string | null; message: string | null };
export type Replacement = { id: number; orderId: number; orderNumber: string; productId: number; productName: string; customerPhone: string; customerName: string | null; status: "delivered" | "pending_stock" | "rejected" | string; newCouponId: number | null; note: string | null; createdAt: string };
export type Giveaway = { id: number; code: string; productId: number; productName: string; limit: number; redeemed: number; active: boolean; createdAt: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PromoOverview = { enabled: boolean; accounts: any[]; schedule: any; recentPosts: any[]; products: any[] };

export const useMe = () => useQuery({ queryKey: ["/api/me"], queryFn: () => api<Me>("me"), retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2 });
export const usePlans = () => useQuery({ queryKey: ["/api/plans"], queryFn: () => api<PlansResp>("plans") });
export const useAdminUsers = (enabled: boolean) => useQuery({ queryKey: ["/api/admin/users"], queryFn: () => api<{ total: number; users: AdminUser[] }>("admin/users"), enabled });
export const usePaymentEmails = () => useQuery({ queryKey: ["/api/payments/emails"], queryFn: () => api<PaymentEmails>("payments/emails"), refetchInterval: 15000 });
export const useWaAccounts = () => useQuery({ queryKey: ["/api/whatsapp/accounts"], queryFn: () => api<WaAccount[]>("whatsapp/accounts"), refetchInterval: 3000 });
export const usePromoGroups = (id: number | null) => useQuery({ queryKey: ["/api/promo/groups", id], queryFn: () => api<{ jid: string; name: string }[]>(`promo/groups?account=${id}`), enabled: id != null });
export const usePromoOverview = () => useQuery({ queryKey: ["/api/promo/overview"], queryFn: () => api<PromoOverview>("promo/overview") });
export const useReplacements = () => useQuery({ queryKey: ["/api/replacements"], queryFn: () => api<Replacement[]>("replacements") });
export const useGiveaways = () => useQuery({ queryKey: ["/api/giveaways"], queryFn: () => api<Giveaway[]>("giveaways") });
