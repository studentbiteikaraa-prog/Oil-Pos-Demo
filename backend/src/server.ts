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
import { initPlatformRegistry, logVendorActivity } from './services/platformRegistry';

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

// Lightweight vendor activity tracker for Super-Admin Live Activity Feed (non-blocking)
const TRACKED_PREFIXES = [
  '/api/products',
  '/api/partners',
  '/api/purchases',
  '/api/sales',
  '/api/ledgers',
  '/api/logistics',
  '/api/delivery',
  '/api/expenses',
  '/api/hr',
  '/api/settings',
  '/api/owner-brand',
  '/api/auth/users',
  '/api/auth/change-password',
];

const describeActivity = (method: string, reqPath: string): { action: string; summary: string } => {
  const clean = reqPath.split('?')[0].toLowerCase();
  const verb =
    method === 'POST' ? 'CREATE' : method === 'DELETE' ? 'DELETE' : method === 'PUT' || method === 'PATCH' ? 'UPDATE' : method;
  const word =
    method === 'POST' ? 'Added/created' : method === 'DELETE' ? 'Deleted' : 'Updated';

  if (clean.includes('/change-password')) return { action: 'PASSWORD', summary: 'Changed account password' };
  if (clean.includes('/auth/users')) return { action: `${verb}_USER`, summary: `${word} staff user` };
  if (clean.includes('/products')) return { action: `${verb}_PRODUCT`, summary: `${word} product` };
  if (clean.includes('/partners/customers')) return { action: `${verb}_CUSTOMER`, summary: `${word} customer` };
  if (clean.includes('/partners/suppliers')) return { action: `${verb}_SUPPLIER`, summary: `${word} supplier` };
  if (clean.includes('/partners')) return { action: `${verb}_PARTNER`, summary: `${word} party/partner` };
  if (clean.includes('/sales')) return { action: `${verb}_SALE`, summary: `${word} sale/bill` };
  if (clean.includes('/purchases')) return { action: `${verb}_PURCHASE`, summary: `${word} purchase` };
  if (clean.includes('/ledgers')) return { action: `${verb}_LEDGER`, summary: `${word} ledger/payment` };
  if (clean.includes('/expenses')) return { action: `${verb}_EXPENSE`, summary: `${word} expense` };
  if (clean.includes('/settings')) return { action: `${verb}_SETTINGS`, summary: `${word} store settings` };
  if (clean.includes('/logistics') || clean.includes('/delivery')) return { action: `${verb}_DELIVERY`, summary: `${word} delivery/van` };
  if (clean.includes('/hr')) return { action: `${verb}_HR`, summary: `${word} employee/payroll` };
  if (clean.includes('/owner-brand')) return { action: `${verb}_VAULT`, summary: `${word} owner brand vault` };
  return { action: verb, summary: `${method} ${clean}` };
};

app.use((req, res, next) => {
  const method = req.method.toUpperCase();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return next();
  const fullPath = req.originalUrl || req.path || '';
  if (!TRACKED_PREFIXES.some((p) => fullPath.startsWith(p))) return next();

  res.on('finish', () => {
    if (res.statusCode >= 400) return;
    const u = (req as any).user;
    if (!u || u.isSuperAdmin) return;
    const desc = describeActivity(method, fullPath);
    void logVendorActivity({
      vendorId: u.vendorId || null,
      vendorName: u.vendorName || u.vendorSlug || '',
      username: u.username || '',
      userRole: u.role || '',
      action: desc.action,
      method,
      path: fullPath.split('?')[0],
      summary: desc.summary,
      ipAddress: req.ip || '',
    });
  });
  next();
});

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
