const path = require('path');
const fs = require('fs');
// TradeJourn Server Engine - Updated 2026-10-30T21:49:00
require('dotenv').config({ path: path.join(__dirname, '.env') });
require('dotenv').config(); // Fallback if root .env exists
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const { BoundedMemoryStore } = require('./middleware/rateLimiters');
const { connectDB, disconnectDB } = require('./config/db');
const { attachRequestId, notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { logEvent } = require('./utils/logger');
const { seedDemoData } = require('./utils/seedData');
const { createSeoRouter } = require('./routes/seoRoutes');

// Route imports
const authRoutes = require('./routes/authRoutes');
const tradeRoutes = require('./routes/tradeRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const playbookRoutes = require('./routes/playbookRoutes');
const aiRoutes = require('./routes/aiRoutes');
const mt5Routes = require('./routes/mt5Routes');
const competitionRoutes = require('./routes/competitionRoutes');
const uploadRoutes = require('./routes/uploadRoutes');
const feedbackRoutes = require('./routes/feedbackRoutes');
const adminRoutes = require('./routes/adminRoutes');

const app = express();

// SEC-13: Enable reverse proxy trust for Render cloud deployment
app.set('trust proxy', 1);

const isProduction = process.env.NODE_ENV === 'production';

// SEC-14: Hardened security headers with strict CSP and HSTS
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com', 'https:'],
        scriptSrc: isProduction
          ? ["'self'", "'unsafe-inline'", 'https://www.googletagmanager.com']
          : ["'self'", "'unsafe-inline'", "'unsafe-eval'", 'https://www.googletagmanager.com'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https:'],
        fontSrc: ["'self'", 'https:', 'data:'],
        connectSrc: ["'self'", 'https:', 'http:', 'ws:', 'wss:']
      }
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    hsts: isProduction
      ? { maxAge: 31536000, includeSubDomains: true, preload: true }
      : false
  })
);
app.use(compression());

const clientDistPath = path.join(__dirname, '../client/dist');

// SEC-05: Strict CORS whitelist - eliminate reflected origin credentials bypass
const allowedOrigins = [
  process.env.SITE_URL,
  process.env.PUBLIC_SITE_URL,
  process.env.CLIENT_URL,
  process.env.RENDER_EXTERNAL_URL,
  'https://tradejourn.in',
  'https://www.tradejourn.in',
  'https://tradejourn.onrender.com',
  ...(isProduction ? [] : [
    'http://localhost:5173',
    'http://localhost:5174',
    'http://localhost:3000',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5174'
  ])
].filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (mobile apps, curl, server-to-server)
      if (!origin) return callback(null, true);

      // Check explicit allowed origins list
      if (allowedOrigins.some(allowed => origin === allowed || allowed.includes(origin))) {
        return callback(null, true);
      }

      // Allow any onrender.com deployment subdomain
      if (origin.endsWith('.onrender.com')) {
        return callback(null, true);
      }

      // Allow local development servers
      if (!isProduction && (origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1'))) {
        return callback(null, true);
      }

      if (isProduction) {
        return callback(new Error('Blocked by CORS policy: Origin not allowed'));
      }

      callback(null, true);
    },
    credentials: true
  })
);

// Assign unique X-Request-Id to every request early for end-to-end tracing
app.use(attachRequestId);

// General rate limiting across public API endpoints (bounded store prevents OOM under spoofed-IP DoS)
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 300, // Limit each IP to 300 requests per 15 mins
  standardHeaders: true,
  legacyHeaders: false,
  store: new BoundedMemoryStore(10000),
  skip: (req) => req.originalUrl?.includes('/api/mt5'),
  handler: (req, res) => {
    logEvent('warn', 'API_RATE_LIMIT_EXCEEDED', {
      path: req.originalUrl,
      method: req.method,
      requestId: req.requestId
    });
    return res.status(429).json({
      success: false,
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many requests from this IP, please try again after 15 minutes.',
      requestId: req.requestId
    });
  }
});
app.use('/api', apiLimiter);

// Strict 5 req/min authentication rate limiting (login, signup, recovery, OTP) is enforced in server/routes/authRoutes.js via server/middleware/rateLimiters.js

// Body parsers: Restrict global payload size to standard 100kb to prevent Denial of Service (DoS) memory exhaustion.
// Skip global 100kb parser on /api/upload/image so uploadRoutes can enforce its dedicated 12mb parser.
const globalJsonParser = express.json({
  limit: '100kb',
  verify: (req, res, buf) => {
    req.rawBody = buf.toString('utf-8');
  }
});
app.use((req, res, next) => {
  if (req.path === '/api/upload/image') return next();
  return globalJsonParser(req, res, next);
});
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// SEC-NoSQL: Sanitize user input across body, query & params to prevent NoSQL injection ($ and . stripping)
const mongoSanitize = require('express-mongo-sanitize');
app.use(mongoSanitize({
  replaceWith: '_',
  onSanitize: ({ req, key }) => {
    logEvent('warn', 'NOSQL_INJECTION_SANITIZED', {
      key,
      path: req.originalUrl,
      requestId: req.requestId
    });
  }
}));

// Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString(),
    service: 'TradeJourn MERN API',
    version: '2.0.0',
    requestId: req.requestId
  });
});

// Mount Routes
app.use('/api/auth', authRoutes);
app.use('/api/trades', tradeRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/playbook', playbookRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/mt5', mt5Routes);
app.use('/api/competition', competitionRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/admin', adminRoutes);

// Ensure unknown /api/* routes always return structured JSON 404 before SEO & static handlers
app.use('/api', notFoundHandler);

// Technical SEO routes (/robots.txt, /sitemap.xml, prerendered public routes & HTTP 404 page)
const { router: seoRouter } = createSeoRouter({
  clientDistPath: isProduction ? clientDistPath : null
});
app.use('/', seoRouter);

// Serve production static assets (JS, CSS, images, manifest) after robots.txt/sitemap.xml/HTML routes
if (fs.existsSync(clientDistPath) && isProduction) {
  app.use(express.static(clientDistPath, {
    maxAge: '1d',
    index: false
  }));
} else {
  app.get('/', (req, res) => {
    res.redirect('http://localhost:5173');
  });
}

// Centralized error handler
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
let httpServer = null;
let redirectServer = null;
let isShuttingDown = false;

const startServer = async () => {
  try {
    await connectDB();
    await seedDemoData();

    httpServer = app.listen(PORT, '0.0.0.0', () => {
      console.log(`===============================================`);
      console.log(`🚀 TradeJourn MERN Server running on port ${PORT}`);
      console.log(`📡 Health Check: http://localhost:${PORT}/api/health`);
      console.log(`🌍 Mode: ${process.env.NODE_ENV || 'development'}`);
      console.log(`===============================================`);
    });

    // Harden HTTP socket/request timeouts against Slowloris & socket-exhaustion DoS
    httpServer.headersTimeout = 15000;
    httpServer.requestTimeout = 30000;
    httpServer.keepAliveTimeout = 10000;
    httpServer.maxRequestsPerSocket = 100;

    httpServer.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        logEvent('error', 'SERVER_PORT_IN_USE', { port: PORT });
      } else {
        logEvent('error', 'HTTP_SERVER_ERROR', { error: err });
      }
    });

    // Helper redirect for local development: forward any accidental traffic on 5174 to Vite port 5173
    if (!isProduction) {
      const http = require('http');
      redirectServer = http.createServer((req, res) => {
        res.writeHead(302, { Location: `http://localhost:5173${req.url || '/'}` });
        res.end();
      });
      redirectServer.on('error', () => { });
      redirectServer.listen(5174, '127.0.0.1');
    }
  } catch (err) {
    logEvent('error', 'SERVER_STARTUP_FAILED', { error: err });
    process.exit(1);
  }
};

// Graceful shutdown handlers to close sockets and flush database state safely
const handleGracefulShutdown = async (signal, exitCode = 0) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logEvent('info', 'SERVER_SHUTDOWN_INITIATED', { signal, exitCode });

  const forceExitTimer = setTimeout(() => {
    logEvent('error', 'SERVER_SHUTDOWN_TIMEOUT_FORCED', { signal });
    process.exit(1);
  }, 10000);
  if (forceExitTimer.unref) forceExitTimer.unref();

  try {
    await Promise.all([
      new Promise((resolve) => {
        if (httpServer && httpServer.listening) {
          httpServer.close(() => resolve());
        } else {
          resolve();
        }
      }),
      new Promise((resolve) => {
        if (redirectServer && redirectServer.listening) {
          redirectServer.close(() => resolve());
        } else {
          resolve();
        }
      })
    ]);
    await disconnectDB();
  } catch (err) {
    logEvent('error', 'SERVER_SHUTDOWN_ERROR', { signal, error: err });
    exitCode = 1;
  } finally {
    clearTimeout(forceExitTimer);
    process.exit(exitCode);
  }
};

process.on('SIGINT', () => handleGracefulShutdown('SIGINT', 0));
process.on('SIGTERM', () => handleGracefulShutdown('SIGTERM', 0));
process.on('unhandledRejection', (reason) => {
  logEvent('error', 'UNHANDLED_PROMISE_REJECTION', { error: reason });
});
process.on('uncaughtException', (err) => {
  logEvent('error', 'UNCAUGHT_EXCEPTION_FATAL', { error: err });
  handleGracefulShutdown('uncaughtException', 1);
});

if (require.main === module) {
  startServer();
}

module.exports = {
  app,
  startServer,
  handleGracefulShutdown
};
