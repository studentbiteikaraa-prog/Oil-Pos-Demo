import { Router } from 'express';
import { authenticate, requireSuperAdmin } from '../middlewares/auth';
import { getVendors, createVendor, updateVendor, resetVendorDemo } from '../controllers/platformController';

const router = Router();

// ALL routes in /api/platform require Nexura SUPER_ADMIN authentication.
// Vendor users (ADMIN, CASHIER, OPERATOR, SALESMAN) are strictly rejected with 403.
router.use(authenticate, requireSuperAdmin);

router.get('/vendors', getVendors);
router.post('/vendors', createVendor);
router.patch('/vendors/:id', updateVendor);
router.post('/vendors/:id/reset-demo', resetVendorDemo);

export default router;
