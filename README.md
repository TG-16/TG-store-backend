# TGstore — Backend API Server

REST API backend for **TGstore** (handmade paper artifacts campus e-commerce platform). Built with **Node.js**, **Express**, and **MySQL**, featuring JWT authentication, server-persisted shopping carts, transactional Cash-on-Delivery orders, promo codes, and local photo/video uploads.

---

## Tech Stack

- **Runtime:** Node.js
- **Framework:** Express 4
- **Database:** MySQL (`mysql2/promise` connection pool)
- **Auth & Security:** `bcryptjs` password hashing, `jsonwebtoken` (JWT), parameterized SQL queries
- **Media Uploads:** `multer` (supports `JPG`, `PNG`, `WEBP` images and `MP4`, `WEBM`, `MOV` videos up to 50MB/file)

---

## Folder Structure

```
server/
├── config/
│   └── db.js               # MySQL connection pool
├── controllers/
│   ├── auth.controller.js
│   ├── cart.controller.js
│   ├── order.controller.js
│   ├── product.controller.js
│   ├── profile.controller.js
│   └── admin/              # dashboard, products, orders, promos, customers, categories
├── middlewares/
│   ├── auth.middleware.js
│   ├── adminOnly.middleware.js
│   ├── upload.middleware.js
│   └── error.middleware.js
├── routes/
│   ├── auth.routes.js
│   ├── product.routes.js
│   ├── order.routes.js
│   └── admin.routes.js
├── uploads/
│   ├── products/           # Runtime uploaded product photos & videos (gitignored)
│   └── seed/               # Seeded sample product images
├── utils/
│   ├── dataHelpers.js
│   ├── promoHelper.js
│   ├── bootstrap.js        # Auto-ensures tables, columns & starter categories on startup
│   ├── seed.js             # Local dev schema + sample data seeder
│   ├── smokeTest.js        # End-to-end API & DB verification script
│   └── validators.js
├── .env.example
├── app.js
└── package.json
```

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your MySQL and JWT values:

```bash
cp .env.example .env
```

| Variable | Description | Example |
|---|---|---|
| `PORT` | HTTP port for the Express server | `5000` |
| `DB_HOST` | MySQL hostname | `localhost` |
| `DB_PORT` | MySQL port | `3306` |
| `DB_USER` | MySQL username | `root` |
| `DB_PASSWORD` | MySQL password | *(your DB password)* |
| `DB_NAME` | MySQL database name | `papercraft` |
| `JWT_SECRET` | Secret key for signing JWT tokens (use a strong random string in production) | `change_this...` |
| `JWT_EXPIRES_IN` | Token expiration duration | `7d` |
| `CLIENT_ORIGIN` | Allowed CORS origins (comma-separated) | `http://localhost:5173` |
| `ADMIN_SETUP_KEY` | Secret one-time key required at `/admin/setup` to create the first admin when none exist | `my_strong_setup_key_2026` |
| `ADMIN_DEFAULT_PHONE` | Local dev only (`npm run seed`): sample admin phone | `+251911000000` |
| `ADMIN_DEFAULT_PASSWORD` | Local dev only (`npm run seed`): sample admin password | `Admin@PaperCraft2026` |

### 3. Production Initialization & Admin Setup

On startup, the server automatically runs `utils/bootstrap.js` to ensure all tables exist, adds the `media_type` column if upgrading an older schema, and populates the **6 starter categories** if `categories` is empty (without inserting fake demo products, orders, or hardcoded admin accounts).

To create your first **production Administrator** safely:
1. Set `ADMIN_SETUP_KEY` in your backend `.env` / cPanel environment variables and restart the server.
2. Open `/admin/setup` in your browser (also linked automatically from `/admin/login` whenever 0 admins exist).
3. Enter your `ADMIN_SETUP_KEY`, full name, dedicated admin phone number, and strong password (min 8 chars). Once created, `/admin/setup` locks permanently.

For **local development sample data** (fake products, demo student, promo codes, and sample orders), run:

```bash
npm run seed
```

### 4. Run the Server

```bash
# Development (with nodemon auto-reload)
npm run dev

# Production
npm start
```

Server listens on `http://localhost:5000` (health check at `GET /api/health`).

### 5. Run API & DB Smoke Tests

```bash
node utils/smokeTest.js
```

---

## API Endpoints

### Health & Auth
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/health` | Public | Service health check |
| `POST` | `/api/auth/register` | Public | Student registration (`full_name`, `phone_number`, `password`, optional `dorm_block_room`) |
| `POST` | `/api/auth/login` | Public | Customer login |
| `POST` | `/api/auth/admin/login` | Public | Admin-only login (rejects non-admin accounts) |
| `GET` | `/api/auth/admin/setup-status` | Public | Reports whether initial admin setup is still needed (`needsSetup`) |
| `POST` | `/api/auth/admin/setup` | Setup Key | One-time first admin creation (permanently disabled once an admin exists) |
| `POST` | `/api/auth/logout` | Public | Logout confirmation |
| `GET` | `/api/auth/me` | Auth | Current authenticated user |

### Public Storefront
| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/categories` | Public | List categories with active product counts |
| `GET` | `/api/products` | Public | List active products (`category`, `search`, `featured`, `occasion`, `custom`, `sort`) |
| `GET` | `/api/products/:id` | Public | Get single product details + media (`images` & videos) |

### Customer Cart, Orders & Profile (Auth Required)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/cart` | Get server-persisted cart items and subtotal |
| `POST` | `/api/cart` | Add product (with optional `custom_message`) to cart |
| `PUT` | `/api/cart/:itemId` | Update cart item quantity or custom message |
| `DELETE` | `/api/cart/:itemId` | Remove single item from cart |
| `DELETE` | `/api/cart` | Clear entire cart |
| `GET` | `/api/promo/eligible` | List active first-order promos eligible for the signed-in user |
| `POST` | `/api/promo/validate` | Validate promo code (checks first-order rule, per-user cap, global uses, expiry, min order, max discount cap) |
| `POST` | `/api/orders` | Place Cash-on-Delivery order (transactional stock & promo update) |
| `GET` | `/api/orders/my` | List logged-in customer's orders |
| `GET` | `/api/orders/my/:id` | Get single order details |
| `GET` | `/api/profile` | Get customer profile |
| `PUT` | `/api/profile` | Update name, phone, or saved dorm address |
| `PUT` | `/api/profile/password` | Change account password |

### Admin Endpoints (Auth + Admin Role Required)
| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/admin/dashboard/stats` | Today's orders, pending calls, revenue, customer count, low-stock alerts, recent orders |
| `GET` | `/api/admin/products` | List all non-deleted products |
| `GET` | `/api/admin/products/:id` | Get single product for editing |
| `POST` | `/api/admin/products` | Create product (accepts multipart `images` field with photos & videos) |
| `PUT` | `/api/admin/products/:id` | Update product fields / stock / visibility |
| `DELETE` | `/api/admin/products/:id` | Soft-delete product (`is_deleted = 1`) |
| `POST` | `/api/admin/products/:id/images` | Upload additional photos or videos |
| `DELETE` | `/api/admin/products/:id/images/:imageId` | Delete a product photo or video |
| `PUT` | `/api/admin/products/:id/images/:imageId/primary` | Set primary product photo |
| `GET` | `/api/admin/orders` | List all orders (filter by `status`, `date`, `search`) |
| `GET` | `/api/admin/orders/:id` | Get full order detail |
| `PUT` | `/api/admin/orders/:id/status` | Update status (auto-restores stock & promo usage if cancelled) and `admin_note` |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/admin/promos` | Promo code CRUD (supports `first_order_only`, `max_uses_per_user`, `max_discount_amount`) |
| `GET` | `/api/admin/customers`, `/api/admin/customers/:id` | List students and view order history |
| `PUT` | `/api/admin/customers/:id/status` | Enable/disable customer account |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/admin/categories` | Category CRUD |

---

## Production Deployment Notes (Your Server)

1. Run Node.js via your host's app manager (e.g. cPanel Node.js App) or `pm2` behind HTTPS.
2. Set `CLIENT_ORIGIN` in `.env` to your deployed Vercel frontend URL (e.g. `https://tg-store-v1.vercel.app`) — no trailing slash needed.
3. Ensure `ADMIN_SETUP_KEY` and a strong random `JWT_SECRET` are configured, then complete first-time admin registration at `/admin/setup`.
4. Ensure `uploads/products/` is preserved across deployments (it is gitignored so runtime media uploads remain on the server).
