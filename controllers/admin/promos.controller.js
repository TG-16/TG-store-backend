const pool = require('../../config/db');
const { toBoolFlag } = require('../../utils/validators');

async function listPromos(_req, res, next) {
  try {
    const [promos] = await pool.query(
      'SELECT * FROM promo_codes ORDER BY created_at DESC, id DESC'
    );
    res.json({
      promos: promos.map((p) => ({
        ...p,
        discount_value: Number(p.discount_value),
        min_order_amount: Number(p.min_order_amount || 0),
        is_active: Boolean(p.is_active)
      }))
    });
  } catch (err) {
    next(err);
  }
}

async function createPromo(req, res, next) {
  try {
    const code = String(req.body.code || '').trim().toUpperCase();
    const discountType = req.body.discount_type === 'percentage' ? 'percentage' : 'fixed';
    const discountValue = Number(req.body.discount_value);
    const minOrderAmount = Number(req.body.min_order_amount || 0);
    const maxUses = req.body.max_uses ? parseInt(req.body.max_uses, 10) : null;
    const expiryDate = req.body.expiry_date || null;
    const isActive = toBoolFlag(req.body.is_active, true);

    if (!code || code.length < 3) {
      return res.status(400).json({ error: 'Promo code must be at least 3 characters.' });
    }
    if (Number.isNaN(discountValue) || discountValue <= 0) {
      return res.status(400).json({ error: 'Discount value must be greater than zero.' });
    }
    if (discountType === 'percentage' && discountValue > 100) {
      return res.status(400).json({ error: 'Percentage discount cannot exceed 100%.' });
    }

    const [result] = await pool.query(
      `INSERT INTO promo_codes
        (code, discount_type, discount_value, min_order_amount, max_uses, expiry_date, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [code, discountType, discountValue, minOrderAmount, maxUses, expiryDate, isActive]
    );

    const [rows] = await pool.query('SELECT * FROM promo_codes WHERE id = ?', [result.insertId]);
    res.status(201).json({
      promo: { ...rows[0], is_active: Boolean(rows[0].is_active) }
    });
  } catch (err) {
    next(err);
  }
}

async function updatePromo(req, res, next) {
  try {
    const promoId = Number(req.params.id);
    const [existing] = await pool.query('SELECT * FROM promo_codes WHERE id = ?', [promoId]);
    if (!existing.length) {
      return res.status(404).json({ error: 'Promo code not found.' });
    }
    const curr = existing[0];

    const code = req.body.code !== undefined
      ? String(req.body.code).trim().toUpperCase()
      : curr.code;
    const discountType = req.body.discount_type !== undefined
      ? (req.body.discount_type === 'percentage' ? 'percentage' : 'fixed')
      : curr.discount_type;
    const discountValue = req.body.discount_value !== undefined
      ? Number(req.body.discount_value)
      : Number(curr.discount_value);
    const minOrderAmount = req.body.min_order_amount !== undefined
      ? Number(req.body.min_order_amount || 0)
      : Number(curr.min_order_amount || 0);
    const maxUses = req.body.max_uses !== undefined
      ? (req.body.max_uses ? parseInt(req.body.max_uses, 10) : null)
      : curr.max_uses;
    const expiryDate = req.body.expiry_date !== undefined
      ? (req.body.expiry_date || null)
      : curr.expiry_date;
    const isActive = req.body.is_active !== undefined
      ? toBoolFlag(req.body.is_active)
      : curr.is_active;

    if (!code || Number.isNaN(discountValue) || discountValue <= 0) {
      return res.status(400).json({ error: 'Valid code and discount value are required.' });
    }
    if (discountType === 'percentage' && discountValue > 100) {
      return res.status(400).json({ error: 'Percentage discount cannot exceed 100%.' });
    }

    await pool.query(
      `UPDATE promo_codes
       SET code = ?, discount_type = ?, discount_value = ?, min_order_amount = ?,
           max_uses = ?, expiry_date = ?, is_active = ?
       WHERE id = ?`,
      [code, discountType, discountValue, minOrderAmount, maxUses, expiryDate, isActive, promoId]
    );

    const [rows] = await pool.query('SELECT * FROM promo_codes WHERE id = ?', [promoId]);
    res.json({ promo: { ...rows[0], is_active: Boolean(rows[0].is_active) } });
  } catch (err) {
    next(err);
  }
}

async function deletePromo(req, res, next) {
  try {
    const promoId = Number(req.params.id);
    const [result] = await pool.query('DELETE FROM promo_codes WHERE id = ?', [promoId]);
    if (!result.affectedRows) {
      return res.status(404).json({ error: 'Promo code not found.' });
    }
    res.json({ message: 'Promo code deleted.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listPromos,
  createPromo,
  updatePromo,
  deletePromo
};
