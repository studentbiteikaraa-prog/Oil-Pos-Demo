import { Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { AuthenticatedRequest, clearUserAuthCache } from '../middlewares/auth';
import {
  listVendors,
  getVendorById,
  createVendorRecord,
  updateVendorRecord,
  getTenantPrismaClient,
  saveVendorCredentialsHint,
  getVendorCredentialsHint,
  clearVendorUserIndex,
  indexVendorUserIdentifier,
} from '../services/platformRegistry';
import { seedVendorDatabase, resetVendorDemoDatabase } from '../services/demoSeedService';
import { clearProductsCache } from './productController';
import { clearPartnersCache } from './partnerController';
import { clearDashboardCache, clearAiPredictionsCache } from './reportController';
import { clearSettingsCache } from './settingController';

const createVendorSchema = z.object({
  slug: z.string().min(2).max(32),
  name: z.string().min(2).max(120),
  urduName: z.string().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  email: z.string().optional(),
  invoicePrefix: z.string().optional(),
  purchasePrefix: z.string().optional(),
  adminUsername: z.string().min(3).max(50).optional(),
  adminPassword: z.string().min(6).max(100),
  cashierUsername: z.string().min(3).max(50).optional(),
  cashierPassword: z.string().min(6).max(100),
  dbUrlEnvKey: z.string().optional(),
});

const updateVendorSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  urduName: z.string().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  email: z.string().optional(),
  invoicePrefix: z.string().optional(),
  purchasePrefix: z.string().optional(),
  isActive: z.boolean().optional(),
});

function clearAllCachesForVendor(vendorId: string) {
  clearUserAuthCache(undefined, vendorId);
  clearProductsCache(vendorId);
  clearPartnersCache(vendorId);
  clearDashboardCache(vendorId);
  clearAiPredictionsCache(vendorId);
  clearSettingsCache(vendorId);
}

export const getVendors = async (_req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const vendors = await listVendors();
    const enriched = await Promise.all(
      vendors.map(async (v) => {
        try {
          const client = await getTenantPrismaClient(v);
          const [products, customers, sales, expenses, settings, hint, adminRow, cashierRow] = await Promise.all([
            client.product.count(),
            client.customer.count(),
            client.sale.count(),
            client.expense.count(),
            client.systemSetting.findFirst({ select: { companyName: true, phone: true, address: true } }),
            getVendorCredentialsHint(v.id),
            client.user.findFirst({ where: { role: 'ADMIN' }, select: { username: true }, orderBy: { createdAt: 'asc' } }),
            client.user.findFirst({ where: { role: 'CASHIER' }, select: { username: true }, orderBy: { createdAt: 'asc' } }),
          ]);
          return {
            ...v,
            stats: { products, customers, sales, expenses },
            branding: settings || { companyName: v.name, phone: v.phone, address: v.address },
            credentials: {
              adminUsername: adminRow?.username || hint.adminUsername || `${v.slug}_admin`,
              adminPassword: hint.adminPassword || '',
              cashierUsername: cashierRow?.username || hint.cashierUsername || `${v.slug}_cashier`,
              cashierPassword: hint.cashierPassword || '',
            },
          };
        } catch (err: any) {
          return {
            ...v,
            stats: { products: 0, customers: 0, sales: 0, expenses: 0 },
            dbError: err?.message || 'Unable to read vendor DB stats',
          };
        }
      })
    );

    res.json({ success: true, vendors: enriched });
  } catch (error: any) {
    console.error('getVendors error:', error);
    res.status(500).json({ success: false, message: error?.message || 'Failed to list vendors' });
  }
};

export const createVendor = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const parsed = createVendorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid vendor payload. Admin and Cashier passwords (min 6 chars each) are required.',
        errors: parsed.error.flatten(),
      });
      return;
    }

    const d = parsed.data;
    const vendor = await createVendorRecord({
      slug: d.slug,
      name: d.name,
      urduName: d.urduName,
      phone: d.phone,
      address: d.address,
      email: d.email,
      invoicePrefix: d.invoicePrefix,
      purchasePrefix: d.purchasePrefix,
      dbUrlEnvKey: d.dbUrlEnvKey,
    });

    const seeded = await seedVendorDatabase(vendor, {
      adminUsername: d.adminUsername,
      adminPassword: d.adminPassword,
      adminFullName: `${d.name} Admin`,
      adminPhone: d.phone,
      cashierUsername: d.cashierUsername,
      cashierPassword: d.cashierPassword,
    });

    await saveVendorCredentialsHint(vendor.id, {
      adminUsername: seeded.adminUsername,
      adminPassword: d.adminPassword,
      cashierUsername: seeded.cashierUsername,
      cashierPassword: d.cashierPassword,
    });

    res.status(201).json({
      success: true,
      message: `Vendor '${vendor.name}' created with its own isolated database and seeded with demo data.`,
      vendor,
      credentials: seeded,
    });
  } catch (error: any) {
    console.error('createVendor error:', error);
    res.status(400).json({ success: false, message: error?.message || 'Failed to create vendor' });
  }
};

export const updateVendor = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const parsed = updateVendorSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, message: 'Invalid update payload', errors: parsed.error.flatten() });
      return;
    }

    const existing = await getVendorById(id);
    if (!existing) {
      res.status(404).json({ success: false, message: 'Vendor not found' });
      return;
    }

    const updated = await updateVendorRecord(id, parsed.data);
    if (!updated) {
      res.status(404).json({ success: false, message: 'Vendor not found' });
      return;
    }

    // If vendor was disabled, clear its auth cache immediately so active tokens are rejected
    if (parsed.data.isActive === false) {
      clearAllCachesForVendor(id);
    }

    // Sync branding fields into vendor's own SystemSetting record if updated
    if (parsed.data.name || parsed.data.phone || parsed.data.address || parsed.data.urduName || parsed.data.email) {
      try {
        const client = await getTenantPrismaClient(updated);
        const setting = await client.systemSetting.findFirst();
        if (setting) {
          await client.systemSetting.update({
            where: { id: setting.id },
            data: {
              ...(parsed.data.name ? { companyName: parsed.data.name } : {}),
              ...(parsed.data.urduName !== undefined ? { urduCompanyName: parsed.data.urduName } : {}),
              ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
              ...(parsed.data.address !== undefined ? { address: parsed.data.address } : {}),
              ...(parsed.data.email !== undefined ? { email: parsed.data.email } : {}),
            },
          });
          clearSettingsCache(id);
        }
      } catch {
        // non-fatal
      }
    }

    res.json({ success: true, vendor: updated });
  } catch (error: any) {
    console.error('updateVendor error:', error);
    res.status(500).json({ success: false, message: error?.message || 'Failed to update vendor' });
  }
};

export const resetVendorDemo = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const vendor = await getVendorById(id);
    if (!vendor) {
      res.status(404).json({ success: false, message: 'Vendor not found' });
      return;
    }

    clearAllCachesForVendor(vendor.id);
    const seeded = await resetVendorDemoDatabase(vendor);
    await saveVendorCredentialsHint(vendor.id, {
      adminUsername: seeded.adminUsername,
      cashierUsername: seeded.cashierUsername,
    });
    clearAllCachesForVendor(vendor.id);

    res.json({
      success: true,
      message: `Demo data for '${vendor.name}' has been wiped and re-seeded. Other vendors were NOT affected.`,
      vendor,
      credentials: seeded,
    });
  } catch (error: any) {
    console.error('resetVendorDemo error:', error);
    res.status(500).json({ success: false, message: error?.message || 'Failed to reset vendor demo data' });
  }
};

const updateCredentialsSchema = z.object({
  adminUsername: z.string().min(2).max(50).optional(),
  adminPassword: z.string().min(6).max(100).optional(),
  cashierUsername: z.string().min(2).max(50).optional(),
  cashierPassword: z.string().min(6).max(100).optional(),
});

export const updateVendorCredentials = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const vendor = await getVendorById(id);
    if (!vendor) {
      res.status(404).json({ success: false, message: 'Vendor not found' });
      return;
    }

    const parsed = updateCredentialsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        success: false,
        message: 'Invalid credentials. Passwords must be at least 6 characters and usernames at least 2 characters.',
        errors: parsed.error.flatten(),
      });
      return;
    }

    const d = parsed.data;
    const client = await getTenantPrismaClient(vendor);

    const adminUser = await client.user.findFirst({ where: { role: 'ADMIN' }, orderBy: { createdAt: 'asc' } });
    const cashierUser = await client.user.findFirst({ where: { role: 'CASHIER' }, orderBy: { createdAt: 'asc' } });

    const newAdminUsername = (d.adminUsername || adminUser?.username || `${vendor.slug}_admin`).trim();
    const newCashierUsername = (d.cashierUsername || cashierUser?.username || `${vendor.slug}_cashier`).trim();

    if (adminUser && (d.adminUsername || d.adminPassword)) {
      const data: any = { username: newAdminUsername };
      if (d.adminPassword) data.passwordHash = await bcrypt.hash(d.adminPassword.trim(), 10);
      await client.user.update({ where: { id: adminUser.id }, data });
    }

    if (cashierUser && (d.cashierUsername || d.cashierPassword)) {
      const data: any = { username: newCashierUsername };
      if (d.cashierPassword) data.passwordHash = await bcrypt.hash(d.cashierPassword.trim(), 10);
      await client.user.update({ where: { id: cashierUser.id }, data });
    }

    // Re-index all active usernames/phones in platform.vendor_user_index so login routing stays accurate
    await clearVendorUserIndex(vendor.id);
    const allUsers = await client.user.findMany({ select: { username: true, phone: true } });
    for (const u of allUsers) {
      if (u.username) await indexVendorUserIdentifier(vendor.id, u.username);
      if (u.phone) await indexVendorUserIdentifier(vendor.id, u.phone);
    }

    await saveVendorCredentialsHint(vendor.id, {
      adminUsername: newAdminUsername,
      adminPassword: d.adminPassword,
      cashierUsername: newCashierUsername,
      cashierPassword: d.cashierPassword,
    });

    clearAllCachesForVendor(vendor.id);
    const updatedHint = await getVendorCredentialsHint(vendor.id);

    res.json({
      success: true,
      message: `Credentials updated for '${vendor.name}'!`,
      credentials: {
        adminUsername: newAdminUsername,
        adminPassword: updatedHint.adminPassword || '',
        cashierUsername: newCashierUsername,
        cashierPassword: updatedHint.cashierPassword || '',
      },
    });
  } catch (error: any) {
    console.error('updateVendorCredentials error:', error);
    res.status(500).json({ success: false, message: error?.message || 'Failed to update vendor credentials' });
  }
};
