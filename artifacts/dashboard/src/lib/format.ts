import { formatDistanceToNowStrict, format } from "date-fns";

export function money(n: number | null | undefined, currency = "INR") {
  const v = Number(n ?? 0);
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: v % 1 ? 2 : 0 }).format(v); }
  catch { return `${currency} ${v.toFixed(2)}`; }
}
export const num = (n: number | null | undefined) => new Intl.NumberFormat("en-IN").format(Number(n ?? 0));
export function ago(d?: string | null) { if (!d) return "—"; try { return formatDistanceToNowStrict(new Date(d), { addSuffix: true }); } catch { return "—"; } }
export function date(d?: string | null, f = "d MMM yyyy") { if (!d) return "—"; try { return format(new Date(d), f); } catch { return "—"; } }
export function errMsg(e: unknown) { return e instanceof Error ? e.message : "Something went wrong"; }
export function fileToDataUrl(file: File) {
  return new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(file); });
}
