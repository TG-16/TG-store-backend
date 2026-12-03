const express = require('express');
const router = express.Router();
const requireAuth = require('../middlewares/auth.middleware');
const cartController = require('../controllers/cart.controller');
const orderController = require('../controllers/order.controller');
const profileController = require('../controllers/profile.controller');

router.use(requireAuth);

// Cart routes (server-side persisted)
router.get('/cart', cartController.getCart);
router.post('/cart', cartController.addToCart);
router.put('/cart/:itemId', cartController.updateCartItem);
router.delete('/cart/:itemId', cartController.removeCartItem);
router.delete('/cart', cartController.clearCart);

// Order & promo routes
router.get('/promo/eligible', orderController.getAvailablePromos);
router.post('/promo/validate', orderController.validatePromo);
router.post('/orders', orderController.createOrder);
router.get('/orders/my', orderController.getMyOrders);
router.get('/orders/my/:id', orderController.getMyOrderById);

// Profile routes
router.get('/profile', profileController.getProfile);
router.put('/profile', profileController.updateProfile);
router.put('/profile/password', profileController.changePassword);

module.exports = router;
