import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import compression from "compression";
import rateLimit from "express-rate-limit";
import { connectDB, createIndexes } from "./config/database";
import { cacheMiddleware } from "./middleware/cache.middleware";
import { paginationMiddleware } from "./middleware/pagination.middleware";
import { provideCsrfToken } from "./middleware/csrf.middleware";
import { initRedis, closeRedis } from "./utils/redis";
import http from "http";
import path from "path";
import { Server as SocketServer } from "socket.io";
import "express-async-errors";
import { setupSocketAuth, setupSocketHandlers } from "./socket";

dotenv.config();

// Validate required environment variables
const requiredEnvVars = ['MONGO_URI', 'JWT_SECRET', 'NODE_ENV', 'CORS_ORIGIN', 'FRONTEND_URL', 'PORT', 'LOG_LEVEL'];
for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    console.error(`❌ ${envVar} environment variable is required`);
    process.exit(1);
  }
}

if (isNaN(Number(process.env.PORT))) {
  console.error('❌ PORT must be a valid number');
  process.exit(1);
}

import { logger } from "./utils/logger";
import { countRequest } from "./utils/processMetrics";
import { logPushStatus } from "./utils/pushSender";
import routes from "./routes/index";
import assignmentRoutes from "./routes/assignment.routes";
import errorMiddleware from "./middleware/error.middleware";

const app = express();
const server = http.createServer(app);

// Trust proxy for secure cookies and proxies
app.set("trust proxy", 1);

// Optimized rate limiting. Site crews share one IP on site Wi-Fi and replay
// queued offline check-ins in bursts, so the ceiling is generous; the auth
// routes keep their own stricter limiters.
const limiter = rateLimit({
  windowMs: 10 * 1000, // 10 seconds
  max: 300, // 300 requests per 10 seconds
  // `message` is what the web and field app show; `error` is kept for older clients.
  message: {
    success: false,
    message: 'Too many requests from this network. Please try again in 10 seconds.',
    error: 'Too many requests from this IP, please try again in 10 seconds.'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    // Skip rate limiting for health checks, static files, and in development
    return req.path === '/api/health' ||
      req.path.startsWith('/uploads/') ||
      process.env.NODE_ENV === 'development';
  },
});

app.use(limiter);
app.use(countRequest);

// Enhanced compression middleware
app.use(compression({
  level: 6,
  threshold: 1024,
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    return compression.filter(req, res);
  }
}));

// CORS configuration
const allowedOrigins: string[] = [];

if (process.env.FRONTEND_URL) {
  allowedOrigins.push(...process.env.FRONTEND_URL.split(',').filter(Boolean));
}
if (process.env.CORS_ORIGIN) {
  allowedOrigins.push(...process.env.CORS_ORIGIN.split(',').filter(Boolean));
}

const corsOptions = {
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, Postman, etc.)
    if (!origin) return callback(null, true);

    // In development, allow all origins
    if (process.env.NODE_ENV === 'development') {
      return callback(null, true);
    }

    // In production, check allowed origins
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    return callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH", "HEAD"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "Accept", "Origin", "Cache-Control", "Pragma", "X-Fingerprint", "x-fingerprint", "X-CSRF-Token", "x-csrf-token", "Idempotency-Key"],
  exposedHeaders: ["Set-Cookie", "Authorization"],
  optionsSuccessStatus: 200,
  preflightContinue: false
};

// Apply CORS middleware
app.use(cors(corsOptions));

// Handle preflight requests
app.options("*", cors(corsOptions));

// Additional CORS headers for all responses
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Credentials', 'true');
  if (process.env.NODE_ENV === 'development') {
    res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
  }
  next();
});

// Security middleware
app.use(
  helmet({
    contentSecurityPolicy: process.env.NODE_ENV === "production" ? undefined : false,
    crossOriginResourcePolicy: { policy: "cross-origin" }
  })
);

// Optimized body parsing middleware
app.use(express.json({
  limit: "10mb",
  type: ['application/json', 'text/plain']
}));
app.use(express.urlencoded({
  extended: true,
  limit: "10mb",
  parameterLimit: 1000
}));
app.use(cookieParser());

// Strips Mongo operator keys ($ne, $regex, ...) and prototype-pollution keys from
// parsed input, so a field sent as an object cannot become a query operator.
// Dotted keys are left alone. Multipart fields are parsed later by multer and are
// not covered here.
const UNSAFE_INPUT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const stripUnsafeKeys = (root: unknown) => {
  const pending: unknown[] = [root];
  while (pending.length > 0) {
    const node = pending.pop();
    if (!node || typeof node !== 'object') continue;
    for (const key of Object.keys(node)) {
      if (key.startsWith('$') || UNSAFE_INPUT_KEYS.has(key)) {
        delete (node as Record<string, unknown>)[key];
      } else {
        pending.push((node as Record<string, unknown>)[key]);
      }
    }
  }
};
app.use((req, res, next) => {
  stripUnsafeKeys(req.body);
  stripUnsafeKeys(req.query);
  stripUnsafeKeys(req.params);
  next();
});

// CSRF token middleware (must be after auth but before routes)
app.use(provideCsrfToken);

// Request logging middleware
app.use((req, res, next) => {
  if (req.path.startsWith('/api/') && !req.path.includes('/health')) {
    logger.debug(`${req.method} ${req.path}`);
  }
  next();
});

// Uploaded files are user content and may carry script. Images stay displayable
// cross-origin (avatars on the web app); everything else downloads, and nothing
// served here can run script or be sniffed into another type.
const INLINE_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.bmp', '.ico']);
const staticFileOptions = {
  setHeaders: (res: express.Response, filePath: string) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    if (!INLINE_IMAGE_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
      res.setHeader('Content-Disposition', 'attachment');
    }
  }
};

// Only avatars are public: verified images under server-generated names. Every other upload
// (documents, attachments, photos, reports) is served by an authenticated download endpoint.
app.use('/uploads/avatars', (req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET');
  res.header('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
}, express.static(path.join(__dirname, '../public/uploads/avatars'), staticFileOptions));

// Health check endpoint: readiness gate for Docker and the platform, so it
// fails while the database is unreachable and reveals nothing about the host.
app.get('/api/health', (req, res) => {
  const healthy = mongoose.connection.readyState === 1;
  res.status(healthy ? 200 : 503).json({
    success: healthy,
    message: healthy ? 'Server is healthy' : 'Database unavailable',
    timestamp: new Date().toISOString()
  });
});

// Quick fix routes
// app.use("/api/fast", require('./routes/fast.routes'));

// Validation Jobs Routes
import validationJobsRoutes from "./routes/validationJobs.routes";
app.use("/api/validation-jobs", validationJobsRoutes);

// API Routes
app.use("/api", routes);
app.use("/api", assignmentRoutes);

// Budget Module Routes (Modules 1-10) - Complete!
import budgetApprovalWorkflowRoutes from "./routes/budgetApprovalWorkflow.routes";
import budgetRevisionRoutes from "./routes/budgetRevision.routes";
import budgetTransferRoutes from "./routes/budgetTransfer.routes";
import budgetForecastRoutes from "./routes/budgetForecast.routes";
import budgetVarianceRoutes from "./routes/budgetVariance.routes";
import budgetCommentRoutes from "./routes/budgetComment.routes";
import budgetTemplateRoutes from "./routes/budgetTemplate.routes";
import budgetReportRoutes from "./routes/budgetReport.routes";
import budgetDashboardRoutes from "./routes/budgetDashboard.routes";

app.use("/api/budget-approvals", budgetApprovalWorkflowRoutes);
app.use("/api/budget-revisions", budgetRevisionRoutes);
app.use("/api/budget-transfers", budgetTransferRoutes);
app.use("/api/budget-forecasts", budgetForecastRoutes);
app.use("/api/budget-variances", budgetVarianceRoutes);
app.use("/api/budget-comments", budgetCommentRoutes);
app.use("/api/budget-templates", budgetTemplateRoutes);
app.use("/api/budget-reports", budgetReportRoutes);
app.use("/api/budget-dashboard", budgetDashboardRoutes);

// BOQ and Billing Routes
import boqRoutes from "./routes/boq.routes";
import billingRoutes from "./routes/billing.routes";
app.use("/api/boq", boqRoutes);
app.use("/api/billing", billingRoutes);

// Catch-all for undefined routes
app.all('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: `Route ${req.originalUrl} not found`,
    error: 'Not Found'
  });
});

// Error handling middleware
app.use(errorMiddleware);

// Optimized Socket.IO setup
const io = new SocketServer(server, {
  cors: {
    origin: process.env.NODE_ENV === 'development' ? true : allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true,
  },
  transports: ["websocket", "polling"],
  allowEIO3: false,
  path: "/socket.io/",
  pingTimeout: 30000,
  pingInterval: 15000,
  upgradeTimeout: 10000,
  maxHttpBufferSize: 1e6, // Reduced from 10MB to 1MB
  connectTimeout: 20000,
  perMessageDeflate: {
    threshold: 1024,
  }
});

// Setup socket authentication and handlers
setupSocketAuth(io);
setupSocketHandlers(io);

// Export for use in other files
export { io };
export default app;

// Initialize real-time systems
async function initializeRealTimeSystems() {
  try {
    // Initialize real-time admin emitter
    const { realTimeAdminEmitter } = await import('./utils/realTimeAdminEmitter');
    realTimeAdminEmitter.initialize(io);

    // Initialize real-time data emitter
    const { RealTimeEmitter } = await import('./utils/realTimeEmitter');
    RealTimeEmitter.initialize(io);
    RealTimeEmitter.startIntervals();

    // Initialize cron jobs
    const { initializeCronJobs } = await import('./utils/cronJobs');
    initializeCronJobs();

    // Initialize recurring job schedulers
    const { initializeSchedulers } = await import('./utils/recurringJobsScheduler');
    initializeSchedulers();

    // Initialize notification cleanup
    const { initializeNotificationCleanup } = await import('./utils/notificationCleanup');
    initializeNotificationCleanup();

    // Initialize task reminders
    const { initializeTaskReminders } = await import('./utils/taskReminders');
    initializeTaskReminders();

    // Initialize recurring tasks
    const { initializeRecurringTasks } = await import('./controllers/taskRecurringController');
    initializeRecurringTasks();

    // Initialize audit log cleanup
    const { initializeAuditLogCleanup } = await import('./utils/auditLogCleanup');
    initializeAuditLogCleanup();

    // Initialize budget cron jobs
    try {
      const budgetCronModule = await import('./utils/budgetCronJobs');
      if ((budgetCronModule as any).startBudgetCronJobs) {
        (budgetCronModule as any).startBudgetCronJobs();
      }
    } catch (err) {
      logger.warn('⚠️ Budget cron jobs not available');
    }

    // Initialize validation jobs for data consistency
    try {
      const { startValidationJobs } = await import('./jobs/validationJobs');
      startValidationJobs();
      logger.info('✅ Data consistency validation jobs started');
    } catch (err) {
      logger.warn('⚠️ Validation jobs could not be started:', err.message);
    }

    // Initialize session cleanup
    try {
      const { startSessionCleanup } = await import('./jobs/sessionCleanup');
      startSessionCleanup();
      logger.info('✅ Session cleanup cron job started (hourly)');
    } catch (err) {
      logger.warn('⚠️ Session cleanup could not be started:', err.message);
    }

    // Initialize file cleanup
    try {
      const { startFileCleanup } = await import('./jobs/fileCleanup');
      startFileCleanup();
      logger.info('✅ File cleanup cron job started (daily at 2 AM)');
    } catch (err) {
      logger.warn('⚠️ File cleanup could not be started:', err.message);
    }

    // Initialize attendance photo cleanup
    try {
      const { startAttendancePhotoCleanup } = await import('./modules/hr/attendance/photoStore');
      startAttendancePhotoCleanup();
      logger.info('✅ Attendance photo cleanup cron job started (daily at 00:20, 7-day retention)');
    } catch (err) {
      logger.warn('⚠️ Attendance photo cleanup could not be started:', err.message);
    }

    // Initialize activity log cleanup
    try {
      const { startActivityLogCleanup } = await import('./jobs/activityLogCleanup');
      startActivityLogCleanup();
      logger.info('✅ Activity log cleanup cron job started (daily at 3 AM, 90-day retention)');
    } catch (err) {
      logger.warn('⚠️ Activity log cleanup could not be started:', err.message);
    }

    // Initialize milestone status sweep
    try {
      const { startMilestoneStatusJob } = await import('./jobs/milestoneStatus');
      startMilestoneStatusJob();
      logger.info('✅ Milestone status cron job started (hourly)');
    } catch (err) {
      logger.warn('⚠️ Milestone status job could not be started:', err.message);
    }

    // Database backups: active backup schedules, else nightly 01:30 APP_TIMEZONE
    try {
      const { startBackupScheduler } = await import('./services/backupService');
      startBackupScheduler();
    } catch (err) {
      logger.error('Backup scheduler could not be started', { message: err.message });
    }

    // Compliance expiry alerts, daily; a job lock keeps it to one instance
    try {
      const { startComplianceJobs } = await import('./modules/compliance/complianceJobs');
      startComplianceJobs();
    } catch (err) {
      logger.error('Compliance jobs could not be started', { message: err.message });
    }

    // Plant: machine status from deployments, service-due and document-expiry alerts, daily
    try {
      const { startPlantJobs } = await import('./modules/plant/plantJobs');
      startPlantJobs();
    } catch (err) {
      logger.error('Plant jobs could not be started', { message: err.message });
    }

    // Quality and safety: tests due, overdue NCR and safety actions, permits past validity, daily
    try {
      const { startQualitySafetyJobs } = await import('./modules/quality/qualityJobs');
      startQualitySafetyJobs();
    } catch (err) {
      logger.error('Quality and safety jobs could not be started', { message: err.message });
    }

    logger.info('✅ Real-time systems initialized');
    logger.info('✅ Budget cron jobs started');
    logger.info('✅ Audit log cleanup initialized');
  } catch (error) {
    logger.warn('⚠️ Some real-time systems could not be initialized:', error.message);
  }
}

// MongoDB connection and server startup
const PORT = Number(process.env.PORT) || 5000;
const MONGODB_URI = process.env.MONGO_URI;

// Optimize MongoDB connection
mongoose.set('strictQuery', false);
mongoose.set('bufferCommands', false);
mongoose.set('debug', false); // Disable query logging

connectDB()
  .then(async () => {
    // Initialize Redis
    initRedis();
    logger.info('✅ Redis initialization started');
    
    // Create database indexes for performance
    await createIndexes();

    // Create dashboard-specific indexes
    const { createDashboardIndexes } = await import('./utils/dashboardIndexes');
    await createDashboardIndexes();

    // Create analytics indexes
    const { createAnalyticsIndexes } = await import('./utils/createAnalyticsIndexes');
    await createAnalyticsIndexes();

    // Warm up connection pool
    await mongoose.connection.db.admin().ping();
    console.log('✅ Database connection warmed up');

    // Startup seeding is opt-in: it writes roles, permissions, chart of accounts
    // and currencies, so it must not repopulate a deliberately cleared database.
    if (process.env.SEED_ON_STARTUP === 'true') {
      // Initialize onboarding system
      try {
        const { initializeOnboardingSystem } = await import('./utils/initializeOnboarding');
        await initializeOnboardingSystem();
        logger.info('✅ Onboarding system initialized');
      } catch (error) {
        logger.warn('⚠️ Onboarding system could not be initialized:', error.message);
      }

      // Seed default chart of accounts
      try {
        const { seedDefaultAccounts } = await import('./utils/seedDefaultAccounts');
        await seedDefaultAccounts();
        logger.info('✅ Default chart of accounts seeded');
      } catch (error) {
        logger.warn('⚠️ Default accounts could not be seeded:', error.message);
      }

      // Seed default currencies
      try {
        const { seedDefaultCurrencies } = await import('./utils/seedDefaultCurrencies');
        await seedDefaultCurrencies();
        logger.info('✅ Default currencies seeded');
      } catch (error) {
        logger.warn('⚠️ Default currencies could not be seeded:', error.message);
      }
    } else {
      logger.info('Startup seeding skipped (set SEED_ON_STARTUP=true to enable)');
    }

    // Start server
    server.listen(PORT, () => {
      logger.info(`🚀 Server running on port ${PORT}`);
      logger.info(`📊 Environment: ${process.env.NODE_ENV}`);
      logger.info(`🔗 CORS Origins: ${allowedOrigins.join(', ')}`);
      logPushStatus();
    });

    // Initialize real-time systems after server starts
    await initializeRealTimeSystems();

  })
  .catch((error) => {
    logger.error('❌ Failed to connect to MongoDB:', error);
    process.exit(1);
  });

// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, shutting down gracefully');
  await closeRedis();
  server.close(() => {
    mongoose.connection.close().then(() => {
      logger.info('MongoDB connection closed');
      process.exit(0);
    });
  });
});

process.on('SIGINT', async () => {
  logger.info('SIGINT received, shutting down gracefully');
  await closeRedis();
  server.close(() => {
    mongoose.connection.close().then(() => {
      logger.info('MongoDB connection closed');
      process.exit(0);
    });
  });
});

// Enhanced error handling
process.on("unhandledRejection", (err) => {
  logger.error("Unhandled Promise Rejection:", err);
  if (process.env.NODE_ENV !== "production") {
    process.exit(1);
  }
});

process.on("uncaughtException", (err) => {
  logger.error("Uncaught Exception:", err);
  process.exit(1);
});
