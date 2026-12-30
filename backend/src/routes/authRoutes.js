import express from 'express';
// Import getMe along with other controllers
import { register, login, verifyMFA, setupMFA, resendMFA, googleAccess, getMe, logout } from '../controllers/authController.js';
import { verifyToken } from '../middleware/authMiddleware.js'; // Ensure middleware is imported

const router = express.Router();

router.post('/register', register);
router.post('/login', login);
router.post('/verify-mfa', verifyMFA);
router.post('/mfa-setup', setupMFA);
router.post('/resend-mfa', resendMFA);
router.post('/google', googleAccess);
router.get('/logout', logout);

// Route for persistent login on refresh
router.get('/me', verifyToken, getMe);

export default router;