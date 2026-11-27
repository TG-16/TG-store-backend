const express = require('express');
const router = express.Router();
const requireAuth = require('../middlewares/auth.middleware');
const adminOnly = require('../middlewares/adminOnly.middleware');
const { uploadProductImages } = require('../middlewares/upload.middleware');

const dashboardCtrl = require('../controllers/admin/dashboard.controller');
const productsCtrl = require('../controllers/admin/products.controller');
const ordersCtrl = require('../controllers/admin/orders.controller');
const promosCtrl = require('../controllers/admin/promos.controller');
const customersCtrl = require('../controllers/admin/customers.controller');
const categoriesCtrl = require('../controllers/admin/categories.controller');

router.use(requireAuth, adminOnly);

// Dashboard
router.get('/dashboard/stats', dashboardCtrl.getDashboardStats);

// Products
router.get('/products', productsCtrl.listAdminProducts);
router.get('/products/:id', productsCtrl.getAdminProduct);
router.post('/products', uploadProductImages.array('images', 8), productsCtrl.createProduct);
router.put('/products/:id', productsCtrl.updateProduct);
router.delete('/products/:id', productsCtrl.deleteProduct);
router.post('/products/:id/images', uploadProductImages.array('images', 8), productsCtrl.uploadImages);
router.delete('/products/:id/images/:imageId', productsCtrl.deleteProductImage);
router.put('/products/:id/images/:imageId/primary', productsCtrl.setPrimaryImage);

// Orders
router.get('/orders', ordersCtrl.listAdminOrders);
router.get('/orders/:id', ordersCtrl.getAdminOrder);
router.put('/orders/:id/status', ordersCtrl.updateOrderStatus);

// Promo Codes
router.get('/promos', promosCtrl.listPromos);
router.post('/promos', promosCtrl.createPromo);
router.put('/promos/:id', promosCtrl.updatePromo);
router.delete('/promos/:id', promosCtrl.deletePromo);

// Customers
router.get('/customers', customersCtrl.listCustomers);
router.get('/customers/:id', customersCtrl.getCustomerDetail);
router.put('/customers/:id/status', customersCtrl.toggleCustomerStatus);

// Categories
router.get('/categories', categoriesCtrl.listAdminCategories);
router.post('/categories', categoriesCtrl.createCategory);
router.put('/categories/:id', categoriesCtrl.updateCategory);
router.delete('/categories/:id', categoriesCtrl.deleteCategory);

module.exports = router;
