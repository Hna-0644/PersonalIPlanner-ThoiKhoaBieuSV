const { DateTime } = require('luxon');
const { fromDatabaseUtc, toSqlUtcString, DEFAULT_TIMEZONE } = require('../utils/timezone');
const { findStudyPreferencesByUser, listClassSlotsByUser } = require('../repositories/timetable-repository');
const {
  findTasksForStatisticsByUser,
  findScheduledEventsInWindowForStats
} = require('../repositories/statistics-repository');

const WEEKDAY_LABELS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ Nhật'];

function parseClockMinutes(timeVal) {
  const str = String(timeVal || '00:00').slice(0, 5);
  const [h, m] = str.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function formatDateOnlyUtc(val) {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  if (val instanceof Date) return DateTime.fromJSDate(val, { zone: 'utc' }).toISODate();
  return String(val).slice(0, 10);
}

function createStatisticsService({ pool } = {}) {
  async function getSummary(userId) {
    let timezone = DEFAULT_TIMEZONE;
    try {
      const prefRow = await findStudyPreferencesByUser(pool, userId);
      if (prefRow && prefRow.timezone && String(prefRow.timezone).trim()) {
        timezone = String(prefRow.timezone).trim();
      }
    } catch {
      // Fallback sang DEFAULT_TIMEZONE
    }

    const nowLocal = DateTime.now().setZone(timezone);
    const weekStart = nowLocal.startOf('week'); // Thứ 2 (ISO week start)
    const weekEndExclusive = weekStart.plus({ days: 7 });

    const [taskRows, eventRows, classRows] = await Promise.all([
      findTasksForStatisticsByUser(pool, userId),
      findScheduledEventsInWindowForStats(
        pool,
        userId,
        toSqlUtcString(weekEndExclusive),
        toSqlUtcString(weekStart)
      ),
      listClassSlotsByUser(pool, userId)
    ]);

    const dates = [];
    const dateIndexMap = new Map();
    for (let i = 0; i < 7; i += 1) {
      const isoDate = weekStart.plus({ days: i }).toISODate();
      dates.push(isoDate);
      dateIndexMap.set(isoDate, i);
    }

    const completedTasks = [0, 0, 0, 0, 0, 0, 0];
    const studyMinutes = [0, 0, 0, 0, 0, 0, 0];

    const byStatus = {
      todo: 0,
      inprogress: 0,
      done: 0,
      total: taskRows.length,
      completionRate: 0
    };
    const byPriority = {
      urgent: 0,
      high: 0,
      medium: 0,
      low: 0
    };

    for (const row of taskRows) {
      const status = row.status || 'todo';
      if (Object.hasOwn(byStatus, status)) {
        byStatus[status] += 1;
      }
      const priority = row.priority || 'medium';
      if (Object.hasOwn(byPriority, priority)) {
        byPriority[priority] += 1;
      }

      if (status === 'done') {
        const refTs = row.updated_at || row.deadline || row.created_at;
        const parsedRef = fromDatabaseUtc(refTs);
        if (parsedRef && parsedRef.isValid) {
          const localDate = parsedRef.setZone(timezone).toISODate();
          const dayIdx = dateIndexMap.get(localDate);
          if (dayIdx !== undefined) {
            completedTasks[dayIdx] += 1;
          }
        }
      }
    }

    byStatus.completionRate = byStatus.total > 0
      ? Math.round((byStatus.done / byStatus.total) * 100)
      : 0;

    for (const ev of eventRows) {
      const startDt = fromDatabaseUtc(ev.start_at)?.setZone(timezone);
      const endDt = fromDatabaseUtc(ev.end_at)?.setZone(timezone);
      if (!startDt?.isValid || !endDt?.isValid || endDt <= startDt) continue;

      for (let i = 0; i < 7; i += 1) {
        const dayStart = weekStart.plus({ days: i });
        const dayEnd = dayStart.plus({ days: 1 });
        const overlapStart = startDt > dayStart ? startDt : dayStart;
        const overlapEnd = endDt < dayEnd ? endDt : dayEnd;
        if (overlapEnd > overlapStart) {
          studyMinutes[i] += overlapEnd.diff(overlapStart, 'minutes').minutes;
        }
      }
    }

    for (const cls of classRows || []) {
      const clsDay = Number(cls.day_of_week);
      const durationMin = Math.max(0, parseClockMinutes(cls.end_time) - parseClockMinutes(cls.start_time));
      if (durationMin === 0) continue;
      const semStart = formatDateOnlyUtc(cls.semester_start);
      const semEnd = formatDateOnlyUtc(cls.semester_end);

      for (let i = 0; i < 7; i += 1) {
        const dayDt = weekStart.plus({ days: i });
        const isoDate = dates[i];
        const weekdayZeroSun = dayDt.weekday % 7;
        if (weekdayZeroSun !== clsDay) continue;
        if (semStart && isoDate < semStart) continue;
        if (semEnd && isoDate > semEnd) continue;
        studyMinutes[i] += durationMin;
      }
    }

    const studyHours = studyMinutes.map(mins => Math.round((mins / 60) * 100) / 100);

    return {
      timezone,
      weekStart: dates[0],
      weekEnd: dates[6],
      byStatus,
      byPriority,
      weekly: {
        labels: WEEKDAY_LABELS,
        dates,
        completedTasks,
        studyHours
      }
    };
  }

  return { getSummary };
}

module.exports = { createStatisticsService };
