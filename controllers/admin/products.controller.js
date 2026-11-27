const fs = require('fs');
const path = require('path');
const pool = require('../../config/db');
const { attachImagesToProducts } = require('../../utils/dataHelpers');
const { toBoolFlag } = require('../../utils/validators');
const { getMediaType } = require('../../middlewares/upload.middleware');

async function insertProductMedia(productId, files) {
  if (!files || !files.length) return;

  const [existingPrimary] = await pool.query(
    "SELECT id FROM product_images WHERE product_id = ? AND media_type = 'image' AND is_primary = 1 LIMIT 1",
    [productId]
  );
  let hasPrimaryImage = existingPrimary.length > 0;

  for (const file of files) {
    const mediaUrl = `/uploads/products/${file.filename}`;
    const mediaType = getMediaType(file);
    const shouldBePrimary = mediaType === 'image' && !hasPrimaryImage ? 1 : 0;
    if (shouldBePrimary) hasPrimaryImage = true;

    await pool.query(
      'INSERT INTO product_images (product_id, image_url, media_type, is_primary) VALUES (?, ?, ?, ?)',
      [productId, mediaUrl, mediaType, shouldBePrimary]
    );
  }
}

async function listAdminProducts(req, res, next) {
  try {
    const { category, search } = req.query;
    const where = ['p.is_deleted = 0'];
    const params = [];

    if (category && category !== 'all') {
      where.push('(c.slug = ? OR c.id = ?)');
      params.push(category, Number(category) || 0);
    }

    if (search && search.trim()) {
      const term = `%${search.trim()}%`;
      where.push('(p.name LIKE ? OR p.description LIKE ?)');
      params.push(term, term);
    }

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE ${where.join(' AND ')}
       ORDER BY p.created_at DESC, p.id DESC`,
      params
    );

    const products = await attachImagesToProducts(pool, rows);
    res.json({ products });
  } catch (err) {
    next(err);
  }
}

async function getAdminProduct(req, res, next) {
  try {
    const productId = Number(req.params.id);
    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ? AND p.is_deleted = 0`,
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

async function createProduct(req, res, next) {
  try {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    const categoryId = req.body.category_id ? Number(req.body.category_id) : null;
    const price = Number(req.body.price);
    const stockQuantity = Math.max(0, parseInt(req.body.stock_quantity, 10) || 0);
    const isCustomOrderable = toBoolFlag(req.body.is_custom_orderable, false);
    const isFeatured = toBoolFlag(req.body.is_featured, false);
    const isOccasion = toBoolFlag(req.body.is_occasion, false);
    const isActive = toBoolFlag(req.body.is_active, true);

    if (!name || !description || Number.isNaN(price) || price < 0) {
      return res.status(400).json({ error: 'Name, description, and a valid price are required.' });
    }

    const [result] = await pool.query(
      `INSERT INTO products
        (category_id, name, description, price, stock_quantity, is_custom_orderable, is_featured, is_occasion, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        categoryId,
        name,
        description,
        price,
        stockQuantity,
        isCustomOrderable,
        isFeatured,
        isOccasion,
        isActive
      ]
    );

    const productId = result.insertId;
    await insertProductMedia(productId, req.files);

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [productId]
    );
    const [product] = await attachImagesToProducts(pool, rows);
    res.status(201).json({ product });
  } catch (err) {
    next(err);
  }
}

async function updateProduct(req, res, next) {
  try {
    const productId = Number(req.params.id);
    const [existing] = await pool.query(
      'SELECT * FROM products WHERE id = ? AND is_deleted = 0',
      [productId]
    );
    if (!existing.length) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    const current = existing[0];
    const name = req.body.name !== undefined ? String(req.body.name).trim() : current.name;
    const description = req.body.description !== undefined
      ? String(req.body.description).trim()
      : current.description;
    const categoryId = req.body.category_id !== undefined
      ? (req.body.category_id ? Number(req.body.category_id) : null)
      : current.category_id;
    const price = req.body.price !== undefined ? Number(req.body.price) : Number(current.price);
    const stockQuantity = req.body.stock_quantity !== undefined
      ? Math.max(0, parseInt(req.body.stock_quantity, 10) || 0)
      : current.stock_quantity;
    const isCustomOrderable = req.body.is_custom_orderable !== undefined
      ? toBoolFlag(req.body.is_custom_orderable)
      : current.is_custom_orderable;
    const isFeatured = req.body.is_featured !== undefined
      ? toBoolFlag(req.body.is_featured)
      : current.is_featured;
    const isOccasion = req.body.is_occasion !== undefined
      ? toBoolFlag(req.body.is_occasion)
      : current.is_occasion;
    const isActive = req.body.is_active !== undefined
      ? toBoolFlag(req.body.is_active)
      : current.is_active;

    if (!name || !description || Number.isNaN(price) || price < 0) {
      return res.status(400).json({ error: 'Name, description, and valid price are required.' });
    }

    await pool.query(
      `UPDATE products
       SET category_id = ?, name = ?, description = ?, price = ?, stock_quantity = ?,
           is_custom_orderable = ?, is_featured = ?, is_occasion = ?, is_active = ?
       WHERE id = ?`,
      [
        categoryId,
        name,
        description,
        price,
        stockQuantity,
        isCustomOrderable,
        isFeatured,
        isOccasion,
        isActive,
        productId
      ]
    );

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [productId]
    );
    const [product] = await attachImagesToProducts(pool, rows);
    res.json({ product });
  } catch (err) {
    next(err);
  }
}

async function deleteProduct(req, res, next) {
  try {
    const productId = Number(req.params.id);
    const [result] = await pool.query(
      'UPDATE products SET is_deleted = 1, is_active = 0 WHERE id = ? AND is_deleted = 0',
      [productId]
    );
    if (!result.affectedRows) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    res.json({ message: 'Product removed from catalog.' });
  } catch (err) {
    next(err);
  }
}

async function uploadImages(req, res, next) {
  try {
    const productId = Number(req.params.id);
    const [existing] = await pool.query(
      'SELECT id FROM products WHERE id = ? AND is_deleted = 0',
      [productId]
    );
    if (!existing.length) {
      return res.status(404).json({ error: 'Product not found.' });
    }

    if (!req.files || !req.files.length) {
      return res.status(400).json({ error: 'Please select at least one photo or video to upload.' });
    }

    await insertProductMedia(productId, req.files);

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [productId]
    );
    const [product] = await attachImagesToProducts(pool, rows);
    res.status(201).json({ product });
  } catch (err) {
    next(err);
  }
}

async function deleteProductImage(req, res, next) {
  try {
    const productId = Number(req.params.id);
    const imageId = Number(req.params.imageId);
    const [rows] = await pool.query(
      'SELECT * FROM product_images WHERE id = ? AND product_id = ?',
      [imageId, productId]
    );
    if (!rows.length) {
      return res.status(404).json({ error: 'Image not found.' });
    }

    const img = rows[0];
    await pool.query('DELETE FROM product_images WHERE id = ?', [imageId]);

    if (img.image_url && img.image_url.startsWith('/uploads/products/')) {
      const filePath = path.join(__dirname, '..', '..', img.image_url);
      fs.unlink(filePath, () => {});
    }

    if (img.is_primary) {
      const [nextImgs] = await pool.query(
        "SELECT id FROM product_images WHERE product_id = ? AND media_type = 'image' ORDER BY id ASC LIMIT 1",
        [productId]
      );
      if (nextImgs.length) {
        await pool.query('UPDATE product_images SET is_primary = 1 WHERE id = ?', [
          nextImgs[0].id
        ]);
      }
    }

    const [prodRows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [productId]
    );
    const [product] = await attachImagesToProducts(pool, prodRows);
    res.json({ product });
  } catch (err) {
    next(err);
  }
}

async function setPrimaryImage(req, res, next) {
  try {
    const productId = Number(req.params.id);
    const imageId = Number(req.params.imageId);
    const [target] = await pool.query(
      'SELECT id, media_type FROM product_images WHERE id = ? AND product_id = ?',
      [imageId, productId]
    );
    if (!target.length) {
      return res.status(404).json({ error: 'Media item not found.' });
    }
    if (target[0].media_type === 'video') {
      return res.status(400).json({ error: 'Only photos can be set as the primary card thumbnail.' });
    }
    await pool.query('UPDATE product_images SET is_primary = 0 WHERE product_id = ?', [
      productId
    ]);
    await pool.query(
      'UPDATE product_images SET is_primary = 1 WHERE id = ? AND product_id = ?',
      [imageId, productId]
    );
    const [prodRows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [productId]
    );
    const [product] = await attachImagesToProducts(pool, prodRows);
    res.json({ product });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listAdminProducts,
  getAdminProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  uploadImages,
  deleteProductImage,
  setPrimaryImage
};
