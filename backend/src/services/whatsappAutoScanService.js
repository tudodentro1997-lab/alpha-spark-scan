import { User } from '../models/User.js';
import logger from '../utils/logger.js';
import { notifyUserOfScanSignals } from './whatsappSignalService.js';

const TICK_MS = 60 * 1000;
const MAX_USERS_PER_CYCLE = 50;

class WhatsappAutoScanService {
  constructor() {
    this.timer = null;
    this.running = false;
    this.initialized = false;
    this.lastRunAt = null;
    this.lastError = null;
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.runDueCycle().catch((error) => {
        this.lastError = error.message;
        logger.error(`[WHATSAPP-AUTOSCAN] Erro no ciclo: ${error.message}`);
      });
    }, TICK_MS);
    this.initialized = true;
    logger.info('[WHATSAPP-AUTOSCAN] Servico iniciado (checagem a cada 60s).');
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.running = false;
  }

  getStatus() {
    return {
      initialized: this.initialized,
      running: this.running,
      timer: Boolean(this.timer),
      tickMs: TICK_MS,
      lastRunAt: this.lastRunAt,
      lastError: this.lastError
    };
  }

  async runDueCycle(now = new Date()) {
    if (this.running) {
      logger.info('[WHATSAPP-AUTOSCAN] Ciclo anterior ainda em andamento. Pulando tick.');
      return { skipped: 'RUNNING' };
    }

    const dueUsers = await User.find({
      'settings.whatsappAlerts.enabled': true,
      'settings.whatsappAlerts.autoScan.enabled': true,
      'settings.whatsappAlerts.phone': { $ne: '' },
      $or: [
        { 'settings.whatsappAlerts.autoScan.nextRunAt': { $exists: false } },
        { 'settings.whatsappAlerts.autoScan.nextRunAt': null },
        { 'settings.whatsappAlerts.autoScan.nextRunAt': { $lte: now } }
      ]
    })
      .select('uid email settings.whatsappAlerts')
      .limit(MAX_USERS_PER_CYCLE)
      .lean();

    if (!dueUsers.length) return { dueUsers: 0, sent: 0 };

    this.running = true;
    this.lastRunAt = now.toISOString();

    try {
      const grouped = groupUsersByScanProfile(dueUsers);
      let totalSent = 0;
      let totalAttempted = 0;

      for (const [profileKey, users] of grouped.entries()) {
        const profile = JSON.parse(profileKey);
        logger.info(`[WHATSAPP-AUTOSCAN] Rodando scan ${profile.market}/${profile.mode} para ${users.length} usuario(s).`);

        const { runRotatingScanner } = await import('./scanner/scannerV2.js');
        const { GLOBAL_AUTOSCAN_PROFILE } = await import('./scanner/automaticScanProfile.js');
        const scanResult = await runRotatingScanner({
          ...GLOBAL_AUTOSCAN_PROFILE,
          market: profile.market,
          mode: profile.mode,
          executeNexus: false,
          source: 'whatsapp_autoscan',
          refreshUniverse: true,
          forceRestart: false,
          isolated: true
        });

        const results = scanResult?.results || [];
        for (const user of users) {
          const notifyResult = await notifyUserOfScanSignals({ email: user.email }, results);
          totalSent += Number(notifyResult.sent || 0);
          totalAttempted += Number(notifyResult.attempted || 0);
          await markUserCycleDone(user, now);
        }
      }

      logger.info(`[WHATSAPP-AUTOSCAN] Ciclo concluido. Usuarios: ${dueUsers.length}, tentativas: ${totalAttempted}, enviados: ${totalSent}.`);
      return { dueUsers: dueUsers.length, attempted: totalAttempted, sent: totalSent };
    } finally {
      this.running = false;
    }
  }
}

function groupUsersByScanProfile(users = []) {
  const grouped = new Map();
  for (const user of users) {
    const autoScan = user.settings?.whatsappAlerts?.autoScan || {};
    const profile = {
      market: autoScan.market === 'futures' ? 'futures' : 'spot',
      mode: autoScan.mode === 'aggressive' ? 'aggressive' : 'safe'
    };
    const key = JSON.stringify(profile);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(user);
  }
  return grouped;
}

async function markUserCycleDone(user, now) {
  const autoScan = user.settings?.whatsappAlerts?.autoScan || {};
  const intervalMinutes = Math.max(30, Math.min(Number(autoScan.intervalMinutes || 30), 720));
  const nextRunAt = new Date(now.getTime() + intervalMinutes * 60 * 1000);
  await User.updateOne(
    { _id: user._id },
    {
      $set: {
        'settings.whatsappAlerts.autoScan.lastRunAt': now,
        'settings.whatsappAlerts.autoScan.nextRunAt': nextRunAt
      }
    }
  );
}

export const whatsappAutoScanService = new WhatsappAutoScanService();
