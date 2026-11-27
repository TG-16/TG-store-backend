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
│   ├── seed.js             # Idempotent schema + sample data seeder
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
| `ADMIN_DEFAULT_PHONE` | Phone number for initial seeded admin user | `+251911000000` |
| `ADMIN_DEFAULT_PASSWORD` | Password for initial seeded admin user | `Admin@PaperCraft2026` |

### 3. Initialize & Seed Database

Make sure MySQL is running, then run the seeder:

```bash
npm run seed
```

> **Note for standalone `server/` repository:** `utils/seed.js` reads `../database/schema.sql` relative to the project root (`../../database/schema.sql`). If pushing `server/` to its own repository without the parent `database/` folder, copy `schema.sql` into `server/` and update `schemaPath` in `utils/seed.js` (or import `schema.sql` into MySQL manually before starting).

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
| `POST` | `/api/promo/validate` | Validate promo code against cart subtotal |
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
| `PUT` | `/api/admin/orders/:id/status` | Update status (auto-restores stock if cancelled) and `admin_note` |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/admin/promos` | Promo code CRUD |
| `GET` | `/api/admin/customers`, `/api/admin/customers/:id` | List students and view order history |
| `PUT` | `/api/admin/customers/:id/status` | Enable/disable customer account |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/admin/categories` | Category CRUD |

---

## Production Deployment Notes (Your Server)

1. Run Node.js via a process manager (such as `pm2`) behind **Nginx** with SSL/HTTPS enabled.
2. Set `CLIENT_ORIGIN` in `.env` to your deployed Vercel frontend URL (e.g. `https://tgstore.vercel.app`).
3. Ensure `uploads/products/` is preserved across deployments (it is gitignored so runtime media uploads remain on the server).
4. Change `JWT_SECRET` and the default admin password immediately in production.
