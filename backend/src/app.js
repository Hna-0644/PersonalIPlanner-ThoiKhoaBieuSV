const os = require('node:os');
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { createAuthenticate } = require('./middleware/authenticate');
const { errorHandler } = require('./middleware/error-handler');
const { AppError } = require('./utils/app-error');
const { createAuthService } = require('./services/auth-service');
const { createProfileService } = require('./services/profile-service');
const { createClassService } = require('./services/class-service');
const { createTaskService } = require('./services/task-service');
const { createScheduleService } = require('./services/schedule-service');
const { createWorkScheduleService } = require('./services/work-schedule-service');
const { createNotificationService } = require('./services/notification-service');
const { createAiVisionService } = require('./services/ai-vision-service');
const { createMarketplaceService } = require('./services/marketplace-service');
const { createDocumentService } = require('./services/document-service');
const { createCommunityService } = require('./services/community-service');
const { createStatisticsService } = require('./services/statistics-service');
const { createAuthRouter } = require('./routes/auth-routes');
const { createProfileRouter } = require('./routes/profile-routes');
const { createClassRouter } = require('./routes/class-routes');
const { createTaskRouter } = require('./routes/task-routes');
const { createWorkScheduleRouter } = require('./routes/work-schedule-routes');
const { createScheduleRouter } = require('./routes/schedule-routes');
const { createNotificationRouter } = require('./routes/notification-routes');
const { createAiRouter } = require('./routes/ai-routes');
const { createMarketplaceRouter } = require('./routes/marketplace-routes');
const { createDocumentRouter } = require('./routes/document-routes');
const { createCommunityRouter } = require('./routes/community-routes');
const { createStatisticsRouter } = require('./routes/statistics-routes');

function createApp({ pool, config, redisClient }) {
  if (!pool) throw new Error('A database pool is required.');
  if (!config || !config.JWT_SECRET) throw new Error('JWT configuration is required.');

  const app = express();
  const authenticate = createAuthenticate(config.JWT_SECRET);
  const authService = createAuthService({
    pool,
    jwtSecret: config.JWT_SECRET,
    jwtExpiresIn: config.JWT_EXPIRES_IN
  });
  const profileService = createProfileService({ pool, redisClient });
  const classService = createClassService({ pool, redisClient });
  const taskService = createTaskService({ pool, redisClient });
  const workScheduleService = createWorkScheduleService({ pool, redisClient });
  const scheduleService = createScheduleService({ pool, redisClient });
  const notificationService = createNotificationService({ pool, redisClient });
  const aiVisionService = createAiVisionService({ pool, config });
  const marketplaceService = createMarketplaceService({ pool, redisClient });
  const defaultStorageDirectory = process.env.VERCEL
    ? path.join(os.tmpdir(), 'personalplanner-uploads/documents')
    : path.join(__dirname, '../uploads/documents');
  const documentService = createDocumentService({
    pool,
    redisClient,
    storageDirectory: defaultStorageDirectory
  });
  const communityService = createCommunityService({ pool, redisClient });
  const statisticsService = createStatisticsService({ pool });

  const isProduction = (config.NODE_ENV || process.env.NODE_ENV) === 'production';
  const allowedOrigins = String(config.CORS_ORIGIN || '')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);

  const connectSrcDirectives = [
    "'self'",
    'https://cdn.jsdelivr.net',
    'https://cdnjs.cloudflare.com',
    ...(isProduction ? [] : ['http://localhost:*', 'http://127.0.0.1:*'])
  ];

  app.disable('x-powered-by');
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://cdn.jsdelivr.net',
          'https://cdnjs.cloudflare.com'
        ],
        scriptSrcAttr: ["'unsafe-inline'"],
        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          'https://cdn.jsdelivr.net',
          'https://cdnjs.cloudflare.com',
          'https://fonts.googleapis.com'
        ],
        fontSrc: [
          "'self'",
          'https://cdn.jsdelivr.net',
          'https://fonts.gstatic.com',
          'data:'
        ],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: connectSrcDirectives,
        workerSrc: [
          "'self'",
          'blob:',
          'https://cdnjs.cloudflare.com',
          'https://cdn.jsdelivr.net'
        ],
        frameSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"]
      }
    }
  }));
  app.use(cors({
    origin(origin, callback) {
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        (!isProduction && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin))
      ) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: false,
    exposedHeaders: ['Accept-Ranges', 'Content-Range', 'Content-Length']
  }));
  app.use(express.json({ limit: '10mb' }));

  // Phục vụ giao diện Frontend tĩnh
  const frontendPath = path.join(__dirname, '../../frontend');
  app.use(express.static(frontendPath));

  app.get('/api/health', (req, res) => res.json({ data: { status: 'ok' } }));
  app.use('/api/auth', createAuthRouter(authService));
  app.use('/api/user/profile', createProfileRouter(profileService, authenticate));
  app.use('/api/classes', createClassRouter(classService, authenticate));
  app.use('/api/tasks', createTaskRouter(taskService, authenticate));
  app.use('/api/work-schedules', createWorkScheduleRouter(workScheduleService, authenticate));
  app.use('/api/schedule', createScheduleRouter(scheduleService, authenticate));
  app.use('/api/notifications', createNotificationRouter(notificationService, authenticate));
  app.use('/api/statistics', createStatisticsRouter(statisticsService, authenticate));
  app.use('/api/ai', createAiRouter(aiVisionService, profileService, authenticate));
  app.use('/api/marketplace', createMarketplaceRouter(marketplaceService, authenticate));
  app.use('/api/documents', createDocumentRouter(documentService, authenticate));
  app.use('/api', createCommunityRouter(communityService, authenticate));

  // 404 cho API routes
  app.use('/api/*', (req, res, next) => next(new AppError(404, 'NOT_FOUND', 'Không tìm thấy API này.')));

  app.use(errorHandler);

  return app;
}

function createVercelApp() {
  const { createDatabase } = require('./config/database');
  const { createInMemoryPool } = require('./config/in-memory-pool');
  const isProduction = process.env.NODE_ENV === 'production';

  const rawJwtSecret = process.env.JWT_SECRET;
  if (isProduction && (!rawJwtSecret || rawJwtSecret.length < 32)) {
    throw new Error('JWT_SECRET must be set and contain at least 32 characters in production.');
  }

  const config = {
    NODE_ENV: process.env.NODE_ENV || 'development',
    PORT: Number(process.env.PORT) || 5000,
    CORS_ORIGIN: process.env.CORS_ORIGIN || '',
    JWT_SECRET:
      rawJwtSecret && rawJwtSecret.length >= 32
        ? rawJwtSecret
        : 'personalplanner-dev-only-jwt-secret-key-2026',
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
    DB_HOST: process.env.DB_HOST || '',
    DB_PORT: Number(process.env.DB_PORT) || 3306,
    DB_NAME: process.env.DB_NAME || 'personal_planner',
    DB_USER: process.env.DB_USER || 'root',
    DB_PASSWORD: process.env.DB_PASSWORD || '',
    DB_CONNECTION_LIMIT: Number(process.env.DB_CONNECTION_LIMIT) || 5,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || ''
  };

  if (isProduction && !String(config.DB_HOST).trim()) {
    throw new Error('DB_HOST is required in production; in-memory database fallback is disabled.');
  }

  const hasRemoteMysql = Boolean(
    config.DB_HOST &&
    !['127.0.0.1', 'localhost'].includes(String(config.DB_HOST).trim().toLowerCase())
  );

  const pool = isProduction
    ? createDatabase(config)
    : (hasRemoteMysql ? createDatabase(config) : createInMemoryPool());

  let redisClient = null;
  if (String(process.env.REDIS_URL || '').trim()) {
    const { createRedisClient, connectRedis } = require('./config/redis');
    redisClient = createRedisClient(process.env);
    connectRedis(redisClient).catch(() => {});
  }

  const app = createApp({ pool, config, redisClient });
  app.createApp = createApp;
  return app;
}

const defaultApp = createVercelApp();
defaultApp.createApp = createApp;
module.exports = defaultApp;
