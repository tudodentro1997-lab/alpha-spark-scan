import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { config } from './config/env.js';
import authRoutes from './routes/authRoutes.js';
import marketRoutes from './routes/marketRoutes.js';
import marketIntelligenceRoutes from './routes/marketIntelligenceRoutes.js';
import botRoutes from './routes/botRoutes.js';
import performanceRoutes from './routes/performanceRoutes.js';
import personalNexusRoutes from './routes/personalNexusRoutes.js';
import radarRoutes from './routes/radarRoutes.js';
import systemRoutes from './routes/systemRoutes.js';
import stripeRoutes from './routes/stripeRoutes.js';
import chartRoutes from './routes/chartRoutes.js';
import holdListRoutes from './routes/holdListRoutes.js';
import androsIntelligentRoutes from './routes/androsIntelligentRoutes.js';
import errorHandler from './middlewares/errorHandler.js';
import { apiLimiter } from './middlewares/rateLimiter.js';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// --- SECURITY & MIDDLEWARES ---
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      "default-src": ["'self'"],
      "script-src": ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://apis.google.com", "https://www.gstatic.com", "blob:"],
      "connect-src": ["'self'", "https://identitytoolkit.googleapis.com", "https://securetoken.googleapis.com", "https://alpha-spark-scan-1.onrender.com", "https://*.firebaseio.com", "blob:"],
      "frame-src": ["'self'", "https://alpha-spark-scan-1.firebaseapp.com", "https://*.firebaseapp.com"],
      "img-src": ["'self'", "data:", "https://*.googleusercontent.com", "https://*.gstatic.com", "https://*.binance.com", "https://*.tradingview.com"],
    },
  },
  crossOriginEmbedderPolicy: false,
}));

// Configuração segura de CORS (Baseada no ENV ou fallback para localhost em dev)
const corsOrigin = config.allowedOrigin === '*' 
  ? '*' 
  : config.allowedOrigin.split(',').map(o => o.trim());

app.use(cors({ origin: corsOrigin }));
app.use(compression());
app.use('/api/stripe/webhook', express.raw({ type: 'application/json' }));
app.use(express.json({ limit: '8mb' }));
app.use(express.urlencoded({ extended: true, limit: '8mb' }));

// Trust proxy for Render/Heroku
app.set('trust proxy', 1);

// --- ROUTES ---
app.use('/api/', apiLimiter); // Rate limit global para todas as rotas da API
app.use('/api/auth', authRoutes);
app.use('/api/market', marketRoutes);
app.use('/api/market-intelligence', marketIntelligenceRoutes);
app.use('/api/bot', botRoutes);
app.use('/api/performance', performanceRoutes);
app.use('/api/nexus/me', personalNexusRoutes);
app.use('/api/radar', radarRoutes);
app.use('/api/system', systemRoutes);
app.use('/api/stripe', stripeRoutes);
app.use('/api/chart', chartRoutes);
app.use('/api/hold-list', holdListRoutes);
app.use('/api/admin/andros-intelligent', androsIntelligentRoutes);

// --- STATIC FILES (Serving Frontend from Backend) ---
const distPath = path.join(__dirname, '../../dist');
app.use(express.static(distPath));

// SPA Fallback: Qualquer outra rota carrega o Index.html (compatível com todas as versões do Express)
app.use((req, res) => {
  res.sendFile(path.join(__dirname, '../../dist/index.html'));
});

// --- ERROR HANDLING ---
app.use(errorHandler);

export default app;
