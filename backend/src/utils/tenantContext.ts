import { AsyncLocalStorage } from 'node:async_hooks';
import type { PrismaClient } from '@prisma/client';

export interface TenantStore {
  vendorId: string;
  vendorSlug: string;
  vendorName: string;
  prisma: PrismaClient;
}

export const tenantStorage = new AsyncLocalStorage<TenantStore>();

export function runWithTenant<T>(store: TenantStore, fn: () => T): T {
  return tenantStorage.run(store, fn);
}

export function getCurrentTenant(): TenantStore | undefined {
  return tenantStorage.getStore();
}

export function getCurrentTenantId(): string {
  const store = tenantStorage.getStore();
  return store?.vendorId || '__default__';
}

export function getCurrentTenantPrisma(): PrismaClient | undefined {
  return tenantStorage.getStore()?.prisma;
}
