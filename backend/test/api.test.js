const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const { createApp } = require('../src/app');

const jwtSecret = 'test-secret-that-is-at-least-thirty-two-characters';
const app = createApp({
  pool: {},
  config: {
    JWT_SECRET: jwtSecret,
    JWT_EXPIRES_IN: '15m',
    CORS_ORIGIN: 'http://localhost:5500'
  }
});

test('health endpoint returns the standard success envelope', async () => {
  const response = await request(app).get('/api/health');
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { data: { status: 'ok' } });
});

test('protected resources reject requests without a bearer token', async () => {
  const response = await request(app).get('/api/tasks');
  assert.equal(response.status, 401);
  assert.equal(response.body.error.code, 'UNAUTHENTICATED');
});

test('protected resources reject tokens from an unexpected issuer', async () => {
  const token = jwt.sign({}, jwtSecret, {
    subject: 'usr_5',
    expiresIn: '1h',
    issuer: 'unexpected-issuer',
    audience: 'personalplanner-client'
  });
  const response = await request(app)
    .get('/api/tasks')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(response.status, 401);
});

test('unknown endpoints use the standard not-found error', async () => {
  const response = await request(app).get('/api/does-not-exist');
  assert.equal(response.status, 404);
  assert.equal(response.body.error.code, 'NOT_FOUND');
});

test('malformed JSON returns the standard validation error', async () => {
  const response = await request(app)
    .post('/api/auth/login')
    .set('content-type', 'application/json')
    .send('{"email":');
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('schedule validation rejects duplicate ids before reaching the database', async () => {
  const token = jwt.sign({}, jwtSecret, {
    subject: 'usr_5',
    expiresIn: '1h',
    issuer: 'personalplanner-api',
    audience: 'personalplanner-client'
  });
  const response = await request(app)
    .post('/api/schedule/auto-generate')
    .set('Authorization', `Bearer ${token}`)
    .send({ taskIds: ['tsk_1', 'tsk_1'] });
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('schedule apply requires timezone and break settings to revalidate the preview', async () => {
  const token = jwt.sign({}, jwtSecret, {
    subject: 'usr_5',
    expiresIn: '1h',
    issuer: 'personalplanner-api',
    audience: 'personalplanner-client'
  });
  const response = await request(app)
    .post('/api/schedule/apply')
    .set('Authorization', `Bearer ${token}`)
    .send({ plan: [] });
  assert.equal(response.status, 400);
  assert.equal(response.body.error.code, 'VALIDATION_ERROR');
});

test('/api/auth/login rate limiting returns 429 RATE_LIMIT_EXCEEDED when exceeding the limit', async () => {
  const freshApp = createApp({
    pool: {},
    config: {
      JWT_SECRET: jwtSecret,
      JWT_EXPIRES_IN: '15m',
      CORS_ORIGIN: 'http://localhost:5500'
    }
  });

  // 10 requests within the 1-minute window should reach validation (400 for empty payload)
  for (let i = 0; i < 10; i++) {
    const res = await request(freshApp)
      .post('/api/auth/login')
      .send({});
    assert.equal(res.status, 400);
  }

  // 11th request exceeds maxRequests (10) -> 429 RATE_LIMIT_EXCEEDED
  const blockedRes = await request(freshApp)
    .post('/api/auth/login')
    .send({});
  assert.equal(blockedRes.status, 429);
  assert.equal(blockedRes.body.error.code, 'RATE_LIMIT_EXCEEDED');
});

test('classService create / update / remove invalidates Redis schedule cache', async () => {
  const { createClassService } = require('../src/services/class-service');

  const incrKeys = [];
  const delKeys = [];
  let versionCounter = 0;

  const redisClient = {
    isReady: true,
    async incr(key) {
      incrKeys.push(key);
      versionCounter += 1;
      return versionCounter;
    },
    async del(key) {
      delKeys.push(key);
    }
  };

  const mockConnection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql) {
      if (sql.includes('SELECT id FROM users')) {
        return [[{ id: 7 }]];
      }
      if (sql.includes('SELECT id, title, start_time, end_time')) {
        return [[]];
      }
      if (sql.includes('INSERT INTO classes')) {
        return [{ insertId: 101 }];
      }
      if (sql.includes('FROM classes WHERE id = ? AND user_id = ? FOR UPDATE')) {
        return [[{
          id: 101,
          title: 'Math',
          code: 'M101',
          room: 'A1',
          lecturer: 'Prof X',
          day_of_week: 1,
          start_time: '08:00:00',
          end_time: '10:00:00',
          semester_start: null,
          semester_end: null,
          color: '#3b82f6',
          notes: null
        }]];
      }
      if (sql.includes('UPDATE classes')) {
        return [{ affectedRows: 1 }];
      }
      return [[]];
    }
  };

  const mockPool = {
    async getConnection() {
      return mockConnection;
    },
    async execute(sql) {
      if (sql.includes('DELETE FROM classes')) {
        return [{ affectedRows: 1 }];
      }
      return [[]];
    }
  };

  const classService = createClassService({ pool: mockPool, redisClient });

  await classService.create(7, {
    title: 'Math',
    dayOfWeek: 1,
    startTime: '08:00',
    endTime: '10:00'
  });
  assert.equal(incrKeys.length, 1);
  assert.equal(incrKeys[0], 'schedule:events:version:7');
  assert.equal(delKeys[0], 'schedule:events:7:0');

  await classService.update(7, 101, { title: 'Advanced Math' });
  assert.equal(incrKeys.length, 2);
  assert.equal(incrKeys[1], 'schedule:events:version:7');
  assert.equal(delKeys[1], 'schedule:events:7:1');

  await classService.remove(7, 101);
  assert.equal(incrKeys.length, 3);
  assert.equal(incrKeys[2], 'schedule:events:version:7');
  assert.equal(delKeys[2], 'schedule:events:7:2');
});

test('CORS blocks localhost wildcard in production and Helmet emits CSP allowing required CDNs', async () => {
  const prodApp = createApp({
    pool: {},
    config: {
      NODE_ENV: 'production',
      JWT_SECRET: jwtSecret,
      JWT_EXPIRES_IN: '15m',
      CORS_ORIGIN: 'https://planner.example.com'
    }
  });

  const blockedLocal = await request(prodApp)
    .get('/api/health')
    .set('Origin', 'http://localhost:3000');
  assert.equal(blockedLocal.headers['access-control-allow-origin'], undefined);

  const allowedProd = await request(prodApp)
    .get('/api/health')
    .set('Origin', 'https://planner.example.com');
  assert.equal(allowedProd.headers['access-control-allow-origin'], 'https://planner.example.com');

  const csp = allowedProd.headers['content-security-policy'] || '';
  assert.ok(csp.includes('https://cdn.jsdelivr.net'), 'CSP must allow jsDelivr CDN');
  assert.ok(csp.includes('https://cdnjs.cloudflare.com'), 'CSP must allow cdnjs for PDF.js');
});

test('Marketplace hides contactInfo for unauthenticated callers and reveals it for authenticated users', async () => {
  const sampleRow = {
    id: 12,
    user_id: 5,
    subject_id: null,
    subject_tag: 'IT3020',
    title: 'Giáo trình Cấu trúc dữ liệu',
    description: 'Còn mới 95%',
    category: 'textbook',
    price: 30000,
    contact_info: 'Zalo: 0909123456',
    image_url: null,
    status: 'available',
    seller_name: 'Student Five',
    seller_university: 'NTTU',
    created_at: new Date('2026-11-19T05:00:00.000Z'),
    updated_at: new Date('2026-11-19T05:00:00.000Z')
  };

  const mockPool = {
    async execute(sql) {
      if (sql.includes('COUNT(*)')) return [[{ total: 1 }]];
      if (sql.includes('FROM marketplace_items')) return [[sampleRow]];
      return [[]];
    }
  };

  const marketApp = createApp({
    pool: mockPool,
    config: {
      JWT_SECRET: jwtSecret,
      JWT_EXPIRES_IN: '15m',
      CORS_ORIGIN: 'http://localhost:5500'
    }
  });

  const anonList = await request(marketApp).get('/api/marketplace/items');
  assert.equal(anonList.status, 200);
  assert.equal(anonList.body.data.items[0].contactInfo, null);

  const anonDetail = await request(marketApp).get('/api/marketplace/items/mkt_12');
  assert.equal(anonDetail.status, 200);
  assert.equal(anonDetail.body.data.contactInfo, null);

  const token = jwt.sign({}, jwtSecret, {
    subject: 'usr_5',
    expiresIn: '1h',
    issuer: 'personalplanner-api',
    audience: 'personalplanner-client'
  });

  const authDetail = await request(marketApp)
    .get('/api/marketplace/items/mkt_12')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(authDetail.status, 200);
  assert.equal(authDetail.body.data.contactInfo, 'Zalo: 0909123456');
});

test('GET /api/statistics/summary aggregates real tasks and scheduled events for the authenticated user', async () => {
  const nowIso = new Date().toISOString().replace('T', ' ').replace('Z', '');
  const mockPool = {
    async execute(sql) {
      if (sql.includes('FROM study_preferences')) {
        return [[{ preferred_hours: {}, break_minutes: 15, timezone: 'Asia/Ho_Chi_Minh' }]];
      }
      if (sql.includes('FROM tasks')) {
        return [[
          { id: 1, status: 'done', priority: 'high', progress: 100, estimated_hours: 2, deadline: null, created_at: nowIso, updated_at: nowIso },
          { id: 2, status: 'todo', priority: 'medium', progress: 0, estimated_hours: 1.5, deadline: null, created_at: nowIso, updated_at: nowIso }
        ]];
      }
      if (sql.includes('FROM scheduled_events')) {
        const start = new Date();
        const end = new Date(start.getTime() + 90 * 60000);
        return [[{
          id: 10,
          task_id: 2,
          start_at: start.toISOString().replace('T', ' ').replace('Z', ''),
          end_at: end.toISOString().replace('T', ' ').replace('Z', '')
        }]];
      }
      if (sql.includes('FROM classes')) {
        return [[]];
      }
      return [[]];
    }
  };

  const statsApp = createApp({
    pool: mockPool,
    config: {
      JWT_SECRET: jwtSecret,
      JWT_EXPIRES_IN: '15m',
      CORS_ORIGIN: 'http://localhost:5500'
    }
  });

  const unauthRes = await request(statsApp).get('/api/statistics/summary');
  assert.equal(unauthRes.status, 401);

  const token = jwt.sign({}, jwtSecret, {
    subject: 'usr_5',
    expiresIn: '1h',
    issuer: 'personalplanner-api',
    audience: 'personalplanner-client'
  });

  const authRes = await request(statsApp)
    .get('/api/statistics/summary')
    .set('Authorization', `Bearer ${token}`);

  assert.equal(authRes.status, 200);
  assert.equal(authRes.body.data.byStatus.total, 2);
  assert.equal(authRes.body.data.byStatus.done, 1);
  assert.equal(authRes.body.data.byStatus.todo, 1);
  assert.equal(authRes.body.data.weekly.labels.length, 7);
  assert.equal(authRes.body.data.weekly.completedTasks.reduce((a, b) => a + b, 0), 1);
  assert.ok(authRes.body.data.weekly.studyHours.reduce((a, b) => a + b, 0) > 0);
});

test('DELETE /api/schedule/events/:id enforces authentication, ID validation, and anti-IDOR ownership', async () => {
  const eventsDb = [
    { id: 82, user_id: 5, task_id: 18, title: 'Auto study' }
  ];
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, params) {
      if (sql.includes('SELECT id FROM users')) {
        return [[{ id: params[0] }]];
      }
      if (sql.startsWith('DELETE FROM scheduled_events')) {
        const [eventId, userId] = params;
        const idx = eventsDb.findIndex(e => String(e.id) === String(eventId) && String(e.user_id) === String(userId));
        if (idx === -1) return [{ affectedRows: 0 }];
        eventsDb.splice(idx, 1);
        return [{ affectedRows: 1 }];
      }
      if (sql.includes('FROM scheduled_events') && sql.includes('WHERE id = ? AND user_id = ?')) {
        const [eventId, userId] = params;
        const found = eventsDb.find(e => String(e.id) === String(eventId) && String(e.user_id) === String(userId));
        return [found ? [found] : []];
      }
      return [[]];
    }
  };

  const scheduleApp = createApp({
    pool: { getConnection: async () => connection },
    config: {
      JWT_SECRET: jwtSecret,
      JWT_EXPIRES_IN: '7d',
      CORS_ORIGIN: 'http://localhost:5500'
    }
  });

  // Unauthenticated -> 401
  assert.equal((await request(scheduleApp).delete('/api/schedule/events/sch_82')).status, 401);

  const otherUserToken = jwt.sign({}, jwtSecret, {
    subject: 'usr_99',
    expiresIn: '1h',
    issuer: 'personalplanner-api',
    audience: 'personalplanner-client'
  });
  // Invalid ID prefix -> 400
  const invalidIdRes = await request(scheduleApp)
    .delete('/api/schedule/events/tsk_82')
    .set('Authorization', `Bearer ${otherUserToken}`);
  assert.equal(invalidIdRes.status, 400);

  // Another user cannot delete usr_5's scheduled event -> 404
  const idorRes = await request(scheduleApp)
    .delete('/api/schedule/events/sch_82')
    .set('Authorization', `Bearer ${otherUserToken}`);
  assert.equal(idorRes.status, 404);
  assert.equal(eventsDb.length, 1);

  // Owner deletes scheduled event -> 200
  const ownerToken = jwt.sign({}, jwtSecret, {
    subject: 'usr_5',
    expiresIn: '1h',
    issuer: 'personalplanner-api',
    audience: 'personalplanner-client'
  });
  const okRes = await request(scheduleApp)
    .delete('/api/schedule/events/sch_82')
    .set('Authorization', `Bearer ${ownerToken}`);
  assert.equal(okRes.status, 200);
  assert.deepEqual(okRes.body.data, { id: 'sch_82', taskId: 'tsk_18', deleted: true });
  assert.equal(eventsDb.length, 0);
});
