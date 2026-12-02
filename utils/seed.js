const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');

async function seed() {
  const localSchemaPath = path.join(__dirname, '..', 'database', 'schema.sql');
  const rootSchemaPath = path.join(__dirname, '..', '..', 'database', 'schema.sql');
  const schemaPath = fs.existsSync(localSchemaPath) ? localSchemaPath : rootSchemaPath;
  const schemaSql = fs.readFileSync(schemaPath, 'utf8')
    .replace(/^\s*CREATE\s+DATABASE\b[^;]*;/gim, '')
    .replace(/^\s*USE\s+[^;]*;/gim, '');

  const dbName = process.env.DB_NAME || 'papercraft';
  const baseConfig = {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true
  };

  let conn;
  try {
    // On local MySQL, auto-create the database if user has privileges
    conn = await mysql.createConnection(baseConfig);
    try {
      await conn.query(
        `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
      );
      await conn.query(`USE \`${dbName}\``);
    } catch {
      await conn.end();
      conn = await mysql.createConnection({ ...baseConfig, database: dbName });
    }
  } catch {
    // On cPanel shared MySQL, user must connect directly to the pre-created database
    conn = await mysql.createConnection({ ...baseConfig, database: dbName });
  }

  try {
    console.log('Applying database schema...');
    await conn.query(schemaSql);

    // Ensure media_type column exists for databases created before video support
    const [mediaCol] = await conn.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'product_images' AND COLUMN_NAME = 'media_type'`,
      [dbName]
    );
    if (!mediaCol.length) {
      await conn.query(
        "ALTER TABLE product_images ADD COLUMN media_type ENUM('image', 'video') NOT NULL DEFAULT 'image' AFTER image_url"
      );
      console.log('Added media_type column to product_images.');
    }

    // 1. Seed Admin User
    const adminPhone = process.env.ADMIN_DEFAULT_PHONE || '+251911000000';
    const adminPassword = process.env.ADMIN_DEFAULT_PASSWORD || 'Admin@PaperCraft2026';
    const [existingAdmins] = await conn.query(
      'SELECT id FROM users WHERE phone_number = ?',
      [adminPhone]
    );
    if (!existingAdmins.length) {
      const hash = await bcrypt.hash(adminPassword, 10);
      await conn.query(
        `INSERT INTO users (full_name, phone_number, password_hash, dorm_block_room, role)
         VALUES (?, ?, ?, ?, 'admin')`,
        ['TGstore Studio Admin', adminPhone, hash, 'Main Campus Craft Studio']
      );
      console.log(`Seeded admin user (${adminPhone})`);
    }

    // 2. Seed Demo Student Customer
    const studentPhone = '+251912345678';
    let studentId;
    const [existingStudents] = await conn.query(
      'SELECT id FROM users WHERE phone_number = ?',
      [studentPhone]
    );
    if (!existingStudents.length) {
      const hash = await bcrypt.hash('Student123', 10);
      const [res] = await conn.query(
        `INSERT INTO users (full_name, phone_number, password_hash, dorm_block_room, role)
         VALUES (?, ?, ?, ?, 'customer')`,
        ['Bethlehem Tadesse', studentPhone, hash, 'Main Campus, Block 14, Room 208']
      );
      studentId = res.insertId;
      console.log(`Seeded demo customer (${studentPhone} / Student123)`);
    } else {
      studentId = existingStudents[0].id;
    }

    // 3. Seed Categories
    const categories = [
      { name: 'Paper Flowers', slug: 'flowers', icon: 'local_florist', color: '#99453a' },
      { name: 'Paper Planes', slug: 'planes', icon: 'flight', color: '#526259' },
      { name: "Valentine's Sets", slug: 'valentines', icon: 'favorite', color: '#d9776a' },
      { name: 'Birthday Cards', slug: 'cards', icon: 'cake', color: '#675d4e' },
      { name: 'Seasonal Crafts', slug: 'seasonal', icon: 'park', color: '#526259' },
      { name: 'Custom Orders', slug: 'custom', icon: 'auto_fix_high', color: '#99453a' }
    ];

    const categoryMap = {};
    for (const cat of categories) {
      await conn.query(
        `INSERT INTO categories (name, slug, icon, color)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE name = VALUES(name), icon = VALUES(icon), color = VALUES(color)`,
        [cat.name, cat.slug, cat.icon, cat.color]
      );
      const [[row]] = await conn.query('SELECT id FROM categories WHERE slug = ?', [cat.slug]);
      categoryMap[cat.slug] = row.id;
    }
    console.log('Seeded categories.');

    // 4. Seed Products (only if table is empty)
    const [[{ productCount }]] = await conn.query('SELECT COUNT(*) AS productCount FROM products');
    const productIds = [];
    if (productCount === 0) {
      const seedProducts = [
        {
          category_slug: 'flowers',
          name: 'Crimson Paper Rose Bouquet',
          description: 'Five hand-sculpted crimson crepe paper roses wrapped in unbleached kraft cardstock with a natural jute bow. Lasts forever and needs no watering.',
          price: 80,
          stock_quantity: 10,
          is_custom_orderable: 1,
          is_featured: 1,
          is_occasion: 1,
          image: '/uploads/seed/rose-bouquet.jpg'
        },
        {
          category_slug: 'flowers',
          name: 'Single Velvet Paper Rose',
          description: 'One sculpted velvet-textured deep crimson paper rose with scored botanical leaves in an eco-friendly kraft sleeve — sweet, simple, and timeless.',
          price: 25,
          stock_quantity: 4,
          is_custom_orderable: 0,
          is_featured: 1,
          is_occasion: 0,
          image: '/uploads/seed/single-rose.jpg'
        },
        {
          category_slug: 'planes',
          name: 'Geometric Origami Display Plane',
          description: 'Precision-folded sculptural origami jet made from heavyweight 300gsm textured cardstock, mounted on a minimal desk stand.',
          price: 35,
          stock_quantity: 8,
          is_custom_orderable: 1,
          is_featured: 1,
          is_occasion: 0,
          image: '/uploads/seed/origami-plane.jpg'
        },
        {
          category_slug: 'valentines',
          name: "Sweetheart Valentine's Gift Box",
          description: 'Our signature couple gift set: handcrafted crimson paper rose, 3D pop-up botanical card, and an origami keepsake heart packed in a kraft ribbon box.',
          price: 140,
          stock_quantity: 15,
          is_custom_orderable: 1,
          is_featured: 1,
          is_occasion: 1,
          image: '/uploads/seed/valentine-box.jpg'
        },
        {
          category_slug: 'cards',
          name: 'Pop-Up Botanical Birthday Card',
          description: 'Open this ivory heavyweight card to reveal a multi-layered 3D botanical garden of paper roses and eucalyptus leaves with room for your personal dedication.',
          price: 45,
          stock_quantity: 12,
          is_custom_orderable: 1,
          is_featured: 1,
          is_occasion: 0,
          image: '/uploads/seed/popup-card.jpg'
        },
        {
          category_slug: 'valentines',
          name: "Valentine's Heart & Rose Duo",
          description: 'A geometric ruby-red origami heart paired with a miniature scarlet paper rose resting on shredded kraft bedding.',
          price: 130,
          stock_quantity: 9,
          is_custom_orderable: 1,
          is_featured: 0,
          is_occasion: 1,
          image: '/uploads/seed/heart-rose-duo.jpg'
        },
        {
          category_slug: 'seasonal',
          name: 'Origami Kusudama Blossom Star',
          description: 'Multi-layered patterned origami floral star crafted from vibrant printed craft sheets — ideal for dorm wall decor or festive gifting.',
          price: 60,
          stock_quantity: 6,
          is_custom_orderable: 1,
          is_featured: 0,
          is_occasion: 1,
          image: '/uploads/seed/blossom-star.jpg'
        },
        {
          category_slug: 'seasonal',
          name: 'Pleated Paper Lantern Trio',
          description: 'Set of three geometric accordion-folded paper lanterns in warm pastel & botanical tones for cozy dorm room ambiance (LED tea-light safe).',
          price: 75,
          stock_quantity: 7,
          is_custom_orderable: 1,
          is_featured: 0,
          is_occasion: 1,
          image: '/uploads/seed/paper-lanterns.jpg'
        }
      ];

      for (const p of seedProducts) {
        const [res] = await conn.query(
          `INSERT INTO products
            (category_id, name, description, price, stock_quantity, is_custom_orderable, is_featured, is_occasion, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
          [
            categoryMap[p.category_slug],
            p.name,
            p.description,
            p.price,
            p.stock_quantity,
            p.is_custom_orderable,
            p.is_featured,
            p.is_occasion
          ]
        );
        productIds.push({ id: res.insertId, ...p });
        await conn.query(
          'INSERT INTO product_images (product_id, image_url, is_primary) VALUES (?, ?, 1)',
          [res.insertId, p.image]
        );
      }
      console.log(`Seeded ${seedProducts.length} products.`);
    }

    // 5. Seed Promo Codes
    const promos = [
      {
        code: 'CAMPUSLOVE',
        discount_type: 'fixed',
        discount_value: 20,
        min_order_amount: 50,
        max_uses: 50,
        used_count: 14,
        expiry_date: '2027-06-30 23:59:59',
        is_active: 1
      },
      {
        code: 'FRESHERS10',
        discount_type: 'percentage',
        discount_value: 10,
        min_order_amount: 0,
        max_uses: 100,
        used_count: 28,
        expiry_date: '2027-09-30 23:59:59',
        is_active: 1
      },
      {
        code: 'VALENTINE25',
        discount_type: 'fixed',
        discount_value: 25,
        min_order_amount: 120,
        max_uses: 30,
        used_count: 0,
        expiry_date: '2027-03-01 23:59:59',
        is_active: 1
      }
    ];

    for (const promo of promos) {
      await conn.query(
        `INSERT IGNORE INTO promo_codes
          (code, discount_type, discount_value, min_order_amount, max_uses, used_count, expiry_date, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          promo.code,
          promo.discount_type,
          promo.discount_value,
          promo.min_order_amount,
          promo.max_uses,
          promo.used_count,
          promo.expiry_date,
          promo.is_active
        ]
      );
    }
    console.log('Seeded promo codes.');

    // 6. Seed Sample Orders (only if empty)
    const [[{ orderCount }]] = await conn.query('SELECT COUNT(*) AS orderCount FROM orders');
    if (orderCount === 0 && productIds.length >= 5) {
      const box = productIds[3];
      const card = productIds[4];
      const rose = productIds[1];

      const [o1] = await conn.query(
        `INSERT INTO orders
          (order_code, user_id, promo_code_snapshot, delivery_address, special_note, subtotal, discount_amount, total, status)
         VALUES ('PC-1001', ?, 'CAMPUSLOVE', 'Main Campus, Block 14, Room 208', 'It is an anniversary surprise, please call when outside Block 14!', 185, 20, 165, 'pending')`,
        [studentId]
      );
      await conn.query(
        `INSERT INTO order_items
          (order_id, product_id, product_name, product_price, product_image, quantity, custom_message, item_total)
         VALUES (?, ?, ?, ?, ?, 1, 'For Yohannes, Happy 1st Anniversary!', ?)`,
        [o1.insertId, box.id, box.name, box.price, box.image, box.price]
      );
      await conn.query(
        `INSERT INTO order_items
          (order_id, product_id, product_name, product_price, product_image, quantity, custom_message, item_total)
         VALUES (?, ?, ?, ?, ?, 1, NULL, ?)`,
        [o1.insertId, card.id, card.name, card.price, card.image, card.price]
      );

      const [o2] = await conn.query(
        `INSERT INTO orders
          (order_code, user_id, delivery_address, subtotal, discount_amount, total, status, admin_note)
         VALUES ('PC-1002', ?, 'Main Campus, Block 14, Room 208', 25, 0, 25, 'delivered', 'Handed over at Block 14 gate, cash received.')`,
        [studentId]
      );
      await conn.query(
        `INSERT INTO order_items
          (order_id, product_id, product_name, product_price, product_image, quantity, item_total)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
        [o2.insertId, rose.id, rose.name, rose.price, rose.image, rose.price]
      );
      console.log('Seeded sample orders.');
    }

    console.log('Database seeding complete.');
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  seed().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  });
}

module.exports = seed;
