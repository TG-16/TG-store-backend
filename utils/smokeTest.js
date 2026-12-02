const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
process.env.SKIP_SERVER_LISTEN = '1';
const http = require('http');
const app = require('../app');
const pool = require('../config/db');

async function runSmokeTest() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  const reqJson = async (method, path, body = null, token = null) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json();
    return { status: res.status, data };
  };

  const assert = (cond, msg) => {
    if (!cond) throw new Error(`Assertion failed: ${msg}`);
  };

  const created = { userId: null, orderId: null, productId: null, promoId: null, catId: null };

  try {
    // 1. Health + Public Catalog
    const health = await reqJson('GET', '/health');
    assert(health.status === 200 && health.data.status === 'ok', 'Health check OK');

    const cats = await reqJson('GET', '/categories');
    assert(cats.status === 200 && cats.data.categories.length >= 6, 'Categories seeded');

    const prods = await reqJson('GET', '/products');
    assert(prods.status === 200 && prods.data.products.length >= 8, 'Products seeded');
    const firstProd = prods.data.products[0];

    const prodDetail = await reqJson('GET', `/products/${firstProd.id}`);
    assert(prodDetail.status === 200 && prodDetail.data.product.id === firstProd.id, 'Product detail OK');

    // 2. Customer Registration (address optional) & Login
    const testPhone = `+2519${Date.now().toString().slice(-8)}`;
    const reg = await reqJson('POST', '/auth/register', {
      full_name: 'Smoke Test Student',
      phone_number: testPhone,
      password: 'Password123'
    });
    assert(reg.status === 201 && reg.data.token, 'Customer registered without address');
    const custToken = reg.data.token;
    created.userId = reg.data.user.id;

    const loginRes = await reqJson('POST', '/auth/login', {
      phone_number: testPhone,
      password: 'Password123'
    });
    assert(loginRes.status === 200 && loginRes.data.token, 'Customer login OK');

    // Verify customer cannot access admin endpoints
    const forbiddenAdmin = await reqJson('GET', '/admin/dashboard/stats', null, custToken);
    assert(forbiddenAdmin.status === 403, 'Customer blocked from admin stats');

    // 3. Server-side Cart
    const addCart = await reqJson(
      'POST',
      '/cart',
      { product_id: firstProd.id, quantity: 2, custom_message: 'Happy Testing!' },
      custToken
    );
    assert(addCart.status === 201 && addCart.data.totalCount === 2, 'Added to server cart');

    const cartFetch = await reqJson('GET', '/cart', null, custToken);
    assert(cartFetch.status === 200 && cartFetch.data.items.length === 1, 'Server cart persisted');
    const cartItemId = cartFetch.data.items[0].id;

    const cartUpdate = await reqJson('PUT', `/cart/${cartItemId}`, { quantity: 1 }, custToken);
    assert(cartUpdate.status === 200 && cartUpdate.data.totalCount === 1, 'Cart quantity updated');

    // 4. Promo validation & Order Creation (requires delivery address since skipped at reg)
    const noAddrOrder = await reqJson('POST', '/orders', {}, custToken);
    assert(noAddrOrder.status === 400, 'Checkout rejects missing delivery address');

    const promoCheck = await reqJson('POST', '/promo/validate', { code: 'FRESHERS10' }, custToken);
    assert(promoCheck.status === 200 && promoCheck.data.valid, 'Promo validated');

    const createOrd = await reqJson(
      'POST',
      '/orders',
      {
        delivery_address: 'Block 9, Room 101',
        special_note: 'Call before arriving',
        promo_code: 'FRESHERS10'
      },
      custToken
    );
    assert(createOrd.status === 201 && createOrd.data.order.order_code.startsWith('PC-'), 'Order created');
    created.orderId = createOrd.data.order.id;

    // Verify cart cleared & dorm address saved to user profile
    const postCart = await reqJson('GET', '/cart', null, custToken);
    assert(postCart.data.items.length === 0, 'Cart cleared after order');
    const prof = await reqJson('GET', '/profile', null, custToken);
    assert(prof.data.user.dorm_block_room === 'Block 9, Room 101', 'Address saved to profile');

    // 5. Order History & Detail
    const myOrders = await reqJson('GET', '/orders/my', null, custToken);
    assert(myOrders.status === 200 && myOrders.data.orders.length === 1, 'Order history lists new order');

    // 6. Admin Setup Guard & Login & Operations
    const setupStatus = await reqJson('GET', '/auth/admin/setup-status');
    assert(setupStatus.status === 200 && setupStatus.data.needsSetup === false, 'Admin setup status reports locked when admin exists');

    const lockedSetup = await reqJson('POST', '/auth/admin/setup', {
      setup_key: process.env.ADMIN_SETUP_KEY || 'wrong',
      full_name: 'Blocked Admin',
      phone_number: '+251911999888',
      password: 'Password123'
    });
    assert(lockedSetup.status === 403, 'Admin setup blocked when admin already exists');

    const adminLogin = await reqJson('POST', '/auth/admin/login', {
      phone_number: process.env.ADMIN_DEFAULT_PHONE || '+251911000000',
      password: process.env.ADMIN_DEFAULT_PASSWORD || 'Admin@PaperCraft2026'
    });
    assert(adminLogin.status === 200 && adminLogin.data.user.role === 'admin', 'Admin login OK');
    const adminToken = adminLogin.data.token;

    const dash = await reqJson('GET', '/admin/dashboard/stats', null, adminToken);
    assert(dash.status === 200 && dash.data.stats.total_customers >= 1, 'Admin dashboard stats OK');

    // Cancel test order -> restores stock!
    const cancelOrd = await reqJson(
      'PUT',
      `/admin/orders/${created.orderId}/status`,
      { status: 'cancelled', admin_note: 'Smoke test cleanup' },
      adminToken
    );
    assert(cancelOrd.status === 200 && cancelOrd.data.order.status === 'cancelled', 'Order status updated & stock restored');

    // Admin Category, Product, Promo CRUD
    const newCat = await reqJson('POST', '/admin/categories', { name: 'Temp Cat', icon: 'star', color: '#99453a' }, adminToken);
    assert(newCat.status === 201, 'Admin category create OK');
    created.catId = newCat.data.category.id;

    const form = new FormData();
    form.append('name', 'Temp Smoke Product With Video');
    form.append('description', 'Temporary test product with video and photo');
    form.append('category_id', String(created.catId));
    form.append('price', '55');
    form.append('stock_quantity', '5');
    form.append('is_custom_orderable', 'true');
    form.append('images', new Blob([Buffer.from('fake-mp4-bytes')], { type: 'video/mp4' }), 'demo.mp4');
    form.append('images', new Blob([Buffer.from('fake-jpg-bytes')], { type: 'image/jpeg' }), 'cover.jpg');

    const newProdRes = await fetch(`${baseUrl}/admin/products`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: form
    });
    const newProdData = await newProdRes.json();
    assert(newProdRes.status === 201, 'Admin multipart product create OK');
    assert(newProdData.product.has_video === true, 'Product has_video flag is true');
    assert(newProdData.product.images.length === 2, 'Product stored both video and photo');
    assert(newProdData.product.primary_media_type === 'image', 'Primary thumbnail prefers image over video');
    created.productId = newProdData.product.id;
    created.uploadedFiles = newProdData.product.images.map((m) => m.image_url);

    const videoItem = newProdData.product.images.find((m) => m.media_type === 'video');
    assert(Boolean(videoItem), 'Video media_type stored accurately');
    const badPrimary = await reqJson(
      'PUT',
      `/admin/products/${created.productId}/images/${videoItem.id}/primary`,
      null,
      adminToken
    );
    assert(badPrimary.status === 400, 'Rejects setting video as primary image');

    const newPromo = await reqJson(
      'POST',
      '/admin/promos',
      { code: `TEST${Date.now().toString().slice(-4)}`, discount_type: 'fixed', discount_value: 10 },
      adminToken
    );
    assert(newPromo.status === 201, 'Admin promo create OK');
    created.promoId = newPromo.data.promo.id;

    const customers = await reqJson('GET', '/admin/customers', null, adminToken);
    assert(customers.status === 200 && customers.data.customers.length >= 1, 'Admin customers list OK');

    console.log('ALL API & DATABASE SMOKE TESTS PASSED!');
  } finally {
    // Cleanup test records and restore FRESHERS10 used_count
    try {
      if (created.orderId) {
        await pool.query('UPDATE promo_codes SET used_count = GREATEST(0, used_count - 1) WHERE code = "FRESHERS10"');
        await pool.query('DELETE FROM orders WHERE id = ?', [created.orderId]);
      }
      if (created.userId) await pool.query('DELETE FROM users WHERE id = ?', [created.userId]);
      if (created.uploadedFiles) {
        for (const u of created.uploadedFiles) {
          if (u.startsWith('/uploads/products/')) {
            fs.unlink(path.join(__dirname, '..', u), () => {});
          }
        }
      }
      if (created.productId) await pool.query('DELETE FROM products WHERE id = ?', [created.productId]);
      if (created.promoId) await pool.query('DELETE FROM promo_codes WHERE id = ?', [created.promoId]);
      if (created.catId) await pool.query('DELETE FROM categories WHERE id = ?', [created.catId]);
    } catch (cleanErr) {
      console.error('Cleanup error:', cleanErr);
    }
    await pool.end();
    server.close();
  }
}

runSmokeTest().catch((err) => {
  console.error(err);
  process.exit(1);
});
