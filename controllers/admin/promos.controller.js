const pool = require('../../config/db');
const { serializePromo } = require('../../utils/promoHelper');
const { toBoolFlag } = require('../../utils/validators');

function parseOptionalPositiveInt(val) {
  if (val === '' || val === null || val === undefined) return null;
  const parsed = parseInt(val, 10);
  return Number.isNaN(parsed) ? NaN : parsed;
}

function parseOptionalAmount(val) {
  if (val === '' || val === null || val === undefined) return null;
  const parsed = Number(val);
  return Number.isNaN(parsed) ? NaN : parsed;
}

function parseAndValidatePromoBody(body, curr = null) {
  const code = body.code !== undefined
    ? String(body.code || '').trim().toUpperCase()
    : curr.code;
  const discountType = body.discount_type !== undefined
    ? (body.discount_type === 'percentage' ? 'percentage' : 'fixed')
    : curr.discount_type;
  const discountValue = body.discount_value !== undefined
    ? Number(body.discount_value)
    : Number(curr.discount_value);
  const maxDiscountAmount = body.max_discount_amount !== undefined
    ? parseOptionalAmount(body.max_discount_amount)
    : (curr && curr.max_discount_amount !== null ? Number(curr.max_discount_amount) : null);
  const minOrderAmount = body.min_order_amount !== undefined
    ? Number(body.min_order_amount || 0)
    : Number((curr && curr.min_order_amount) || 0);
  const maxUses = body.max_uses !== undefined
    ? parseOptionalPositiveInt(body.max_uses)
    : (curr ? curr.max_uses : null);
  const maxUsesPerUser = body.max_uses_per_user !== undefined
    ? parseOptionalPositiveInt(body.max_uses_per_user)
    : (curr ? curr.max_uses_per_user : null);
  const firstOrderOnly = body.first_order_only !== undefined
    ? toBoolFlag(body.first_order_only, false)
    : (curr ? toBoolFlag(curr.first_order_only, false) : 0);
  const expiryDate = body.expiry_date !== undefined
    ? (body.expiry_date || null)
    : (curr ? curr.expiry_date : null);
  const isActive = body.is_active !== undefined
    ? toBoolFlag(body.is_active, true)
    : (curr ? curr.is_active : 1);

  if (!code || code.length < 3) {
    return { error: 'Promo code must be at least 3 characters.' };
  }
  if (Number.isNaN(discountValue) || discountValue <= 0) {
    return { error: 'Discount value must be greater than zero.' };
  }
  if (discountType === 'percentage' && discountValue > 100) {
    return { error: 'Percentage discount cannot exceed 100%.' };
  }
  if (maxDiscountAmount !== null && (Number.isNaN(maxDiscountAmount) || maxDiscountAmount <= 0)) {
    return { error: 'Max discount cap must be greater than zero when provided.' };
  }
  if (Number.isNaN(minOrderAmount) || minOrderAmount < 0) {
    return { error: 'Minimum order amount cannot be negative.' };
  }
  if (maxUses !== null && (Number.isNaN(maxUses) || maxUses < 1)) {
    return { error: 'Max total uses must be at least 1 when provided.' };
  }
  if (maxUsesPerUser !== null && (Number.isNaN(maxUsesPerUser) || maxUsesPerUser < 1)) {
    return { error: 'Max uses per customer must be at least 1 when provided.' };
  }

  return {
    data: {
      code,
      discountType,
      discountValue,
      maxDiscountAmount,
      minOrderAmount,
      maxUses,
      maxUsesPerUser,
      firstOrderOnly,
      expiryDate,
      isActive
    }
  };
}

async function listPromos(_req, res, next) {
  try {
    const [promos] = await pool.query(
      'SELECT * FROM promo_codes ORDER BY created_at DESC, id DESC'
    );
    res.json({
      promos: promos.map(serializePromo)
    });
  } catch (err) {
    next(err);
  }
}

async function createPromo(req, res, next) {
  try {
    const { data, error } = parseAndValidatePromoBody(req.body, null);
    if (error) {
      return res.status(400).json({ error });
    }

    const [result] = await pool.query(
      `INSERT INTO promo_codes
        (code, discount_type, discount_value, max_discount_amount, min_order_amount, max_uses, max_uses_per_user, first_order_only, expiry_date, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        data.code,
        data.discountType,
        data.discountValue,
        data.maxDiscountAmount,
        data.minOrderAmount,
        data.maxUses,
        data.maxUsesPerUser,
        data.firstOrderOnly,
        data.expiryDate,
        data.isActive
      ]
    );

    const [rows] = await pool.query('SELECT * FROM promo_codes WHERE id = ?', [result.insertId]);
    res.status(201).json({
      promo: serializePromo(rows[0])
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

    const { data, error } = parseAndValidatePromoBody(req.body, existing[0]);
    if (error) {
      return res.status(400).json({ error });
    }

    await pool.query(
      `UPDATE promo_codes
       SET code = ?, discount_type = ?, discount_value = ?, max_discount_amount = ?,
           min_order_amount = ?, max_uses = ?, max_uses_per_user = ?,
           first_order_only = ?, expiry_date = ?, is_active = ?
       WHERE id = ?`,
      [
        data.code,
        data.discountType,
        data.discountValue,
        data.maxDiscountAmount,
        data.minOrderAmount,
        data.maxUses,
        data.maxUsesPerUser,
        data.firstOrderOnly,
        data.expiryDate,
        data.isActive,
        promoId
      ]
    );

    const [rows] = await pool.query('SELECT * FROM promo_codes WHERE id = ?', [promoId]);
    res.json({ promo: serializePromo(rows[0]) });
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
