const express = require('express');
const router = express.Router();
const productController = require('../controllers/product.controller');

router.get('/products', productController.listProducts);
router.get('/products/:id', productController.getProductById);
router.get('/categories', productController.listCategories);

module.exports = router;
