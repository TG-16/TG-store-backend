const pool = require('../../config/db');
const { slugify } = require('../../utils/validators');

async function listAdminCategories(_req, res, next) {
  try {
    const [categories] = await pool.query(
      `SELECT c.*, COUNT(CASE WHEN p.is_deleted = 0 THEN 1 END) AS product_count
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

async function createCategory(req, res, next) {
  try {
    const name = String(req.body.name || '').trim();
    const slug = slugify(req.body.slug || name);
    const icon = req.body.icon ? String(req.body.icon).trim() : 'category';
    const color = req.body.color ? String(req.body.color).trim() : '#99453a';

    if (!name || !slug) {
      return res.status(400).json({ error: 'Category name is required.' });
    }

    const [result] = await pool.query(
      'INSERT INTO categories (name, slug, icon, color) VALUES (?, ?, ?, ?)',
      [name, slug, icon, color]
    );
    const [rows] = await pool.query('SELECT * FROM categories WHERE id = ?', [result.insertId]);
    res.status(201).json({ category: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function updateCategory(req, res, next) {
  try {
    const catId = Number(req.params.id);
    const [existing] = await pool.query('SELECT * FROM categories WHERE id = ?', [catId]);
    if (!existing.length) {
      return res.status(404).json({ error: 'Category not found.' });
    }

    const curr = existing[0];
    const name = req.body.name !== undefined ? String(req.body.name).trim() : curr.name;
    const slug = req.body.slug !== undefined ? slugify(req.body.slug) : curr.slug;
    const icon = req.body.icon !== undefined ? String(req.body.icon).trim() : curr.icon;
    const color = req.body.color !== undefined ? String(req.body.color).trim() : curr.color;

    if (!name || !slug) {
      return res.status(400).json({ error: 'Category name is required.' });
    }

    await pool.query(
      'UPDATE categories SET name = ?, slug = ?, icon = ?, color = ? WHERE id = ?',
      [name, slug, icon, color, catId]
    );
    const [rows] = await pool.query('SELECT * FROM categories WHERE id = ?', [catId]);
    res.json({ category: rows[0] });
  } catch (err) {
    next(err);
  }
}

async function deleteCategory(req, res, next) {
  try {
    const catId = Number(req.params.id);
    const [result] = await pool.query('DELETE FROM categories WHERE id = ?', [catId]);
    if (!result.affectedRows) {
      return res.status(404).json({ error: 'Category not found.' });
    }
    res.json({ message: 'Category deleted.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listAdminCategories,
  createCategory,
  updateCategory,
  deleteCategory
};
