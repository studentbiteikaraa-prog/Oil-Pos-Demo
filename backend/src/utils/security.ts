/**
 * Security & Cryptography Utilities
 * Centralizes JWT secret retrieval, origin validation, and security safeguards.
 */

const DEV_ONLY_JWT_SECRET = 'LOCAL_DEV_ONLY_UNSAFE_JWT_SECRET_DO_NOT_USE_IN_PROD';
const MIN_PROD_JWT_SECRET_LENGTH = 32;

/**
 * Retrieves the application JWT secret key.
 * Fails fast in production if JWT_SECRET is missing or too short.
 * Only permits a local-development fallback when NODE_ENV is explicitly 'development' (or 'test').
 */
export const getJwtSecret = (): string => {
  const secret = process.env.JWT_SECRET?.trim();
  const env = process.env.NODE_ENV;
  const isProdOrVercel = env === 'production' || Boolean(process.env.VERCEL);

  if (secret && secret.length > 0) {
    if (isProdOrVercel && secret.length < MIN_PROD_JWT_SECRET_LENGTH) {
      throw new Error(
        `FATAL: JWT_SECRET must be at least ${MIN_PROD_JWT_SECRET_LENGTH} characters long in production/Vercel (got ${secret.length}).`
      );
    }
    return secret;
  }

  if (!process.env.VERCEL && (env === 'development' || env === 'test')) {
    if (env === 'development') {
      console.warn('[SECURITY WARNING] Using local-dev-only JWT_SECRET fallback because NODE_ENV=development.');
    }
    return DEV_ONLY_JWT_SECRET;
  }

  throw new Error(
    `FATAL: JWT_SECRET environment variable is required (NODE_ENV=${env || 'unset'}, VERCEL=${process.env.VERCEL ? '1' : '0'}). ` +
      `Set a strong random secret (>= ${MIN_PROD_JWT_SECRET_LENGTH} chars) before starting the server.`
  );
};

/**
 * Returns the list of permitted CORS origins for the multi-vendor demo.
 * Configure FRONTEND_URL or CORS_ALLOWED_ORIGINS in production.
 */
export const getAllowedCorsOrigins = (): (string | RegExp)[] => {
  const origins: (string | RegExp)[] = [
    // Preview & deployment origins
    /\.vercel\.app$/,

    // Local development servers
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5000',
    'http://127.0.0.1:5000',
    'http://localhost:3000',
    'http://127.0.0.1:3000',

    // Local Area Network (Wi-Fi / LAN IP addresses for mobile testing)
    /^http:\/\/(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/,
  ];

  if (process.env.FRONTEND_URL) {
    const urls = process.env.FRONTEND_URL.split(',').map((u) => u.trim()).filter(Boolean);
    urls.forEach((u) => {
      if (!origins.includes(u)) {
        origins.push(u);
      }
    });
  }

  if (process.env.CORS_ALLOWED_ORIGINS) {
    const customOrigins = process.env.CORS_ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
    customOrigins.forEach((o) => {
      if (!origins.includes(o)) {
        origins.push(o);
      }
    });
  }

  return origins;
};
