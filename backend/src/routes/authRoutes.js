import express from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
// Import getMe along with other controllers
import { register, login, verifyMFA, setupMFA, resendMFA, googleAccess, getMe, logout } from '../controllers/authController.js';
import { verifyToken } from '../middleware/authMiddleware.js'; // Ensure middleware is imported

const router = express.Router();

const WINDOW = 15 * 60 * 1000;
// Ten wrong passwords per account and address
const loginLimiter = rateLimit({
  windowMs: WINDOW,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)} ${String(req.body?.email).toLowerCase()}`,
  message: { error: 'Too many failed sign-ins. Try again in 15 minutes' }
});
const registerLimiter = rateLimit({
  windowMs: WINDOW,
  limit: 20,
  message: { error: 'Too many new accounts from this address. Try again in 15 minutes' }
});

router.post('/register', registerLimiter, register);
router.post('/login', loginLimiter, login);
router.post('/verify-mfa', verifyMFA);
router.post('/mfa-setup', setupMFA);
router.post('/resend-mfa', resendMFA);
router.post('/google', googleAccess);
router.get('/logout', logout);

// Route for persistent login on refresh
router.get('/me', verifyToken, getMe);

export default router;