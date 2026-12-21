import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

import authRoutes from './routes/authRoutes';
import platformRoutes from './routes/platformRoutes';
import productRoutes from './routes/productRoutes';
import partnerRoutes from './routes/partnerRoutes';
import purchaseRoutes from './routes/purchaseRoutes';
import saleRoutes from './routes/saleRoutes';
import ledgerRoutes from './routes/ledgerRoutes';
import deliveryRoutes from './routes/deliveryRoutes';
import reportRoutes from './routes/reportRoutes';
import settingRoutes from './routes/settingRoutes';
import ownerBrandRoutes from './routes/ownerBrandRoutes';
import expenseRoutes from './routes/expenseRoutes';
import employeeRoutes from './routes/employeeRoutes';
import { initPlatformRegistry } from './services/platformRegistry';

import { getAllowedCorsOrigins, getJwtSecret } from './utils/security';
import { apiLimiter } from './middlewares/rateLimiter';
import { sanitizeRequest } from './middlewares/sanitizer';

dotenv.config();

const app = express();
const port = process.env.PORT || 5000;

// Enable trust proxy for reverse proxy / Vercel deployment
app.set('trust proxy', 1);

// Hardening: Disable information-disclosing Express header
app.disable('x-powered-by');

// Security & Utility Middlewares: Helmet
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    frameguard: { action: 'sameorigin' },
    xContentTypeOptions: true,
  })
);

// Restricted CORS configuration
const allowedOrigins = getAllowedCorsOrigins();
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);

      const isAllowed = allowedOrigins.some((allowed) => {
        if (typeof allowed === 'string') return allowed === origin;
        if (allowed instanceof RegExp) return allowed.test(origin);
        return false;
      });

      const isDomainMatch =
        origin.endsWith('.vercel.app') ||
        origin.includes('localhost') ||
        origin.includes('127.0.0.1');

      if (isAllowed || isDomainMatch || process.env.NODE_ENV !== 'production') {
        return callback(null, true);
      }

      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-owner-token'],
    credentials: true,
  })
);

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
app.use(sanitizeRequest);

// Static file serving for uploaded images
const uploadsPath = path.join(__dirname, '..', 'uploads');
app.use(
  '/uploads',
  express.static(uploadsPath, {
    dotfiles: 'ignore',
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  })
);

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Global API Rate Limiter
app.use('/api', apiLimiter);

// Health check endpoint
app.get(['/health', '/api/health'], (_req, res) => {
  res.json({
    status: 'online',
    mode: 'multi-vendor-demo',
    system: 'Nexura Oil POS Multi-Vendor Demo API',
    isolation: 'separate-database-per-vendor',
    timestamp: new Date().toISOString(),
  });
});

// Multi-Vendor Platform & Auth Routes
app.use('/api/auth', authRoutes);
app.use('/api/platform', platformRoutes); // Nexura Super-Admin only (403 for all vendor users)

// Tenant-Scoped ERP Routes (every route enforces authenticate -> AsyncLocalStorage isolated DB)
app.use('/api/products', productRoutes);
app.use('/api/partners', partnerRoutes);
app.use('/api/purchases', purchaseRoutes);
app.use('/api/sales', saleRoutes);
app.use('/api/ledgers', ledgerRoutes);
app.use('/api/logistics', deliveryRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/settings', settingRoutes);
app.use('/api/owner-brand', ownerBrandRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/hr', employeeRoutes);

// Sync endpoint disabled in multi-vendor demo to guarantee zero connection to any external/live database
app.use('/api/sync', (_req, res) => {
  res.status(403).json({
    success: false,
    message: 'Cloud sync is disabled in multi-vendor demo mode.',
  });
});

// Public website routes disabled/neutralized in multi-vendor demo
app.use('/api/public', (_req, res) => {
  res.json({
    success: true,
    message: 'Multi-vendor Oil POS Demo mode. Please sign in at /login.',
    data: [],
  });
});

// Serve compiled React frontend if dist exists
const frontendDistPath = path.join(__dirname, '..', '..', 'frontend', 'dist');
if (fs.existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.json({
      status: 'online',
      mode: 'multi-vendor-demo',
      system: 'Nexura Oil POS Multi-Vendor Demo API',
      timestamp: new Date().toISOString(),
    });
  });
}

// Global Error Handler
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled Server Error:', err);
  const isProd = process.env.NODE_ENV === 'production';
  const status = typeof err.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;

  let message = err.message || 'Internal Server Error';
  if (isProd && status === 500) {
    message = 'An unexpected internal server error occurred. Please contact the administrator.';
  }

  res.status(status).json({
    success: false,
    message,
  });
});

export default app;

if (process.env.NODE_ENV !== 'test' && !process.env.VERCEL && require.main === module) {
  // Fail fast at startup if JWT_SECRET is missing or too short outside development/test
  getJwtSecret();
  initPlatformRegistry()
    .then(() => {
      app.listen(Number(port), '0.0.0.0', () => {
        console.log(`=======================================================`);
        console.log(` NEXURA OIL POS MULTI-VENDOR DEMO API on port ${port}`);
        console.log(` Isolation: SEPARATE DATABASE PER VENDOR`);
        console.log(` Local:     http://localhost:${port}`);
        console.log(` Network:   http://0.0.0.0:${port}`);
        console.log(`=======================================================`);
      });
    })
    .catch((err) => {
      console.error('Failed to initialize platform registry:', err);
      process.exit(1);
    });
}
