function normalizePhone(raw) {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\s\-()]/g, '').trim();
}

function isValidPhone(phone) {
  return /^\+?[0-9]{9,15}$/.test(phone);
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toBoolFlag(val, fallback = false) {
  if (val === undefined || val === null) return fallback ? 1 : 0;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'number') return val ? 1 : 0;
  const s = String(val).toLowerCase();
  return s === 'true' || s === '1' || s === 'yes' ? 1 : 0;
}

module.exports = {
  normalizePhone,
  isValidPhone,
  slugify,
  toBoolFlag
};
