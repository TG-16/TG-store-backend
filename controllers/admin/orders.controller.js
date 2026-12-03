const pool = require('../../config/db');
const { attachItemsToOrders, ORDER_STATUSES } = require('../../utils/dataHelpers');

async function listAdminOrders(req, res, next) {
  try {
    const { status, date, search } = req.query;
    const where = ['1=1'];
    const params = [];

    if (status && status !== 'all') {
      where.push('o.status = ?');
      params.push(status);
    }

    if (date) {
      where.push('DATE(o.created_at) = ?');
      params.push(date);
    }

    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      where.push('(o.order_code LIKE ? OR u.full_name LIKE ? OR u.phone_number LIKE ? OR o.delivery_address LIKE ?)');
      params.push(term, term, term, term);
    }

    const [rows] = await pool.query(
      `SELECT o.*, u.full_name AS customer_name, u.phone_number AS customer_phone
       FROM orders o
       JOIN users u ON u.id = o.user_id
       WHERE ${where.join(' AND ')}
       ORDER BY o.created_at DESC, o.id DESC`,
      params
    );

    const orders = await attachItemsToOrders(pool, rows);
    res.json({ orders });
  } catch (err) {
    next(err);
  }
}

async function getAdminOrder(req, res, next) {
  try {
    const orderId = Number(req.params.id);
    const [rows] = await pool.query(
      `SELECT o.*, u.full_name AS customer_name, u.phone_number AS customer_phone, u.dorm_block_room AS customer_saved_address
       FROM orders o
       JOIN users u ON u.id = o.user_id
       WHERE o.id = ?`,
      [orderId]
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    const [order] = await attachItemsToOrders(pool, rows);
    res.json({ order });
  } catch (err) {
    next(err);
  }
}

async function updateOrderStatus(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const orderId = Number(req.params.id);
    const nextStatus = req.body.status;
    const adminNote = req.body.admin_note;

    if (nextStatus !== undefined && !ORDER_STATUSES.includes(nextStatus)) {
      return res.status(400).json({ error: 'Invalid order status.' });
    }

    await conn.beginTransaction();

    const [rows] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
    if (!rows.length) {
      await conn.rollback();
      return res.status(404).json({ error: 'Order not found.' });
    }

    const existing = rows[0];
    const targetStatus = nextStatus || existing.status;
    const targetNote = adminNote !== undefined ? String(adminNote).trim() || null : existing.admin_note;

    // Restore stock & promo usage if cancelling a previously active order
    if (existing.status !== 'cancelled' && targetStatus === 'cancelled') {
      const [items] = await conn.query(
        'SELECT product_id, quantity FROM order_items WHERE order_id = ?',
        [orderId]
      );
      for (const item of items) {
        if (item.product_id) {
          await conn.query(
            'UPDATE products SET stock_quantity = stock_quantity + ? WHERE id = ?',
            [item.quantity, item.product_id]
          );
        }
      }
      if (existing.promo_code_id) {
        await conn.query(
          'UPDATE promo_codes SET used_count = GREATEST(0, used_count - 1) WHERE id = ?',
          [existing.promo_code_id]
        );
      }
    }

    // Re-deduct stock & promo usage if re-activating a cancelled order
    if (existing.status === 'cancelled' && targetStatus !== 'cancelled') {
      const [items] = await conn.query(
        'SELECT product_id, quantity FROM order_items WHERE order_id = ?',
        [orderId]
      );
      for (const item of items) {
        if (item.product_id) {
          await conn.query(
            'UPDATE products SET stock_quantity = GREATEST(0, stock_quantity - ?) WHERE id = ?',
            [item.quantity, item.product_id]
          );
        }
      }
      if (existing.promo_code_id) {
        await conn.query(
          'UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ?',
          [existing.promo_code_id]
        );
      }
    }

    await conn.query(
      'UPDATE orders SET status = ?, admin_note = ? WHERE id = ?',
      [targetStatus, targetNote, orderId]
    );
    await conn.commit();

    const [updatedRows] = await pool.query(
      `SELECT o.*, u.full_name AS customer_name, u.phone_number AS customer_phone
       FROM orders o
       JOIN users u ON u.id = o.user_id
       WHERE o.id = ?`,
      [orderId]
    );
    const [order] = await attachItemsToOrders(pool, updatedRows);
    res.json({ order });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

module.exports = {
  listAdminOrders,
  getAdminOrder,
  updateOrderStatus
};
