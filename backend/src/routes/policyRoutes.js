import express from 'express';
import {
  getPolicies,
  createPolicy,
  updatePolicy,
  deletePolicy
} from '../controllers/policyController.js';
import { verifyToken, isAdmin } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(verifyToken);

router.get('/', getPolicies);
router.post('/', isAdmin, createPolicy);
router.put('/:id', isAdmin, updatePolicy);
router.delete('/:id', isAdmin, deletePolicy);

export default router;
