import type { PrismaClient } from '@prisma/client';
import { getCurrentTenantPrisma } from './tenantContext';
import { initPlatformRegistry } from '../services/platformRegistry';

/**
 * Multi-Vendor Tenant-Aware Prisma Proxy
 *
 * Every database call (`prisma.product.findMany`, `prisma.sale.create`, `prisma.$transaction`, etc.)
 * is dynamically routed to the CURRENT authenticated vendor's isolated database
 * (separate SQLite file in local/demo mode, separate PostgreSQL schema or DB URL in Neon cloud mode).
 *
 * If code ever tries to access `prisma` outside a verified tenant context, an explicit error is
 * thrown so accidental cross-tenant leakage or hitting a legacy single-tenant DB is impossible.
 */
function getActiveClient(): any {
  const client = getCurrentTenantPrisma();
  if (!client) {
    throw new Error(
      'TENANT_CONTEXT_MISSING: Attempted to query a vendor database without an active verified vendor context.'
    );
  }
  return client;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getActiveClient();
    const value = client[prop];
    if (typeof value === 'function') {
      return value.bind(client);
    }
    return value;
  },
});

export async function assertDatabaseConnection(): Promise<void> {
  await initPlatformRegistry();
  console.log('[Platform Registry] Initialized (separate DB per vendor isolation active).');
}

export default prisma;
