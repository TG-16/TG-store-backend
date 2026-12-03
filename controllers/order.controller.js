const pool = require('../config/db');
const { evaluatePromoCode, getEligiblePromos } = require('../utils/promoHelper');
const { attachItemsToOrders } = require('../utils/dataHelpers');
const { fetchUserCart } = require('./cart.controller');

async function getAvailablePromos(req, res, next) {
  try {
    const data = await getEligiblePromos(pool, req.user.id);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

async function validatePromo(req, res, next) {
  try {
    const code = req.body.code;
    const cart = await fetchUserCart(pool, req.user.id);
    const subtotal = req.body.subtotal !== undefined
      ? Number(req.body.subtotal)
      : cart.subtotal;

    if (subtotal <= 0) {
      return res.status(400).json({ error: 'Add items to your cart before applying a promo code.' });
    }

    const result = await evaluatePromoCode(pool, code, subtotal, req.user.id);
    if (!result.valid) {
      return res.status(400).json({ error: result.error });
    }

    res.json({
      valid: true,
      promo: {
        id: result.promo.id,
        code: result.promo.code,
        discount_type: result.promo.discount_type,
        discount_value: result.promo.discount_value,
        max_discount_amount: result.promo.max_discount_amount,
        min_order_amount: result.promo.min_order_amount,
        max_uses_per_user: result.promo.max_uses_per_user,
        first_order_only: result.promo.first_order_only
      },
      subtotal,
      discount_amount: result.discountAmount,
      total: Number((subtotal - result.discountAmount).toFixed(2))
    });
  } catch (err) {
    next(err);
  }
}

async function createOrder(req, res, next) {
  const conn = await pool.getConnection();
  try {
    const rawAddress = req.body.delivery_address !== undefined
      ? String(req.body.delivery_address).trim()
      : '';
    const deliveryAddress = rawAddress || (req.user.dorm_block_room || '').trim();
    const specialNote = req.body.special_note
      ? String(req.body.special_note).trim().slice(0, 1000)
      : null;
    const promoCodeInput = req.body.promo_code ? String(req.body.promo_code).trim() : null;

    if (!deliveryAddress || deliveryAddress.length < 3) {
      return res.status(400).json({
        error: 'Delivery address (Dorm / Block / Room) is required to place an order.'
      });
    }

    await conn.beginTransaction();

    const [cartRows] = await conn.query(
      `SELECT ci.id AS cart_item_id, ci.product_id, ci.quantity, ci.custom_message,
              p.name, p.price, p.stock_quantity, p.is_active, p.is_deleted,
              (SELECT pi.image_url FROM product_images pi
               WHERE pi.product_id = p.id
               ORDER BY (pi.media_type = 'image') DESC, pi.is_primary DESC, pi.id ASC LIMIT 1) AS product_image
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       WHERE ci.user_id = ?
       FOR UPDATE`,
      [req.user.id]
    );

    if (!cartRows.length) {
      await conn.rollback();
      return res.status(400).json({ error: 'Your cart is empty.' });
    }

    let subtotal = 0;
    for (const item of cartRows) {
      if (item.is_deleted || !item.is_active) {
        await conn.rollback();
        return res.status(400).json({ error: `"${item.name}" is no longer available.` });
      }
      if (item.quantity > item.stock_quantity) {
        await conn.rollback();
        return res.status(400).json({
          error: `Only ${item.stock_quantity} unit(s) left in stock for "${item.name}".`
        });
      }
      subtotal += Number(item.price) * item.quantity;
    }
    subtotal = Number(subtotal.toFixed(2));

    let promoId = null;
    let promoCodeSnapshot = null;
    let discountAmount = 0;

    if (promoCodeInput) {
      const promoCheck = await evaluatePromoCode(conn, promoCodeInput, subtotal, req.user.id, { lock: true });
      if (!promoCheck.valid) {
        await conn.rollback();
        return res.status(400).json({ error: promoCheck.error });
      }
      promoId = promoCheck.promo.id;
      promoCodeSnapshot = promoCheck.promo.code;
      discountAmount = promoCheck.discountAmount;

      await conn.query(
        'UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ?',
        [promoId]
      );
    }

    const total = Number(Math.max(0, subtotal - discountAmount).toFixed(2));
    const tempCode = `T-${Date.now().toString(36)}-${Number(req.user.id).toString(36)}-${Math.floor(Math.random() * 1296).toString(36)}`.slice(0, 20);

    const [orderResult] = await conn.query(
      `INSERT INTO orders
        (order_code, user_id, promo_code_id, promo_code_snapshot, delivery_address, special_note, subtotal, discount_amount, total, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [
        tempCode,
        req.user.id,
        promoId,
        promoCodeSnapshot,
        deliveryAddress,
        specialNote,
        subtotal,
        discountAmount,
        total
      ]
    );

    const orderId = orderResult.insertId;
    const orderCode = `PC-${1000 + orderId}`;
    await conn.query('UPDATE orders SET order_code = ? WHERE id = ?', [orderCode, orderId]);

    for (const item of cartRows) {
      const itemTotal = Number((Number(item.price) * item.quantity).toFixed(2));
      await conn.query(
        `INSERT INTO order_items
          (order_id, product_id, product_name, product_price, product_image, quantity, custom_message, item_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          orderId,
          item.product_id,
          item.name,
          item.price,
          item.product_image || null,
          item.quantity,
          item.custom_message || null,
          itemTotal
        ]
      );

      await conn.query(
        'UPDATE products SET stock_quantity = stock_quantity - ? WHERE id = ?',
        [item.quantity, item.product_id]
      );
    }

    // Save address to profile automatically if not previously set
    if (!req.user.dorm_block_room && deliveryAddress) {
      await conn.query('UPDATE users SET dorm_block_room = ? WHERE id = ?', [
        deliveryAddress,
        req.user.id
      ]);
    }

    await conn.query('DELETE FROM cart_items WHERE user_id = ?', [req.user.id]);
    await conn.commit();

    const [orderRows] = await pool.query('SELECT * FROM orders WHERE id = ?', [orderId]);
    const [order] = await attachItemsToOrders(pool, orderRows);

    res.status(201).json({
      order,
      updated_dorm_block_room: req.user.dorm_block_room || deliveryAddress
    });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
}

async function getMyOrders(req, res, next) {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC',
      [req.user.id]
    );
    const orders = await attachItemsToOrders(pool, rows);
    res.json({ orders });
  } catch (err) {
    next(err);
  }
}

async function getMyOrderById(req, res, next) {
  try {
    const orderId = Number(req.params.id);
    const [rows] = await pool.query(
      'SELECT * FROM orders WHERE id = ? AND user_id = ?',
      [orderId, req.user.id]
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

module.exports = {
  getAvailablePromos,
  validatePromo,
  createOrder,
  getMyOrders,
  getMyOrderById
};
