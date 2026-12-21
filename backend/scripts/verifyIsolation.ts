import dotenv from 'dotenv';
dotenv.config();

import request from 'supertest';
import app from '../src/server';
import { initPlatformRegistry } from '../src/services/platformRegistry';

interface TestResult {
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestResult[] = [];
const record = (name: string, passed: boolean, detail: string) => {
  results.push({ name, passed, detail });
  console.log(`${passed ? '✅ PASS' : '❌ FAIL'} | ${name} — ${detail}`);
};

async function run() {
  const requiredEnv = [
    'SUPER_ADMIN_USERNAME',
    'SUPER_ADMIN_PASSWORD',
    'VENDOR_ABID_ADMIN_USER',
    'VENDOR_ABID_ADMIN_PASS',
    'VENDOR_ABID_CASHIER_PASS',
    'VENDOR_OKARA_ADMIN_USER',
    'VENDOR_OKARA_ADMIN_PASS',
    'VENDOR_OKARA_CASHIER_PASS',
  ];
  const missingEnv = requiredEnv.filter((k) => !process.env[k] || !process.env[k]!.trim());
  if (missingEnv.length > 0) {
    console.error('ERROR: Missing required environment variable(s) for verifyIsolation.ts:');
    missingEnv.forEach((k) => console.error(`  - ${k}`));
    console.error('\nSet them in backend/.env or inline before running, e.g. (PowerShell):');
    console.error(
      '  $env:SUPER_ADMIN_USERNAME="..."; $env:SUPER_ADMIN_PASSWORD="..."; ' +
        '$env:VENDOR_ABID_ADMIN_USER="..."; $env:VENDOR_ABID_ADMIN_PASS="..."; $env:VENDOR_ABID_CASHIER_PASS="..."; ' +
        '$env:VENDOR_OKARA_ADMIN_USER="..."; $env:VENDOR_OKARA_ADMIN_PASS="..."; $env:VENDOR_OKARA_CASHIER_PASS="..."; ' +
        'npx tsx scripts/verifyIsolation.ts'
    );
    process.exit(1);
  }

  await initPlatformRegistry();

  // 1. Login all 3 accounts
  const superLogin = await request(app)
    .post('/api/auth/login')
    .send({ identifier: process.env.SUPER_ADMIN_USERNAME!.trim(), password: process.env.SUPER_ADMIN_PASSWORD!.trim() });
  record('Super-admin login', superLogin.status === 200 && superLogin.body.user?.role === 'SUPER_ADMIN', `status=${superLogin.status}`);
  const superToken = superLogin.body.token;

  const abidLogin = await request(app)
    .post('/api/auth/login')
    .send({ identifier: process.env.VENDOR_ABID_ADMIN_USER!.trim(), password: process.env.VENDOR_ABID_ADMIN_PASS!.trim() });
  record('Abid Oil Traders login', abidLogin.status === 200 && abidLogin.body.vendor?.name === 'Abid Oil Traders', `status=${abidLogin.status}, vendor=${abidLogin.body.vendor?.name}`);
  const abidToken = abidLogin.body.token;

  const okaraLogin = await request(app)
    .post('/api/auth/login')
    .send({ identifier: process.env.VENDOR_OKARA_ADMIN_USER!.trim(), password: process.env.VENDOR_OKARA_ADMIN_PASS!.trim() });
  record('Okara Traders Oil login', okaraLogin.status === 200 && okaraLogin.body.vendor?.name === 'Okara Traders Oil', `status=${okaraLogin.status}, vendor=${okaraLogin.body.vendor?.name}`);
  const okaraToken = okaraLogin.body.token;

  // 2. Super-admin endpoint protection
  const abidPlatform = await request(app).get('/api/platform/vendors').set('Authorization', `Bearer ${abidToken}`);
  const okaraPlatform = await request(app).get('/api/platform/vendors').set('Authorization', `Bearer ${okaraToken}`);
  record(
    'Vendors blocked from /api/platform',
    abidPlatform.status === 403 && okaraPlatform.status === 403,
    `abid=${abidPlatform.status}, okara=${okaraPlatform.status}`
  );

  // 3. Per-vendor branding check
  const abidSet = await request(app).get('/api/settings').set('Authorization', `Bearer ${abidToken}`);
  const okaraSet = await request(app).get('/api/settings').set('Authorization', `Bearer ${okaraToken}`);
  record(
    'Per-vendor branding isolation',
    abidSet.body?.settings?.companyName === 'Abid Oil Traders' && okaraSet.body?.settings?.companyName === 'Okara Traders Oil',
    `abid="${abidSet.body?.settings?.companyName}", okara="${okaraSet.body?.settings?.companyName}"`
  );

  // 4. Snapshot initial Okara dashboard stats
  const okaraDashBefore = await request(app).get('/api/reports/dashboard').set('Authorization', `Bearer ${okaraToken}`);
  const okaraSalesBefore = Number(okaraDashBefore.body?.data?.today?.sales || okaraDashBefore.body?.today?.sales || 0);

  // 5. Abid creates unique test data (ABID-TEST-001)
  const abidCats = await request(app).get('/api/products/categories').set('Authorization', `Bearer ${abidToken}`);
  const abidUnits = await request(app).get('/api/products/units').set('Authorization', `Bearer ${abidToken}`);
  const abidCatId = abidCats.body?.categories?.[0]?.id;
  const abidUnitId = abidUnits.body?.units?.[0]?.id;

  const abidProdRes = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${abidToken}`)
    .send({
      name: 'ABID-TEST-001 Synthetic Oil',
      sku: 'ABID-TEST-001',
      categoryId: abidCatId,
      brand: 'TestBrand',
      unitId: abidUnitId,
      purchasePrice: 1000,
      salePrice: 1500,
      wholesalePrice: 1400,
      minimumStockLevel: 2,
      openingStock: 20,
    });
  const abidProdId = abidProdRes.body?.product?.id;
  record('Abid create product ABID-TEST-001', abidProdRes.status === 201 && Boolean(abidProdId), `status=${abidProdRes.status}, id=${abidProdId}`);

  const abidCustRes = await request(app)
    .post('/api/partners/customers')
    .set('Authorization', `Bearer ${abidToken}`)
    .send({
      shopName: 'ABID-TEST-001 Workshop',
      ownerName: 'Abid Test Owner',
      phone: '0399-1000001',
      area: 'Abid Test Area',
      openingBalance: 0,
      creditLimit: 50000,
    });
  const abidCustId = abidCustRes.body?.customer?.id;
  record('Abid create customer ABID-TEST-001', abidCustRes.status === 201 && Boolean(abidCustId), `status=${abidCustRes.status}, id=${abidCustId}`);

  const abidSaleRes = await request(app)
    .post('/api/sales')
    .set('Authorization', `Bearer ${abidToken}`)
    .send({
      customerId: abidCustId,
      paymentMethod: 'CASH',
      saleType: 'COUNTER',
      receivedAmount: 2000,
      discount: 0,
      notes: 'ABID-TEST-001 part cash part udhaar',
      items: [{ productId: abidProdId, quantity: 2, unitPrice: 1500, unitType: 'SECONDARY' }],
    });
  const abidSaleId = abidSaleRes.body?.sale?.id;
  record('Abid create bill (part cash, part udhaar)', (abidSaleRes.status === 201 || abidSaleRes.status === 200) && Boolean(abidSaleId), `status=${abidSaleRes.status}, id=${abidSaleId}`);

  const abidExpRes = await request(app)
    .post('/api/expenses')
    .set('Authorization', `Bearer ${abidToken}`)
    .send({
      category: 'OTHER',
      amount: 777,
      paymentMethod: 'CASH',
      description: 'ABID-TEST-001 Expense',
    });
  const abidExpId = abidExpRes.body?.id || abidExpRes.body?.expense?.id || abidExpRes.body?.data?.id;
  record('Abid create expense ABID-TEST-001', (abidExpRes.status === 201 || abidExpRes.status === 200) && Boolean(abidExpId), `status=${abidExpRes.status}, id=${abidExpId}`);

  // 6. Verify Okara sees NONE of ABID-TEST-001 anywhere
  const okaraProds = await request(app).get('/api/products?search=ABID-TEST-001').set('Authorization', `Bearer ${okaraToken}`);
  const okaraCusts = await request(app).get('/api/partners/customers?search=ABID-TEST-001').set('Authorization', `Bearer ${okaraToken}`);
  const okaraSales = await request(app).get('/api/sales').set('Authorization', `Bearer ${okaraToken}`);
  const okaraExps = await request(app).get('/api/expenses').set('Authorization', `Bearer ${okaraToken}`);
  const okaraTally = await request(app).get('/api/settings/export/tally').set('Authorization', `Bearer ${okaraToken}`);
  const okaraDashAfter = await request(app).get('/api/reports/dashboard').set('Authorization', `Bearer ${okaraToken}`);
  const okaraSalesAfter = Number(okaraDashAfter.body?.data?.today?.sales || okaraDashAfter.body?.today?.sales || 0);

  const leakToOkara =
    JSON.stringify(okaraProds.body).includes('ABID-TEST-001') ||
    JSON.stringify(okaraCusts.body).includes('ABID-TEST-001') ||
    JSON.stringify(okaraSales.body).includes('ABID-TEST-001') ||
    JSON.stringify(okaraExps.body).includes('ABID-TEST-001') ||
    String(okaraTally.text || '').includes('ABID-TEST-001');

  record(
    'Okara cannot see ABID-TEST-001 in list/search/sales/expenses/export',
    !leakToOkara && okaraSalesBefore === okaraSalesAfter,
    `leak=${leakToOkara}, okaraSalesBefore=${okaraSalesBefore}, okaraSalesAfter=${okaraSalesAfter}`
  );

  // 7. Okara creates OKARA-TEST-001 and reverse check
  const okaraCats = await request(app).get('/api/products/categories').set('Authorization', `Bearer ${okaraToken}`);
  const okaraUnits = await request(app).get('/api/products/units').set('Authorization', `Bearer ${okaraToken}`);
  const okaraProdRes = await request(app)
    .post('/api/products')
    .set('Authorization', `Bearer ${okaraToken}`)
    .send({
      name: 'OKARA-TEST-001 Gear Oil',
      sku: 'OKARA-TEST-001',
      categoryId: okaraCats.body?.categories?.[0]?.id,
      brand: 'OkaraBrand',
      unitId: okaraUnits.body?.units?.[0]?.id,
      purchasePrice: 2000,
      salePrice: 2600,
      wholesalePrice: 2450,
      minimumStockLevel: 2,
      openingStock: 10,
    });
  const okaraProdId = okaraProdRes.body?.product?.id;
  record('Okara create product OKARA-TEST-001', okaraProdRes.status === 201 && Boolean(okaraProdId), `status=${okaraProdRes.status}, id=${okaraProdId}`);

  const okaraCustRes = await request(app)
    .post('/api/partners/customers')
    .set('Authorization', `Bearer ${okaraToken}`)
    .send({
      shopName: 'OKARA-TEST-001 Motors',
      ownerName: 'Okara Test Owner',
      phone: '0399-2000002',
      area: 'Okara Test Area',
      openingBalance: 0,
      creditLimit: 50000,
    });
  const okaraCustId = okaraCustRes.body?.customer?.id;

  const okaraExpRes = await request(app)
    .post('/api/expenses')
    .set('Authorization', `Bearer ${okaraToken}`)
    .send({
      category: 'OTHER',
      amount: 555,
      paymentMethod: 'CASH',
      description: 'OKARA-TEST-001 Expense',
    });
  const okaraExpId = okaraExpRes.body?.id || okaraExpRes.body?.expense?.id || okaraExpRes.body?.data?.id;

  const abidProdsCheck = await request(app).get('/api/products?search=OKARA-TEST-001').set('Authorization', `Bearer ${abidToken}`);
  const abidCustsCheck = await request(app).get('/api/partners/customers?search=OKARA-TEST-001').set('Authorization', `Bearer ${abidToken}`);
  const abidExpsCheck = await request(app).get('/api/expenses').set('Authorization', `Bearer ${abidToken}`);
  const leakToAbid =
    JSON.stringify(abidProdsCheck.body).includes('OKARA-TEST-001') ||
    JSON.stringify(abidCustsCheck.body).includes('OKARA-TEST-001') ||
    JSON.stringify(abidExpsCheck.body).includes('OKARA-TEST-001');

  record('Abid cannot see OKARA-TEST-001 in list/search/expenses', !leakToAbid, `leak=${leakToAbid}`);

  // 8. Direct-access IDOR tests (GET/PUT/DELETE other vendor's record by ID)
  const okaraGetAbidProd = await request(app).get(`/api/products/${abidProdId}`).set('Authorization', `Bearer ${okaraToken}`);
  const okaraDelAbidProd = await request(app).delete(`/api/products/${abidProdId}`).set('Authorization', `Bearer ${okaraToken}`);
  const okaraGetAbidCust = await request(app).get(`/api/partners/customers/${abidCustId}`).set('Authorization', `Bearer ${okaraToken}`);
  const okaraGetAbidSale = await request(app).get(`/api/sales/${abidSaleId}`).set('Authorization', `Bearer ${okaraToken}`);
  const okaraDelAbidExp = await request(app).delete(`/api/expenses/${abidExpId}`).set('Authorization', `Bearer ${okaraToken}`);
  const abidGetOkaraProd = await request(app).get(`/api/products/${okaraProdId}`).set('Authorization', `Bearer ${abidToken}`);
  const abidGetOkaraCust = await request(app).get(`/api/partners/customers/${okaraCustId}`).set('Authorization', `Bearer ${abidToken}`);
  const abidDelOkaraExp = await request(app).delete(`/api/expenses/${okaraExpId}`).set('Authorization', `Bearer ${abidToken}`);

  const refused = (status: number) => status === 403 || status === 404;
  record(
    'Direct-access IDOR tests refused (403/404)',
    refused(okaraGetAbidProd.status) &&
      refused(okaraDelAbidProd.status) &&
      refused(okaraGetAbidCust.status) &&
      refused(okaraGetAbidSale.status) &&
      refused(okaraDelAbidExp.status) &&
      refused(abidGetOkaraProd.status) &&
      refused(abidGetOkaraCust.status) &&
      refused(abidDelOkaraExp.status),
    `okara->abid prodGET=${okaraGetAbidProd.status} prodDEL=${okaraDelAbidProd.status} custGET=${okaraGetAbidCust.status} saleGET=${okaraGetAbidSale.status} expDEL=${okaraDelAbidExp.status} | abid->okara prodGET=${abidGetOkaraProd.status} custGET=${abidGetOkaraCust.status} expDEL=${abidDelOkaraExp.status}`
  );

  // Confirm Abid's product is still untouched
  const abidProdStillThere = await request(app).get(`/api/products/${abidProdId}`).set('Authorization', `Bearer ${abidToken}`);
  record(
    'Abid product unchanged & stock decremented only for Abid',
    abidProdStillThere.status === 200 && Number(abidProdStillThere.body?.product?.currentStock) === 18,
    `status=${abidProdStillThere.status}, stock=${abidProdStillThere.body?.product?.currentStock} (expected 18)`
  );

  // 9. Super-Admin reset ONLY Okara demo data — verify Abid keeps ABID-TEST-001
  const vendorsRes = await request(app).get('/api/platform/vendors').set('Authorization', `Bearer ${superToken}`);
  const okaraVendor = (vendorsRes.body?.vendors || []).find((v: any) => v.slug === 'okara');
  const resetRes = await request(app)
    .post(`/api/platform/vendors/${okaraVendor.id}/reset-demo`)
    .set('Authorization', `Bearer ${superToken}`);
  const okaraAfterReset = await request(app).get('/api/products?search=OKARA-TEST-001').set('Authorization', `Bearer ${okaraToken}`);
  const abidAfterOkaraReset = await request(app).get('/api/products?search=ABID-TEST-001').set('Authorization', `Bearer ${abidToken}`);

  record(
    'Super-Admin reset wipes ONLY Okara; Abid untouched',
    resetRes.status === 200 &&
      !JSON.stringify(okaraAfterReset.body).includes('OKARA-TEST-001') &&
      JSON.stringify(abidAfterOkaraReset.body).includes('ABID-TEST-001'),
    `reset=${resetRes.status}, okaraStillHasTest=${JSON.stringify(okaraAfterReset.body).includes('OKARA-TEST-001')}, abidStillHasTest=${JSON.stringify(abidAfterOkaraReset.body).includes('ABID-TEST-001')}`
  );

  // Reset Abid too so both demos start clean!
  const abidVendor = (vendorsRes.body?.vendors || []).find((v: any) => v.slug === 'abid');
  await request(app).post(`/api/platform/vendors/${abidVendor.id}/reset-demo`).set('Authorization', `Bearer ${superToken}`);

  // 10. Check zero Rafiq data inside both vendor APIs
  const allAbid = JSON.stringify({
    s: (await request(app).get('/api/settings').set('Authorization', `Bearer ${abidToken}`)).body,
    p: (await request(app).get('/api/products').set('Authorization', `Bearer ${abidToken}`)).body,
    c: (await request(app).get('/api/partners/customers').set('Authorization', `Bearer ${abidToken}`)).body,
  });
  const allOkara = JSON.stringify({
    s: (await request(app).get('/api/settings').set('Authorization', `Bearer ${okaraToken}`)).body,
    p: (await request(app).get('/api/products').set('Authorization', `Bearer ${okaraToken}`)).body,
    c: (await request(app).get('/api/partners/customers').set('Authorization', `Bearer ${okaraToken}`)).body,
  });
  const hasRafiq = /rafiq|rafeeq|rafiqu|0306-9258573|0327-7497457|54-stop/i.test(allAbid + allOkara);
  record('Zero Rafiq identity/data in demo DBs', !hasRafiq, `hasRafiq=${hasRafiq}`);

  const failed = results.filter((r) => !r.passed);
  console.log(`\nSummary: ${results.length - failed.length}/${results.length} passed.`);
  process.exit(failed.length === 0 ? 0 : 1);
}

run().catch((err) => {
  console.error('Isolation verification error:', err);
  process.exit(1);
});
