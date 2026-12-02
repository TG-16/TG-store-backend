const fs = require('fs');
const path = require('path');
const defaultPool = require('../config/db');

const STARTER_CATEGORIES = [
  { name: 'Paper Flowers', slug: 'flowers', icon: 'local_florist', color: '#99453a' },
  { name: 'Paper Planes', slug: 'planes', icon: 'flight', color: '#526259' },
  { name: "Valentine's Sets", slug: 'valentines', icon: 'favorite', color: '#d9776a' },
  { name: 'Birthday Cards', slug: 'cards', icon: 'cake', color: '#675d4e' },
  { name: 'Seasonal Crafts', slug: 'seasonal', icon: 'park', color: '#526259' },
  { name: 'Custom Orders', slug: 'custom', icon: 'auto_fix_high', color: '#99453a' }
];

function getSchemaStatements() {
  const localSchemaPath = path.join(__dirname, '..', 'database', 'schema.sql');
  const rootSchemaPath = path.join(__dirname, '..', '..', 'database', 'schema.sql');
  const schemaPath = fs.existsSync(localSchemaPath) ? localSchemaPath : rootSchemaPath;
  const rawSql = fs.readFileSync(schemaPath, 'utf8')
    .replace(/^\s*--.*$/gm, '')
    .replace(/^\s*CREATE\s+DATABASE\b[^;]*;/gim, '')
    .replace(/^\s*USE\s+[^;]*;/gim, '');

  return rawSql
    .split(';')
    .map((stmt) => stmt.trim())
    .filter(Boolean);
}

async function ensureMediaTypeColumn(conn) {
  const [cols] = await conn.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_images' AND COLUMN_NAME = 'media_type'`
  );
  if (!cols.length) {
    await conn.query(
      "ALTER TABLE product_images ADD COLUMN media_type ENUM('image', 'video') NOT NULL DEFAULT 'image' AFTER image_url"
    );
  }
}

async function withTransaction(connOrPool, fn) {
  const isPool = typeof connOrPool.getConnection === 'function';
  const conn = isPool ? await connOrPool.getConnection() : connOrPool;
  await conn.beginTransaction();
  try {
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      // Ignore rollback failures on broken connections
    }
    throw err;
  } finally {
    if (isPool) {
      conn.release();
    }
  }
}

async function seedStarterCategories(connOrPool, { onlyIfEmpty = true } = {}) {
  return withTransaction(connOrPool, async (txConn) => {
    if (onlyIfEmpty) {
      const [[{ count }]] = await txConn.query(
        'SELECT COUNT(*) AS count FROM categories FOR UPDATE'
      );
      if (count > 0) {
        return {};
      }
    }

    const values = STARTER_CATEGORIES.map((cat) => [
      cat.name,
      cat.slug,
      cat.icon,
      cat.color
    ]);
    await txConn.query(
      `INSERT INTO categories (name, slug, icon, color)
       VALUES ?
       ON DUPLICATE KEY UPDATE name = VALUES(name), icon = VALUES(icon), color = VALUES(color)`,
      [values]
    );

    const slugs = STARTER_CATEGORIES.map((cat) => cat.slug);
    const [rows] = await txConn.query(
      'SELECT id, slug FROM categories WHERE slug IN (?)',
      [slugs]
    );

    const categoryMap = {};
    for (const row of rows) {
      categoryMap[row.slug] = row.id;
    }
    return categoryMap;
  });
}

async function bootstrapDatabase(conn = defaultPool) {
  const statements = getSchemaStatements();
  for (const stmt of statements) {
    await conn.query(stmt);
  }
  await ensureMediaTypeColumn(conn);
  await seedStarterCategories(conn, { onlyIfEmpty: true });
}

let bootstrapped = false;
let bootstrapPromise = null;

async function ensureBootstrapped() {
  if (bootstrapped) return;
  if (!bootstrapPromise) {
    bootstrapPromise = bootstrapDatabase(defaultPool)
      .then(() => {
        bootstrapped = true;
      })
      .catch((err) => {
        bootstrapPromise = null;
        throw err;
      });
  }
  return bootstrapPromise;
}

module.exports = {
  STARTER_CATEGORIES,
  bootstrapDatabase,
  ensureMediaTypeColumn,
  seedStarterCategories,
  ensureBootstrapped
};
