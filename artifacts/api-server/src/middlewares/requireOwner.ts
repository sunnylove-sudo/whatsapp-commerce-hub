import type { NextFunction, Request, Response } from "express";
import { getAuth } from "@clerk/express";
import { ensureUser } from "../lib/tenant";

// Every signed-in person is a store owner of their own data. Suspended accounts are blocked.
export async function requireOwner(req: Request, res: Response, next: NextFunction) {
  const userId = getAuth(req)?.userId;
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }
  try {
    const u = await ensureUser(userId);
    if (u.status === "suspended") { res.status(403).json({ error: "Your account is suspended. Contact the admin." }); return; }
    (req as Request & { user: typeof u }).user = u;
    next();
  } catch (err) { next(err); }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const u = (req as Request & { user?: { isAdmin: boolean } }).user;
  if (!u?.isAdmin) { res.status(403).json({ error: "Admin only." }); return; }
  next();
}
