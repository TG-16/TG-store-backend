async function attachImagesToProducts(db, products) {
  if (!products.length) return [];

  const productIds = products.map((p) => p.id);
  const [images] = await db.query(
    `SELECT id, product_id, image_url, media_type, is_primary
     FROM product_images
     WHERE product_id IN (?)
     ORDER BY (media_type = 'image') DESC, is_primary DESC, id ASC`,
    [productIds]
  );

  const imagesByProduct = new Map();
  for (const img of images) {
    if (!imagesByProduct.has(img.product_id)) {
      imagesByProduct.set(img.product_id, []);
    }
    imagesByProduct.get(img.product_id).push({
      id: img.id,
      image_url: img.image_url,
      media_type: img.media_type || 'image',
      is_primary: Boolean(img.is_primary)
    });
  }

  return products.map((product) => {
    const productMedia = imagesByProduct.get(product.id) || [];
    const primary =
      productMedia.find((m) => m.media_type === 'image' && m.is_primary) ||
      productMedia.find((m) => m.media_type === 'image') ||
      productMedia[0] ||
      null;
    return {
      ...product,
      is_custom_orderable: Boolean(product.is_custom_orderable),
      is_featured: Boolean(product.is_featured),
      is_occasion: Boolean(product.is_occasion),
      is_active: Boolean(product.is_active),
      primary_image: primary ? primary.image_url : null,
      primary_media_type: primary ? primary.media_type : 'image',
      has_video: productMedia.some((m) => m.media_type === 'video'),
      images: productMedia
    };
  });
}

async function attachItemsToOrders(db, orders) {
  if (!orders.length) return [];

  const orderIds = orders.map((o) => o.id);
  const [items] = await db.query(
    `SELECT id, order_id, product_id, product_name, product_price, product_image, quantity, custom_message, item_total
     FROM order_items
     WHERE order_id IN (?)
     ORDER BY id ASC`,
    [orderIds]
  );

  const itemsByOrder = new Map();
  for (const item of items) {
    if (!itemsByOrder.has(item.order_id)) {
      itemsByOrder.set(item.order_id, []);
    }
    itemsByOrder.get(item.order_id).push(item);
  }

  return orders.map((order) => ({
    ...order,
    items: itemsByOrder.get(order.id) || []
  }));
}

const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'preparing',
  'out_for_delivery',
  'delivered',
  'cancelled'
];

module.exports = {
  attachImagesToProducts,
  attachItemsToOrders,
  ORDER_STATUSES
};
