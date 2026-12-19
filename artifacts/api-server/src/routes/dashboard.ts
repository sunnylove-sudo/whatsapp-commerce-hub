import { Router, type IRouter } from "express";
import { db, ordersTable, productsTable, customersTable } from "@workspace/db";
import { sql, eq } from "drizzle-orm";
import { ownerOf } from "../lib/tenant";

const router: IRouter = Router();
const num = (v: unknown) => Number(v ?? 0);

router.get("/dashboard/summary", async (req, res) => {
  const [o] = await db.select({
    totalRevenue: sql`coalesce(sum(${ordersTable.total}) filter (where payment_status = 'paid'), 0)`,
    todayRevenue: sql`coalesce(sum(${ordersTable.total}) filter (where payment_status = 'paid' and paid_at >= date_trunc('day', now())), 0)`,
    totalOrders: sql`count(*)`,
    pendingOrders: sql`count(*) filter (where status = 'pending')`,
    unpaidOrders: sql`count(*) filter (where payment_status = 'unpaid' and status <> 'cancelled')`,
  }).from(ordersTable).where(eq(ordersTable.ownerId, ownerOf(req)));
  const [p] = await db.select({
    lowStockCount: sql`count(*) filter (where stock > 0 and stock <= low_stock_threshold)`,
    outOfStockCount: sql`count(*) filter (where stock = 0)`,
    activeProducts: sql`count(*) filter (where active)`,
  }).from(productsTable).where(eq(productsTable.ownerId, ownerOf(req)));
  const [c] = await db.select({ n: sql`count(*)` }).from(customersTable).where(eq(customersTable.ownerId, ownerOf(req)));
  res.json({
    totalRevenue: num(o.totalRevenue), todayRevenue: num(o.todayRevenue), totalOrders: num(o.totalOrders),
    pendingOrders: num(o.pendingOrders), unpaidOrders: num(o.unpaidOrders), totalCustomers: num(c.n),
    lowStockCount: num(p.lowStockCount), outOfStockCount: num(p.outOfStockCount), activeProducts: num(p.activeProducts),
  });
});

router.get("/dashboard/sales-trend", async (req, res) => {
  const r = await db.execute(sql`
    select to_char(d, 'YYYY-MM-DD') as date,
      coalesce(sum(o.total) filter (where o.payment_status = 'paid'), 0) as revenue,
      count(o.id) as orders
    from generate_series(current_date - interval '13 days', current_date, interval '1 day') d
    left join orders o on o.created_at::date = d::date and o.owner_id = ${ownerOf(req)}
    group by d order by d`);
  res.json(r.rows.map((x) => ({ date: String(x.date), revenue: num(x.revenue), orders: num(x.orders) })));
});

router.get("/dashboard/top-products", async (req, res) => {
  const r = await db.execute(sql`
    select (i->>'productId')::int as product_id, i->>'name' as name,
      sum((i->>'quantity')::int) as units, sum((i->>'quantity')::int * (i->>'unitPrice')::numeric) as revenue
    from orders o, jsonb_array_elements(o.items) i
    where o.status <> 'cancelled' and o.owner_id = ${ownerOf(req)}
    group by 1, 2 order by units desc limit 5`);
  res.json(r.rows.map((x) => ({ productId: num(x.product_id), name: String(x.name), unitsSold: num(x.units), revenue: num(x.revenue) })));
});

export default router;
