import cors from 'cors';

const PRODUCTION_ORIGINS = ['https://akira-lake.vercel.app'];
const DEVELOPMENT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

// Exact origins only. Shared hosting domains must never be matched by pattern,
// because anyone can deploy a site on them.
export const getAllowedOrigins = (env = process.env) => {
  const isProduction = env.NODE_ENV === 'production' || !!env.RENDER;
  const origins = new Set(PRODUCTION_ORIGINS);
  if (!isProduction) DEVELOPMENT_ORIGINS.forEach((origin) => origins.add(origin));
  if (env.CORS_ORIGIN) origins.add(env.CORS_ORIGIN.trim().replace(/\/$/, ''));
  return origins;
};

export const createCorsMiddleware = (env = process.env) => {
  const allowedOrigins = getAllowedOrigins(env);
  const applyCors = cors({
    origin: [...allowedOrigins],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'x-nhi-machine', 'x-device-signature']
  });

  return (req, res, next) => {
    const { origin } = req.headers;
    // Machine clients and same-origin GETs send no Origin header.
    // Unknown origins are stopped here, before any route handler runs.
    if (origin && !allowedOrigins.has(origin)) {
      return res.status(403).json({ error: 'Origin not allowed' });
    }
    return applyCors(req, res, next);
  };
};
