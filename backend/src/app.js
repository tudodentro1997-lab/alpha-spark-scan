import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { config } from './config/env.js';
import authRoutes from './routes/authRoutes.js';
import marketRoutes from './routes/marketRoutes.js';
import errorHandler from './middlewares/errorHandler.js';

const app = express();

// --- SECURITY & MIDDLEWARES ---
app.use(helmet());
app.use(cors({ origin: '*' })); // Mobile APK compatibility
app.use(compression());
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// Trust proxy for Render/Heroku
app.set('trust proxy', 1);

// --- ROUTES ---
app.get('/api/health', (req, res) => res.json({ status: "ok" }));
app.use('/api/auth', authRoutes);
app.use('/api/market', marketRoutes);

// --- ERROR HANDLING ---
app.use(errorHandler);

export default app;
