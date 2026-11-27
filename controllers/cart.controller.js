const pool = require('../config/db');

async function fetchUserCart(db, userId) {
  const [rows] = await db.query(
    `SELECT ci.id, ci.product_id, ci.quantity, ci.custom_message, ci.updated_at,
            p.name, p.price, p.stock_quantity, p.is_active, p.is_deleted, p.is_custom_orderable,
            c.name AS category_name,
            (SELECT pi.image_url FROM product_images pi
             WHERE pi.product_id = p.id
             ORDER BY (pi.media_type = 'image') DESC, pi.is_primary DESC, pi.id ASC LIMIT 1) AS image_url
     FROM cart_items ci
     JOIN products p ON p.id = ci.product_id
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE ci.user_id = ?
     ORDER BY ci.id DESC`,
    [userId]
  );

  const items = rows.map((row) => {
    const lineTotal = Number((Number(row.price) * row.quantity).toFixed(2));
    return {
      id: row.id,
      product_id: row.product_id,
      name: row.name,
      category_name: row.category_name,
      price: Number(row.price),
      quantity: row.quantity,
      stock_quantity: row.stock_quantity,
      is_available: Boolean(row.is_active && !row.is_deleted && row.stock_quantity > 0),
      is_custom_orderable: Boolean(row.is_custom_orderable),
      custom_message: row.custom_message || '',
      image_url: row.image_url || null,
      item_total: lineTotal
    };
  });

  const subtotal = Number(
    items.reduce((sum, item) => sum + item.item_total, 0).toFixed(2)
  );
  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);

  return { items, subtotal, totalCount };
}

async function getCart(req, res, next) {
  try {
    const cart = await fetchUserCart(pool, req.user.id);
    res.json(cart);
  } catch (err) {
    next(err);
  }
}

async function addToCart(req, res, next) {
  try {
    const productId = Number(req.body.product_id);
    const quantity = Math.max(1, parseInt(req.body.quantity, 10) || 1);
    const customMessage = req.body.custom_message
      ? String(req.body.custom_message).trim().slice(0, 300)
      : null;

    if (!productId) {
      return res.status(400).json({ error: 'Valid product_id is required.' });
    }

    const [products] = await pool.query(
      'SELECT id, name, stock_quantity, is_active, is_deleted, is_custom_orderable FROM products WHERE id = ?',
      [productId]
    );
    if (!products.length || products[0].is_deleted || !products[0].is_active) {
      return res.status(404).json({ error: 'Product is not available.' });
    }

    const product = products[0];
    if (product.stock_quantity < 1) {
      return res.status(400).json({ error: `${product.name} is currently out of stock.` });
    }

    const messageToStore = product.is_custom_orderable && customMessage ? customMessage : null;

    const [existing] = await pool.query(
      `SELECT id, quantity FROM cart_items
       WHERE user_id = ? AND product_id = ? AND COALESCE(custom_message, '') = ?`,
      [req.user.id, productId, messageToStore || '']
    );

    if (existing.length) {
      const nextQty = existing[0].quantity + quantity;
      if (nextQty > product.stock_quantity) {
        return res.status(400).json({
          error: `Only ${product.stock_quantity} available in stock for ${product.name}.`
        });
      }
      await pool.query('UPDATE cart_items SET quantity = ? WHERE id = ?', [
        nextQty,
        existing[0].id
      ]);
    } else {
      if (quantity > product.stock_quantity) {
        return res.status(400).json({
          error: `Only ${product.stock_quantity} available in stock for ${product.name}.`
        });
      }
      await pool.query(
        'INSERT INTO cart_items (user_id, product_id, quantity, custom_message) VALUES (?, ?, ?, ?)',
        [req.user.id, productId, quantity, messageToStore]
      );
    }

    const cart = await fetchUserCart(pool, req.user.id);
    res.status(201).json(cart);
  } catch (err) {
    next(err);
  }
}

async function updateCartItem(req, res, next) {
  try {
    const itemId = Number(req.params.itemId);
    const quantity = parseInt(req.body.quantity, 10);
    const customMessage = req.body.custom_message !== undefined
      ? (String(req.body.custom_message).trim().slice(0, 300) || null)
      : undefined;

    if (!itemId) {
      return res.status(400).json({ error: 'Invalid cart item ID.' });
    }

    const [rows] = await pool.query(
      `SELECT ci.id, ci.product_id, p.stock_quantity, p.name
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       WHERE ci.id = ? AND ci.user_id = ?`,
      [itemId, req.user.id]
    );

    if (!rows.length) {
      return res.status(404).json({ error: 'Cart item not found.' });
    }

    if (!Number.isNaN(quantity) && quantity <= 0) {
      await pool.query('DELETE FROM cart_items WHERE id = ? AND user_id = ?', [
        itemId,
        req.user.id
      ]);
      const cart = await fetchUserCart(pool, req.user.id);
      return res.json(cart);
    }

    const item = rows[0];
    if (!Number.isNaN(quantity) && quantity > item.stock_quantity) {
      return res.status(400).json({
        error: `Only ${item.stock_quantity} available in stock for ${item.name}.`
      });
    }

    const fields = [];
    const values = [];
    if (!Number.isNaN(quantity)) {
      fields.push('quantity = ?');
      values.push(quantity);
    }
    if (customMessage !== undefined) {
      fields.push('custom_message = ?');
      values.push(customMessage);
    }

    if (fields.length) {
      values.push(itemId, req.user.id);
      await pool.query(
        `UPDATE cart_items SET ${fields.join(', ')} WHERE id = ? AND user_id = ?`,
        values
      );
    }

    const cart = await fetchUserCart(pool, req.user.id);
    res.json(cart);
  } catch (err) {
    next(err);
  }
}

async function removeCartItem(req, res, next) {
  try {
    const itemId = Number(req.params.itemId);
    await pool.query('DELETE FROM cart_items WHERE id = ? AND user_id = ?', [
      itemId,
      req.user.id
    ]);
    const cart = await fetchUserCart(pool, req.user.id);
    res.json(cart);
  } catch (err) {
    next(err);
  }
}

async function clearCart(req, res, next) {
  try {
    await pool.query('DELETE FROM cart_items WHERE user_id = ?', [req.user.id]);
    res.json({ items: [], subtotal: 0, totalCount: 0 });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getCart,
  addToCart,
  updateCartItem,
  removeCartItem,
  clearCart,
  fetchUserCart
};
