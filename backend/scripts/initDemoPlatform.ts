import dotenv from 'dotenv';
dotenv.config();

import {
  initPlatformRegistry,
  upsertPlatformAdmin,
  getVendorBySlug,
  createVendorRecord,
} from '../src/services/platformRegistry';
import { seedVendorDatabase } from '../src/services/demoSeedService';

const REQUIRED_ENV_VARS = [
  'SUPER_ADMIN_PASSWORD',
  'VENDOR_ABID_ADMIN_PASS',
  'VENDOR_ABID_CASHIER_PASS',
  'VENDOR_OKARA_ADMIN_PASS',
  'VENDOR_OKARA_CASHIER_PASS',
] as const;

function validateRequiredEnv(): void {
  const missing = REQUIRED_ENV_VARS.filter((key) => !(process.env[key] || '').trim());
  if (missing.length > 0) {
    console.error('=======================================================');
    console.error(' ABORTED: Missing required environment variable(s):');
    missing.forEach((key) => console.error(`   - ${key}`));
    console.error(' No database tables or users were created or seeded.');
    console.error('=======================================================');
    process.exit(1);
  }
}

function validateTargetDatabaseSafety(): void {
  const usePostgres = process.env.USE_POSTGRES === 'true';
  const confirmed =
    process.argv.includes('--confirm-demo-seed') ||
    process.env.CONFIRM_DEMO_SEED === 'YES';

  if (usePostgres) {
    const rawUrl = (
      process.env.PLATFORM_DATABASE_URL_UNPOOLED ||
      process.env.PLATFORM_DATABASE_URL ||
      process.env.DATABASE_URL ||
      ''
    ).trim();

    if (!rawUrl) {
      console.error('ABORTED: USE_POSTGRES=true requires PLATFORM_DATABASE_URL (or PLATFORM_DATABASE_URL_UNPOOLED).');
      process.exit(1);
    }

    let host = 'unknown';
    let dbName = 'unknown';
    try {
      const parsed = new URL(rawUrl);
      host = parsed.hostname;
      dbName = parsed.pathname.replace(/^\/+/, '').split('/')[0] || 'unknown';
    } catch {
      console.error('ABORTED: Invalid PostgreSQL URL format in PLATFORM_DATABASE_URL.');
      process.exit(1);
    }

    console.log(`[Safety Check] Target PostgreSQL Host: ${host}`);
    console.log(`[Safety Check] Target Database Name:   ${dbName}`);
    console.log(`[Safety Check] Target Platform Schema: ${process.env.PLATFORM_SCHEMA || 'platform'}`);

    if (!/demo/i.test(dbName)) {
      console.error('=======================================================');
      console.error(` ABORTED: Refusing to seed database "${dbName}".`);
      console.error(' For safety, PostgreSQL database name MUST contain "demo".');
      console.error(' Nothing was modified.');
      console.error('=======================================================');
      process.exit(1);
    }
  } else {
    console.log(`[Safety Check] Target Mode: Local SQLite demo files`);
    console.log(`[Safety Check] Target Dir:  ${process.env.DEMO_DATA_DIR || './prisma/demo_data'}`);
  }

  if (!confirmed) {
    console.error('=======================================================');
    console.error(' ABORTED: Explicit confirmation flag missing.');
    console.error(' Re-run with --confirm-demo-seed (or CONFIRM_DEMO_SEED=YES)');
    console.error(' after verifying the target host and database name above.');
    console.error(' Nothing was modified.');
    console.error('=======================================================');
    process.exit(1);
  }
}

async function main() {
  console.log('=======================================================');
  console.log(' Initializing Multi-Vendor Oil POS DEMO Platform');
  console.log(' Isolation Mode: SEPARATE DB/SCHEMA PER VENDOR');
  console.log('=======================================================');

  validateRequiredEnv();
  validateTargetDatabaseSafety();

  await initPlatformRegistry();

  const superAdminUser = (process.env.SUPER_ADMIN_USERNAME || 'nexura_admin').trim();
  const superAdminPass = process.env.SUPER_ADMIN_PASSWORD!.trim();
  await upsertPlatformAdmin({
    username: superAdminUser,
    fullName: 'Nexura Super Admin',
    password: superAdminPass,
  });
  console.log(`[Super-Admin] Ready: ${superAdminUser}`);

  const initialVendors = [
    {
      slug: 'abid',
      name: 'Abid Oil Traders',
      urduName: 'عابد آئل ٹریڈرز',
      phone: '0300-0001001',
      address: 'Main Oil Market, Demo Branch',
      email: 'demo@abidoil.example.com',
      invoicePrefix: 'ABID-INV-',
      purchasePrefix: 'ABID-PUR-',
      adminUsername: (process.env.VENDOR_ABID_ADMIN_USER || 'abid_admin').trim(),
      adminPassword: process.env.VENDOR_ABID_ADMIN_PASS!.trim(),
      cashierUsername: (process.env.VENDOR_ABID_CASHIER_USER || 'abid_cashier').trim(),
      cashierPassword: process.env.VENDOR_ABID_CASHIER_PASS!.trim(),
    },
    {
      slug: 'okara',
      name: 'Okara Traders Oil',
      urduName: 'اوکاڑہ ٹریڈرز آئل',
      phone: '0300-0002002',
      address: 'GT Road Commercial Area, Demo Branch',
      email: 'demo@okaraoil.example.com',
      invoicePrefix: 'OKR-INV-',
      purchasePrefix: 'OKR-PUR-',
      adminUsername: (process.env.VENDOR_OKARA_ADMIN_USER || 'okara_admin').trim(),
      adminPassword: process.env.VENDOR_OKARA_ADMIN_PASS!.trim(),
      cashierUsername: (process.env.VENDOR_OKARA_CASHIER_USER || 'okara_cashier').trim(),
      cashierPassword: process.env.VENDOR_OKARA_CASHIER_PASS!.trim(),
    },
  ];

  for (const v of initialVendors) {
    let vendor = await getVendorBySlug(v.slug);
    if (!vendor) {
      vendor = await createVendorRecord({
        slug: v.slug,
        name: v.name,
        urduName: v.urduName,
        phone: v.phone,
        address: v.address,
        email: v.email,
        invoicePrefix: v.invoicePrefix,
        purchasePrefix: v.purchasePrefix,
      });
      console.log(`[Vendor] Created isolated DB for '${v.name}' -> ${vendor.dbTarget}`);
    } else {
      console.log(`[Vendor] Existing DB found for '${v.name}' -> ${vendor.dbTarget}`);
    }

    const seeded = await seedVendorDatabase(vendor, {
      adminUsername: v.adminUsername,
      adminPassword: v.adminPassword,
      cashierUsername: v.cashierUsername,
      cashierPassword: v.cashierPassword,
    });
    console.log(`[Vendor] Seeded '${v.name}' (Admin: ${seeded.adminUsername}, Cashier: ${seeded.cashierUsername})`);
  }

  console.log('=======================================================');
  console.log(' Demo Platform Ready!');
  console.log('=======================================================');
  process.exit(0);
}

main().catch((err) => {
  console.error('Failed to initialize demo platform:', err);
  process.exit(1);
});
