import { Router } from 'express';
import { requireAuth } from '../../middlewares/requireAuth';
import { requireRole } from '../../middlewares/requireRole';
import {
    getGamificationMetrics,
    getAllGoals, toggleGoalActive, createGoal, updateGoal, deleteGoal,
    getAllAchievements, createAchievement, updateAchievement, toggleAchievementActive, deleteAchievement,
    getAllCollections, createCollection, updateCollection, deleteCollection, toggleCollectionActive,
    getAllItems, createItem, updateItem, toggleItemActive
} from './gamification-admin.controller';

const router = Router();

router.use(requireAuth);
router.use(requireRole(['admin']));

// Metric Catalog
router.get('/metrics', getGamificationMetrics);

// Goals
router.get('/goals', getAllGoals);
router.post('/goals', createGoal);
router.put('/goals/:id', updateGoal);
router.delete('/goals/:id', deleteGoal);
router.put('/goals/:id/toggle', toggleGoalActive);

// Achievements
router.get('/achievements', getAllAchievements);
router.post('/achievements', createAchievement);
router.put('/achievements/:id', updateAchievement);
router.delete('/achievements/:id', deleteAchievement);
router.put('/achievements/:id/toggle', toggleAchievementActive);

// Collections
router.get('/collections', getAllCollections);
router.post('/collections', createCollection);
router.put('/collections/:id', updateCollection);
router.delete('/collections/:id', deleteCollection);
router.put('/collections/:id/toggle', toggleCollectionActive);

// Items
router.get('/items', getAllItems);
router.post('/items', createItem);
router.put('/items/:id', updateItem);
router.put('/items/:id/toggle', toggleItemActive);

export default router;
