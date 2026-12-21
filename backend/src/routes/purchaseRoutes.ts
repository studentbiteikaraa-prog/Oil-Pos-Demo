import { Router } from 'express';
import { getPurchases, getPurchaseById, createPurchase, editPurchase, createPurchaseReturn, deletePurchase } from '../controllers/purchaseController';
import { authenticate, authorize } from '../middlewares/auth';
import { Role } from '../types/enums';

const router = Router();

router.use(authenticate);

router.get('/', getPurchases);
router.get('/:id', getPurchaseById);
router.post('/', authorize([Role.ADMIN, Role.OPERATOR], 'action:edit_purchase'), createPurchase);
router.put('/:id/edit', authorize([Role.ADMIN], 'action:edit_purchase_invoice'), editPurchase);
router.post('/return', authorize([Role.ADMIN, Role.OPERATOR], 'action:edit_purchase'), createPurchaseReturn);
router.delete('/:id', authorize([Role.ADMIN], 'action:delete_purchase'), deletePurchase);

export default router;
