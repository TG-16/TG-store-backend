const pool = require('../../config/db');
const { attachItemsToOrders } = require('../../utils/dataHelpers');

async function getDashboardStats(_req, res, next) {
  try {
    const [[orderMetrics]] = await pool.query(
      `SELECT
        SUM(CASE WHEN DATE(created_at) = CURDATE() THEN 1 ELSE 0 END) AS orders_today,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_orders,
        SUM(CASE WHEN status != 'cancelled' AND DATE(created_at) = CURDATE() THEN total ELSE 0 END) AS today_revenue,
        SUM(CASE WHEN status != 'cancelled' THEN total ELSE 0 END) AS total_revenue
       FROM orders`
    );

    const [[customerMetrics]] = await pool.query(
      `SELECT COUNT(*) AS total_customers FROM users WHERE role = 'customer'`
    );

    const [[productMetrics]] = await pool.query(
      `SELECT
        COUNT(CASE WHEN is_active = 1 THEN 1 END) AS active_products,
        COALESCE(SUM(CASE WHEN is_active = 1 THEN price * stock_quantity ELSE 0 END), 0) AS warehouse_value
       FROM products
       WHERE is_deleted = 0`
    );

    const [lowStockProducts] = await pool.query(
      `SELECT id, name, stock_quantity, price
       FROM products
       WHERE is_deleted = 0 AND is_active = 1 AND stock_quantity <= 5
       ORDER BY stock_quantity ASC, id ASC
       LIMIT 10`
    );

    const [statusRows] = await pool.query(
      `SELECT status, COUNT(*) AS count FROM orders GROUP BY status`
    );
    const statusCounts = {};
    for (const r of statusRows) {
      statusCounts[r.status] = Number(r.count);
    }

    const [recentOrderRows] = await pool.query(
      `SELECT o.*, u.full_name AS customer_name, u.phone_number AS customer_phone
       FROM orders o
       JOIN users u ON u.id = o.user_id
       ORDER BY o.created_at DESC, o.id DESC
       LIMIT 10`
    );
    const recentOrders = await attachItemsToOrders(pool, recentOrderRows);

    res.json({
      stats: {
        orders_today: Number(orderMetrics.orders_today || 0),
        pending_orders: Number(orderMetrics.pending_orders || 0),
        today_revenue: Number(orderMetrics.today_revenue || 0),
        total_revenue: Number(orderMetrics.total_revenue || 0),
        total_customers: Number(customerMetrics.total_customers || 0),
        active_products: Number(productMetrics.active_products || 0),
        warehouse_value: Number(productMetrics.warehouse_value || 0),
        status_counts: statusCounts
      },
      low_stock_products: lowStockProducts,
      recent_orders: recentOrders
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getDashboardStats };
