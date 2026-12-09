const express = require('express');
const { createStatisticsController } = require('../controllers/statistics-controller');

function createStatisticsRouter(statisticsService, authenticate) {
  const router = express.Router();
  const controller = createStatisticsController(statisticsService);

  router.use(authenticate);
  router.get('/summary', controller.getSummary);

  return router;
}

module.exports = { createStatisticsRouter };
