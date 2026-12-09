const { asyncHandler } = require('../utils/async-handler');

function createStatisticsController(statisticsService) {
  const getSummary = asyncHandler(async (req, res) => {
    const data = await statisticsService.getSummary(req.user.id);
    res.json({ data });
  });

  return { getSummary };
}

module.exports = { createStatisticsController };
