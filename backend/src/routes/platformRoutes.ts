import { Router } from 'express';
import { authenticate, requireSuperAdmin } from '../middlewares/auth';
import {
  getVendors,
  createVendor,
  updateVendor,
  resetVendorDemo,
  updateVendorCredentials,
  updateMySuperAdminCredentials,
  getVendorActivity,
  getVendorOverview,
} from '../controllers/platformController';

const router = Router();

// ALL routes in /api/platform require Nexura SUPER_ADMIN authentication.
// Vendor users (ADMIN, CASHIER, OPERATOR, SALESMAN) are strictly rejected with 403.
router.use(authenticate, requireSuperAdmin);

router.patch('/me/credentials', updateMySuperAdminCredentials);
router.get('/activity', getVendorActivity);
router.get('/vendors', getVendors);
router.get('/vendors/:id/overview', getVendorOverview);
router.post('/vendors', createVendor);
router.patch('/vendors/:id', updateVendor);
router.patch('/vendors/:id/credentials', updateVendorCredentials);
router.post('/vendors/:id/reset-demo', resetVendorDemo);

export default router;
