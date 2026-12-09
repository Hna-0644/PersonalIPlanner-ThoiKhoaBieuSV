const { asyncHandler } = require('../utils/async-handler');

function sanitizeMarketplaceItemForViewer(item, isAuthenticated) {
  if (!item || isAuthenticated) return item;
  return {
    ...item,
    contactInfo: null
  };
}

function createMarketplaceController(marketplaceService) {
  const listItems = asyncHandler(async (req, res) => {
    const isAuthenticated = Boolean(req.user && req.user.id);
    const { data, cacheStatus } = await marketplaceService.listItems(req.query);
    const responseData = data && Array.isArray(data.items)
      ? {
          ...data,
          items: data.items.map(item => sanitizeMarketplaceItemForViewer(item, isAuthenticated))
        }
      : data;
    res.set('X-Cache', cacheStatus);
    res.json({ data: responseData });
  });

  const getItemDetail = asyncHandler(async (req, res) => {
    const isAuthenticated = Boolean(req.user && req.user.id);
    const data = await marketplaceService.getItemById(req.params.id);
    res.json({ data: sanitizeMarketplaceItemForViewer(data, isAuthenticated) });
  });

  const listMyItems = asyncHandler(async (req, res) => {
    const data = await marketplaceService.listMyItems(req.user.id);
    res.json({ data });
  });

  const createItem = asyncHandler(async (req, res) => {
    const data = await marketplaceService.createItem(req.user.id, req.body);
    res.status(201).json({ data });
  });

  const updateItem = asyncHandler(async (req, res) => {
    const data = await marketplaceService.updateItem(req.user.id, req.params.id, req.body);
    res.json({ data });
  });

  const updateItemStatus = asyncHandler(async (req, res) => {
    const data = await marketplaceService.updateItemStatus(
      req.user.id,
      req.params.id,
      req.body.status
    );
    res.json({ data });
  });

  const deleteItem = asyncHandler(async (req, res) => {
    const data = await marketplaceService.deleteItem(req.user.id, req.params.id);
    res.json({ data });
  });

  return {
    listItems,
    getItemDetail,
    listMyItems,
    createItem,
    updateItem,
    updateItemStatus,
    deleteItem
  };
}

module.exports = { createMarketplaceController };
