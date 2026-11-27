const pool = require('../config/db');
const { attachImagesToProducts } = require('../utils/dataHelpers');

async function listCategories(_req, res, next) {
  try {
    const [categories] = await pool.query(
      `SELECT c.id, c.name, c.slug, c.icon, c.color,
              COUNT(CASE WHEN p.is_active = 1 AND p.is_deleted = 0 THEN 1 END) AS product_count
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       GROUP BY c.id
       ORDER BY c.id ASC`
    );
    res.json({ categories });
  } catch (err) {
    next(err);
  }
}

async function listProducts(req, res, next) {
  try {
    const { category, search, featured, occasion, custom, sort } = req.query;

    const where = ['p.is_deleted = 0', 'p.is_active = 1'];
    const params = [];

    if (category && category !== 'all') {
      if (category === 'custom') {
        where.push('p.is_custom_orderable = 1');
      } else {
        where.push('(c.slug = ? OR c.id = ?)');
        params.push(category, Number(category) || 0);
      }
    }

    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      where.push('(p.name LIKE ? OR p.description LIKE ? OR c.name LIKE ?)');
      params.push(term, term, term);
    }

    if (featured === 'true' || featured === '1') {
      where.push('p.is_featured = 1');
    }

    if (occasion === 'true' || occasion === '1') {
      where.push('p.is_occasion = 1');
    }

    if (custom === 'true' || custom === '1') {
      where.push('p.is_custom_orderable = 1');
    }

    let orderBy = 'p.created_at DESC, p.id DESC';
    if (sort === 'price_asc') orderBy = 'p.price ASC, p.id DESC';
    else if (sort === 'price_desc') orderBy = 'p.price DESC, p.id DESC';

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug, c.color AS category_color
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE ${where.join(' AND ')}
       ORDER BY ${orderBy}`,
      params
    );

    const products = await attachImagesToProducts(pool, rows);
    res.json({ products });
  } catch (err) {
    next(err);
  }
}

async function getProductById(req, res, next) {
  try {
    const productId = Number(req.params.id);
    if (!productId) {
      return res.status(400).json({ error: 'Invalid product ID.' });
    }

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug, c.color AS category_color
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ? AND p.is_deleted = 0 AND p.is_active = 1`,
      [productId]
    );

    if (!rows.length) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const [product] = await attachImagesToProducts(pool, rows);
    res.json({ product });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listCategories,
  listProducts,
  getProductById
};
