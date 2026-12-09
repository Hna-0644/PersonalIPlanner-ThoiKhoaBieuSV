const express = require('express');
const { validate } = require('../middleware/validate');
const { createRateLimiter } = require('../middleware/rate-limit');
const {
  marketplaceItemCreateSchema,
  marketplaceItemUpdateSchema,
  marketplaceStatusUpdateSchema,
  marketplaceListQuerySchema
} = require('../schemas/marketplace-schemas');
const { createMarketplaceController } = require('../controllers/marketplace-controller');

function createMarketplaceRouter(marketplaceService, authenticate, options = {}) {
  const router = express.Router();
  const controller = createMarketplaceController(marketplaceService);
  const createItemRateLimiter = createRateLimiter({
    windowMs: options.rateLimitWindowMs || 60 * 1000,
    maxRequests: options.rateLimitMax || 5
  });

  const optionalAuthenticate =
    authenticate && typeof authenticate.optional === 'function'
      ? authenticate.optional
      : (req, res, next) => {
          const authHeader = req.get && req.get('authorization');
          if (!authHeader || typeof authenticate !== 'function') {
            req.user = null;
            return next();
          }
          return authenticate(req, res, err => {
            if (err) req.user = null;
            return next();
          });
        };

  // 1. GET /api/marketplace/items - Danh sách tin đang bán (ẩn contactInfo nếu chưa đăng nhập)
  router.get(
    '/items',
    optionalAuthenticate,
    validate(marketplaceListQuerySchema, 'query'),
    controller.listItems
  );

  // 2. GET /api/marketplace/my-items - Danh sách tin đăng của chính user hiện tại (bắt buộc JWT)
  router.get('/my-items', authenticate, controller.listMyItems);

  // 3. GET /api/marketplace/items/:id - Chi tiết 1 tin đăng (ẩn contactInfo nếu chưa đăng nhập)
  router.get('/items/:id', optionalAuthenticate, controller.getItemDetail);

  // 4. POST /api/marketplace/items - Đăng tin mới (bắt buộc JWT + Rate Limit)
  router.post(
    '/items',
    authenticate,
    createItemRateLimiter,
    validate(marketplaceItemCreateSchema),
    controller.createItem
  );

  // 5. PUT /api/marketplace/items/:id - Cập nhật nội dung tin đăng (chỉ chính chủ)
  router.put(
    '/items/:id',
    authenticate,
    validate(marketplaceItemUpdateSchema),
    controller.updateItem
  );

  // 6. PATCH /api/marketplace/items/:id/status - Đổi nhanh trạng thái available / sold (chỉ chính chủ)
  router.patch(
    '/items/:id/status',
    authenticate,
    validate(marketplaceStatusUpdateSchema),
    controller.updateItemStatus
  );

  // 7. DELETE /api/marketplace/items/:id - Xóa tin đăng (chỉ chính chủ)
  router.delete('/items/:id', authenticate, controller.deleteItem);

  return router;
}

module.exports = { createMarketplaceRouter };
