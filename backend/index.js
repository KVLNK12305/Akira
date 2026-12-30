import dotenv from 'dotenv';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';

import connectDB from './src/config/db.js';
import { validateEnv } from './src/config/env.js';
import authRoutes from './src/routes/authRoutes.js';
import keyRoutes from './src/routes/keyRoutes.js';
import auditRoutes from './src/routes/auditRoutes.js';
import dataRoutes from './src/routes/dataRoutes.js';
import userRoutes from './src/routes/users.js';
import accessRoutes from './src/routes/accessRoutes.js';
import tokenRoutes from './src/routes/tokenRoutes.js';
import riskRoutes from './src/routes/riskRoutes.js';
import policyRoutes from './src/routes/policyRoutes.js';
import mcpRoutes from './src/routes/mcpRoutes.js';

dotenv.config();

try {
  validateEnv();
} catch (error) {
  console.error(`Startup aborted: ${error.message}`);
  process.exit(1);
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize App
const app = express();
app.set('trust proxy', 1); // Trust reverse proxy to correctly get client IP
const PORT = process.env.PORT || 5000;

// 1. Connect to Database
connectDB();

// 2. SECURITY MIDDLEWARE (MITM & DAST Fixes)
// HELMET: Sets security headers (HSTS, CSP, Frame Options, etc.)
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "http://localhost:5000", "http://localhost:5001", "https://*.onrender.com", "https://*.vercel.app"],
      connectSrc: ["'self'", "http://localhost:5000", "http://localhost:5001", "https://*.onrender.com", "https://*.vercel.app"],
    },
  },
  crossOriginResourcePolicy: { policy: "cross-origin" }, // Allow images from backend
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  }
}));

// RATE LIMITING: Prevents Brute Force/DDoS
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // Ample limit for testing and high-velocity simulation
  message: { error: "Too many requests from this IP, please try again after 15 minutes" }
});
app.use('/api/', limiter);

// HIDE FINGERPRINTING
app.disable('x-powered-by');

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// CORS Configuration (Allow Frontend & Vercel)
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    
    const allowedOrigins = [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      process.env.CORS_ORIGIN
    ];
    
    if (allowedOrigins.includes(origin) || /^https:\/\/.*\.vercel\.app$/.test(origin) || /^https:\/\/.*\.onrender\.com$/.test(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'x-nhi-machine', 'x-device-signature']
}));

// Static Files
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
app.use('/api/auth', authRoutes);
app.use('/api/keys', keyRoutes);
app.use('/api/audit-logs', auditRoutes);
app.use('/api/v1', dataRoutes);
app.use('/api/v1/token', tokenRoutes);
app.use('/api/v1/risk', riskRoutes);
app.use('/api/v1/policies', policyRoutes);
app.use('/api/v1/mcp', mcpRoutes);
app.use('/api/users', userRoutes);
app.use('/api/access', accessRoutes);

// 3. Health Check Route
app.get('/', (req, res) => {
  res.status(200).json({
    system: 'AKIRA Secure Gateway',
    status: 'ONLINE',
    timestamp: new Date().toISOString()
  });
});

// 4. Start Server
app.listen(PORT, () => {
  console.log(`\nAKIRA Gateway System Online`);
  console.log(`   Port: ${PORT}`);
  console.log(`   Mode: ${process.env.NODE_ENV || 'Development'}`);
});