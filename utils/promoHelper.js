/**
 * Validates a promo code against subtotal, activity, usage limits, and expiry.
 * Returns { valid, promo, discountAmount, error } without throwing on business errors.
 */
async function evaluatePromoCode(db, rawCode, subtotal) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) {
    return { valid: false, error: 'Please enter a promo code.' };
  }

  const [rows] = await db.query(
    'SELECT * FROM promo_codes WHERE UPPER(code) = ?',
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

  if (promo.max_uses !== null && promo.used_count >= promo.max_uses) {
    return { valid: false, error: 'This promo code has reached its redemption limit.' };
  }

  const minAmount = Number(promo.min_order_amount || 0);
  if (subtotal < minAmount) {
    return {
      valid: false,
      error: `Minimum order of ${minAmount} ETB is required for ${promo.code}.`
    };
  }

  let discountAmount = 0;
  if (promo.discount_type === 'percentage') {
    discountAmount = (subtotal * Number(promo.discount_value)) / 100;
  } else {
    discountAmount = Number(promo.discount_value);
  }

  discountAmount = Math.min(subtotal, Math.max(0, Number(discountAmount.toFixed(2))));

  return {
    valid: true,
    promo,
    discountAmount
  };
}

module.exports = { evaluatePromoCode };
