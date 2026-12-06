import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, '../../.env');

dotenv.config({ path: envPath });

const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
const normalizeEmailAppPassword = (value) => String(value || '').replace(/\s+/g, '');

if (!mongoUri) {
  console.error('❌ ERRO CRÍTICO: Variável de ambiente MONGO_URI ou MONGODB_URI não definida!');
  console.error('   Certifique-se de configurar a Connection String no painel da Render.');
  process.exit(1);
}

const requiredEnv = [
  'JWT_SECRET',
  'GMAIL_USER',
  'GMAIL_PASS'
];

requiredEnv.forEach(name => {
  if (!process.env[name]) {
    console.error(`❌ ERRO: Variável de ambiente ${name} não definida!`);
    process.exit(1);
  }
});

// Validações adicionais específicas de produção
if (process.env.NODE_ENV === 'production') {
  if (!process.env.ALLOWED_ORIGIN || process.env.ALLOWED_ORIGIN === '*') {
    console.warn('⚠️ AVISO DE SEGURANÇA: ALLOWED_ORIGIN não está definido ou está como "*" em produção.');
  }
  if (process.env.STRIPE_SECRET_KEY && !process.env.STRIPE_WEBHOOK_SECRET) {
    console.error('❌ ERRO: STRIPE_WEBHOOK_SECRET é obrigatório quando STRIPE_SECRET_KEY está definida em produção!');
    process.exit(1);
  }
}

export const config = {
  port: process.env.PORT || 3001,
  mongoUri: process.env.MONGO_URI || process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET,
  adminEmail: process.env.ADMIN_EMAIL || process.env.VITE_ADMIN_EMAIL || 'admin@alphaspark.com',
  allowedOrigin: process.env.ALLOWED_ORIGIN || '*',
  isProduction: process.env.NODE_ENV === 'production',
  email: {
    user: process.env.GMAIL_USER,
    pass: normalizeEmailAppPassword(process.env.GMAIL_PASS)
  },
  ico: {
    cryptorankApiKey:  process.env.CRYPTORANK_API_KEY  || null,
    foundicoPublicKey: process.env.FOUNDICO_PUBLIC_KEY || null,
    foundicoPrivateKey:process.env.FOUNDICO_PRIVATE_KEY|| null,
    apifyToken:        process.env.APIFY_TOKEN         || null,
  },
  ai: {
    provider: process.env.AI_PROVIDER || 'gemini',
    geminiTimeoutMs: Number(process.env.AI_GEMINI_TIMEOUT_MS) || 15000,
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL || null,
    ollamaModel: process.env.OLLAMA_MODEL || null,
    ollamaTimeoutMs: Number(process.env.OLLAMA_TIMEOUT_MS) || 8000,
    ollamaMaxPromptChars: Number(process.env.OLLAMA_MAX_PROMPT_CHARS) || 24000,
  },
  observability: {
    metricsEnabled: ['1', 'true', 'yes', 'on'].includes(String(process.env.METRICS_ENABLED || '').toLowerCase()),
    metricsRoute: process.env.METRICS_ROUTE || '/internal/metrics',
    metricsRequireAdmin: !['0', 'false', 'no', 'off'].includes(String(process.env.METRICS_REQUIRE_ADMIN || 'true').toLowerCase()),
    bullBoardEnabled: ['1', 'true', 'yes', 'on'].includes(String(process.env.BULL_BOARD_ENABLED || '').toLowerCase()),
    bullBoardRoute: process.env.BULL_BOARD_ROUTE || '/admin/internal/queues',
    bullBoardReadOnly: !['0', 'false', 'no', 'off'].includes(String(process.env.BULL_BOARD_READ_ONLY || 'true').toLowerCase())
  },
  nautilus: {
    enabled: ['1', 'true', 'yes', 'on'].includes(String(process.env.NAUTILUS_ENABLED || '').toLowerCase()),
    mode: process.env.NAUTILUS_MODE || 'disabled',
    baseUrl: process.env.NAUTILUS_BASE_URL || 'http://127.0.0.1:8090',
    timeoutMs: Number(process.env.NAUTILUS_TIMEOUT_MS) || 10000,
    maxRetries: Number(process.env.NAUTILUS_MAX_RETRIES) || 2,
    telegramAlertsEnabled: ['1', 'true', 'yes', 'on'].includes(String(process.env.NAUTILUS_TELEGRAM_ALERTS_ENABLED || '').toLowerCase()),
    liveExecutionEnabled: false
  },
  corsOrigin: process.env.VITE_APP_URL || 'http://localhost:5173',
  stripeSecretKey: process.env.STRIPE_SECRET_KEY,
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
  stripePrices: {
    plus: process.env.STRIPE_PRICE_PLUS,
    plus_quarterly: process.env.STRIPE_PRICE_PLUS_QUARTERLY,
    plus_annual: process.env.STRIPE_PRICE_PLUS_ANNUAL,
    pro: process.env.STRIPE_PRICE_PRO,
    pro_quarterly: process.env.STRIPE_PRICE_PRO_QUARTERLY,
    pro_annual: process.env.STRIPE_PRICE_PRO_ANNUAL,
    ultra: process.env.STRIPE_PRICE_ULTRA,
    ultra_quarterly: process.env.STRIPE_PRICE_ULTRA_QUARTERLY,
    ultra_annual: process.env.STRIPE_PRICE_ULTRA_ANNUAL,
    credits100: process.env.STRIPE_PRICE_CREDITS_100,
    credits300: process.env.STRIPE_PRICE_CREDITS_300,
    credits500: process.env.STRIPE_PRICE_CREDITS_500,
    credits1500: process.env.STRIPE_PRICE_CREDITS_1500
  }
};
