function serializePromo(p) {
  return {
    ...p,
    discount_value: Number(p.discount_value),
    max_discount_amount: p.max_discount_amount !== null && p.max_discount_amount !== undefined
      ? Number(p.max_discount_amount)
      : null,
    min_order_amount: Number(p.min_order_amount || 0),
    max_uses: p.max_uses !== null && p.max_uses !== undefined ? Number(p.max_uses) : null,
    max_uses_per_user: p.max_uses_per_user !== null && p.max_uses_per_user !== undefined
      ? Number(p.max_uses_per_user)
      : null,
    first_order_only: Boolean(p.first_order_only),
    used_count: Number(p.used_count || 0),
    is_active: Boolean(p.is_active)
  };
}

function calculatePromoDiscount(promo, subtotal) {
  let discountAmount = 0;
  if (promo.discount_type === 'percentage') {
    discountAmount = (subtotal * Number(promo.discount_value)) / 100;
  } else {
    discountAmount = Number(promo.discount_value);
  }

  const maxCap = promo.max_discount_amount !== null && promo.max_discount_amount !== undefined
    ? Number(promo.max_discount_amount)
    : null;
  if (maxCap !== null && !Number.isNaN(maxCap)) {
    discountAmount = Math.min(discountAmount, maxCap);
  }

  return Math.min(subtotal, Math.max(0, Number(discountAmount.toFixed(2))));
}

/**
 * Validates a promo code against subtotal, activity, global/per-user usage limits,
 * first-order eligibility (excluding cancelled orders), max discount cap, and expiry.
 * Returns { valid, promo, discountAmount, error } without throwing on business errors.
 */
async function evaluatePromoCode(db, rawCode, subtotal, userId = null, { lock = false } = {}) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    return { valid: false, error: 'Please enter a promo code.' };
  }

  const lockClause = lock ? ' FOR UPDATE' : '';
  const [rows] = await db.query(
    `SELECT * FROM promo_codes WHERE UPPER(code) = ?${lockClause}`,
    [code]
  );

  if (!rows.length) {
    return { valid: false, error: 'Promo code not found.' };
  }

  const promo = rows[0];
  if (!promo.is_active) {
    return { valid: false, error: 'This promo code is currently disabled.' };
  }

  if (promo.expiry_date && new Date(promo.expiry_date) < new Date()) {
    return { valid: false, error: 'This promo code has expired.' };
  }

  if (promo.max_uses !== null && Number(promo.used_count) >= Number(promo.max_uses)) {
    return { valid: false, error: 'This promo code has reached its redemption limit.' };
  }

  const minAmount = Number(promo.min_order_amount || 0);
  if (subtotal < minAmount) {
    return {
      valid: false,
      error: `Minimum order of ${minAmount} ETB is required for ${promo.code}.`
    };
  }

  if (userId && Boolean(promo.first_order_only)) {
    const [[{ count: priorOrders }]] = await db.query(
      `SELECT COUNT(*) AS count
       FROM orders
       WHERE user_id = ? AND status != 'cancelled'${lockClause}`,
      [userId]
    );
    if (priorOrders > 0) {
      return {
        valid: false,
        error: `${promo.code} is valid only on a customer's first order.`
      };
    }
  }

  if (userId && promo.max_uses_per_user !== null && promo.max_uses_per_user !== undefined) {
    const perUserLimit = Number(promo.max_uses_per_user);
    const [[{ count: userClaims }]] = await db.query(
      `SELECT COUNT(*) AS count
       FROM orders
       WHERE user_id = ?
         AND status != 'cancelled'
         AND (promo_code_id = ? OR UPPER(promo_code_snapshot) = ?)${lockClause}`,
      [userId, promo.id, promo.code.toUpperCase()]
    );
    if (userClaims >= perUserLimit) {
      return {
        valid: false,
        error: perUserLimit === 1
          ? `You have already used ${promo.code}.`
          : `You have reached the ${perUserLimit}-use limit per customer for ${promo.code}.`
      };
    }
  }

  const discountAmount = calculatePromoDiscount(promo, subtotal);

  return {
    valid: true,
    promo: serializePromo(promo),
    discountAmount
  };
}

async function getEligiblePromos(db, userId) {
  const [[{ count: priorOrders }]] = await db.query(
    "SELECT COUNT(*) AS count FROM orders WHERE user_id = ? AND status != 'cancelled'",
    [userId]
  );

  if (priorOrders > 0) {
    return { isFirstOrderEligible: false, promos: [] };
  }

  const [rows] = await db.query(
    `SELECT * FROM promo_codes
     WHERE is_active = 1
       AND first_order_only = 1
       AND (expiry_date IS NULL OR expiry_date >= NOW())
       AND (max_uses IS NULL OR used_count < max_uses)
     ORDER BY (discount_type = 'percentage') DESC, discount_value DESC, id DESC`
  );

  return {
    isFirstOrderEligible: true,
    promos: rows.map(serializePromo)
  };
}

module.exports = {
  evaluatePromoCode,
  getEligiblePromos,
  serializePromo,
  calculatePromoDiscount
};
