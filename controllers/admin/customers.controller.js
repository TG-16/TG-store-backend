const pool = require('../../config/db');
const { attachItemsToOrders } = require('../../utils/dataHelpers');
const { toBoolFlag } = require('../../utils/validators');

async function listCustomers(req, res, next) {
  try {
    const search = req.query.search ? req.query.search.trim() : '';
    const where = ["u.role = 'customer'"];
    const params = [];

    if (search) {
      const term = `%${search}%`;
      where.push('(u.full_name LIKE ? OR u.phone_number LIKE ? OR u.dorm_block_room LIKE ?)');
      params.push(term, term, term);
    }

    const [customers] = await pool.query(
      `SELECT u.id, u.full_name, u.phone_number, u.dorm_block_room, u.is_active, u.created_at,
              COUNT(o.id) AS order_count,
              COALESCE(SUM(CASE WHEN o.status != 'cancelled' THEN o.total ELSE 0 END), 0) AS total_spent
       FROM users u
       LEFT JOIN orders o ON o.user_id = u.id
       WHERE ${where.join(' AND ')}
       GROUP BY u.id
       ORDER BY u.created_at DESC`,
      params
    );

    res.json({
      customers: customers.map((c) => ({
        ...c,
        is_active: Boolean(c.is_active),
        order_count: Number(c.order_count || 0),
        total_spent: Number(c.total_spent || 0)
      }))
    });
  } catch (err) {
    next(err);
  }
}

async function getCustomerDetail(req, res, next) {
  try {
    const customerId = Number(req.params.id);
    const [users] = await pool.query(
      `SELECT id, full_name, phone_number, dorm_block_room, role, is_active, created_at
       FROM users WHERE id = ? AND role = 'customer'`,
      [customerId]
    );
    if (!users.length) {
      return res.status(404).json({ error: 'Customer not found.' });
    }

    const [orderRows] = await pool.query(
      'SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC',
      [customerId]
    );
    const orders = await attachItemsToOrders(pool, orderRows);

    res.json({
      customer: { ...users[0], is_active: Boolean(users[0].is_active) },
      orders
    });
  } catch (err) {
    next(err);
  }
}

async function toggleCustomerStatus(req, res, next) {
  try {
    const customerId = Number(req.params.id);
    const isActive = toBoolFlag(req.body.is_active, true);
    const [result] = await pool.query(
      "UPDATE users SET is_active = ? WHERE id = ? AND role = 'customer'",
      [isActive, customerId]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ error: 'Customer not found.' });
    }
    res.json({ message: 'Customer status updated.', is_active: Boolean(isActive) });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listCustomers,
  getCustomerDetail,
  toggleCustomerStatus
};
