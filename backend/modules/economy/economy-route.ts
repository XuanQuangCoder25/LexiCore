import { Router } from 'express';
import { requireAuth } from '../../middlewares/requireAuth';
import {
    getStoreItemsHandler,
    getInventoryHandler,
    buyItemHandler,
    equipItemHandler,
    useItemHandler,
} from './economy-controller';

const router = Router();

router.get('/items', requireAuth, getStoreItemsHandler);
router.get('/inventory', requireAuth, getInventoryHandler);
router.post('/buy/:itemId', requireAuth, buyItemHandler);
router.post('/equip/:itemId', requireAuth, equipItemHandler);
router.post('/use/:itemId', requireAuth, useItemHandler);

export default router;
