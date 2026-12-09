async function findTasksForStatisticsByUser(pool, userId) {
  const [rows] = await pool.execute(
    `SELECT id, status, priority, progress, estimated_hours, deadline, created_at, updated_at
     FROM tasks
     WHERE user_id = ?`,
    [userId]
  );
  return rows;
}

async function findScheduledEventsInWindowForStats(pool, userId, windowEndUtcSql, windowStartUtcSql) {
  const [rows] = await pool.execute(
    `SELECT id, task_id, start_at, end_at
     FROM scheduled_events
     WHERE user_id = ? AND start_at < ? AND end_at > ?`,
    [userId, windowEndUtcSql, windowStartUtcSql]
  );
  return rows;
}

function createStatisticsRepository({ pool }) {
  return {
    findTasksForStatisticsByUser: userId => findTasksForStatisticsByUser(pool, userId),
    findScheduledEventsInWindowForStats: (userId, endSql, startSql) =>
      findScheduledEventsInWindowForStats(pool, userId, endSql, startSql)
  };
}

module.exports = {
  createStatisticsRepository,
  findTasksForStatisticsByUser,
  findScheduledEventsInWindowForStats
};
