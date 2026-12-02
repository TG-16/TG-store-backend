const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');

const authRoutes = require('./routes/auth.routes');
const productRoutes = require('./routes/product.routes');
const orderRoutes = require('./routes/order.routes');
const adminRoutes = require('./routes/admin.routes');
const errorHandler = require('./middlewares/error.middleware');
const { ensureBootstrapped } = require('./utils/bootstrap');

const app = express();

const allowedOrigins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, cb) => {
      const normalizedOrigin = origin ? origin.replace(/\/+$/, '') : '';
      if (!origin || allowedOrigins.includes(normalizedOrigin) || allowedOrigins.includes('*')) {
        return cb(null, true);
      }
      const err = new Error('Not allowed by CORS');
      err.status = 403;
      return cb(err);
    },
    credentials: true
  })
);

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// Static product uploads (local storage for Phase 1)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'tgstore-api' });
});

app.use('/api', async (_req, _res, next) => {
  try {
    await ensureBootstrapped();
    next();
  } catch (err) {
    next(err);
  }
});

app.use('/api/auth', authRoutes);
app.use('/api', productRoutes);
app.use('/api', orderRoutes);
app.use('/api/admin', adminRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use(errorHandler);

const PORT = process.env.PORT || 5000;
if (process.env.SKIP_SERVER_LISTEN !== '1') {
  ensureBootstrapped()
    .then(() => console.log('Database tables and starter categories verified.'))
    .catch((err) => console.error('Initial database bootstrap warning:', err.message));

  app.listen(PORT, () => {
    console.log(`TGstore API server listening on port ${PORT}`);
  });
}

module.exports = app;
