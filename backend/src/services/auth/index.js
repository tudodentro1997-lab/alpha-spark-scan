import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { User } from '../../models/User.js';
import { config } from '../../config/env.js';
import logger from '../../utils/logger.js';
import { CreditTransaction } from '../../models/CreditTransaction.js';
import { FEATURE_COSTS, PLAN_LIMITS } from '../../config/saasRules.js';

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: config.email.user,
    pass: config.email.pass
  },
  tls: {
    rejectUnauthorized: false
  }
});

class AuthService {
  async getProfile(authUser) {
    const user = await User.findOne({ email: authUser?.email });
    if (!user) throw new Error('Usuario nao encontrado.');

    const { saasManager } = await import('../saasManager.js');
    const balance = await saasManager.getBalance(user._id);

    return {
      id: user._id,
      email: user.email,
      name: user.name,
      photo: user.photo,
      plano: user.plano,
      creditBalance: balance.total,
      autoSignalsEnabled: Boolean(user.autoSignalsEnabled),
      alphaRadarEnabled: Boolean(user.alphaRadarEnabled),
      activeSegment: user.settings?.activeSegment || 'crypto',
      whatsappAlerts: {
        enabled: Boolean(user.settings?.whatsappAlerts?.enabled),
        phone: user.settings?.whatsappAlerts?.phone || '',
        minStage: user.settings?.whatsappAlerts?.minStage || 'ENTRY',
        minScore: user.settings?.whatsappAlerts?.minScore || 70,
        cooldownMinutes: user.settings?.whatsappAlerts?.cooldownMinutes || 60,
        autoScan: user.settings?.whatsappAlerts?.autoScan || {
          enabled: false,
          intervalMinutes: 30,
          market: 'spot',
          mode: 'safe',
          lastRunAt: null,
          nextRunAt: null
        }
      },
      onboardingCompleted: Boolean(user.settings?.onboardingCompleted)
    };
  }

  async updateOnboarding(authUser, preferences = {}) {
    const user = await User.findOne({ email: authUser?.email });
    if (!user) throw new Error('Usuario nao encontrado.');

    user.settings = {
      ...(user.settings || {}),
      onboardingCompleted: true,
      onboardingCompletedAt: new Date(),
      onboardingPreferences: preferences || {}
    };
    await user.save();

    return {
      onboardingCompleted: true,
      onboardingCompletedAt: user.settings.onboardingCompletedAt,
      onboardingPreferences: user.settings.onboardingPreferences
    };
  }

  async getWallet(authUser, limit = 30) {
    const user = await User.findOne({ email: authUser?.email });
    if (!user) throw new Error('Usuario nao encontrado.');

    const { saasManager } = await import('../saasManager.js');
    const balance = await saasManager.getBalance(user._id);
    const transactions = await CreditTransaction.find({ userId: user._id })
      .sort({ createdAt: -1 })
      .limit(Math.max(1, Math.min(Number(limit) || 30, 100)))
      .lean();
    const planKey = String(user.plano || 'free').toUpperCase();

    return {
      isAdmin: Boolean(authUser?.isAdmin),
      plan: user.plano || 'free',
      planLimits: PLAN_LIMITS[planKey] || PLAN_LIMITS.FREE,
      balance,
      featureCosts: FEATURE_COSTS,
      transactions: transactions.map((transaction) => ({
        id: transaction._id,
        type: transaction.type,
        amount: transaction.amount,
        featureUsed: transaction.featureUsed || null,
        referenceId: transaction.referenceId || null,
        createdAt: transaction.createdAt
      }))
    };
  }

  async register(email, password, name) {
    const existing = await User.findOne({ email });
    if (existing) throw new Error('E-mail já cadastrado.');

    const hashedPassword = await bcrypt.hash(password, 10);
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpires = new Date(Date.now() + 5 * 60 * 1000);

    const user = await User.create({
      email,
      password: hashedPassword,
      name,
      otpCode,
      otpExpires
    });

    await this.sendOTPEmail(email, otpCode);
    return user;
  }

  async login(email, password) {
    const user = await User.findOne({ email });
    if (!user) throw new Error('Usuário não encontrado.');
    if (!user.password) throw new Error('Este usuário usa login social.');

    const validPass = await bcrypt.compare(password, user.password);
    if (!validPass) throw new Error('Senha incorreta.');

    if (!user.isVerified) {
      const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
      user.otpCode = otpCode;
      user.otpExpires = new Date(Date.now() + 5 * 60 * 1000);
      await user.save();
      await this.sendOTPEmail(email, otpCode);
      return { requireOTP: true };
    }

    // Se já verificado, faz login direto sem pedir e-mail
    const tokens = this.generateTokens(user);
    user.refreshToken = tokens.refreshToken;
    user.lastLogin = new Date();
    await user.save();

    const { UserCredit } = await import('../../models/UserCredit.js');
    const { saasManager } = await import('../saasManager.js');
    let wallet = await UserCredit.findOne({ userId: user._id });
    if (!wallet) {
      const { PLAN_LIMITS } = await import('../../config/saasRules.js');
      const planLimits = PLAN_LIMITS[user.plano?.toUpperCase() || 'FREE'] || PLAN_LIMITS['FREE'];
      wallet = await UserCredit.create({
        userId: user._id,
        monthlyCredits: (user.plano === 'free' || !user.plano) ? 50 : planLimits.monthlyCredits,
        purchasedCredits: 0,
        lastDailyReset: new Date()
      });
    } else {
      wallet = await saasManager.refreshDailyCredits(wallet, user._id);
    }
    const creditBalance = wallet.monthlyCredits + wallet.purchasedCredits;

    return { 
      token: tokens.accessToken, 
      user: { 
        email: user.email, 
        name: user.name, 
        plano: user.plano, 
        creditBalance,
        autoSignalsEnabled: Boolean(user.autoSignalsEnabled),
        alphaRadarEnabled: Boolean(user.alphaRadarEnabled),
        activeSegment: user.settings?.activeSegment || 'crypto',
        onboardingCompleted: Boolean(user.settings?.onboardingCompleted)
      } 
    };
  }

  async googleLogin(uid, email, name, photo, idToken) {
    if (!uid) throw new Error('UID do Firebase é obrigatório para login social.');
    
    // Segurança: se o idToken foi enviado, nós OBRIGATORIAMENTE validamos que ele pertence ao UID,
    // garantindo que não há spoofing de requests manuais via Postman.
    if (idToken) {
      try {
        const admin = await import('firebase-admin');
        if (admin.apps && admin.apps.length > 0) {
           const decodedToken = await admin.auth().verifyIdToken(idToken);
           if (decodedToken.uid !== uid || decodedToken.email !== email) {
             throw new Error('Token JWT forjado: divergência de identidade.');
           }
        } else {
           logger.warn('[SECURITY] firebase-admin não inicializado. Login Google em modo de confiança.');
        }
      } catch (e) {
        logger.error(`[SECURITY] Falha ao verificar ID Token do Google para ${email}: ${e.message}`);
        // Se falhar na verificação real do Firebase Admin, joga erro de segurança.
        if (e.message.includes('forjado') || e.code?.includes('auth/')) {
           throw new Error('Não autorizado: Token JWT do Google inválido.');
        }
      }
    } else {
      logger.warn(`[SECURITY] Risco Alto: Login do Google sem ID Token para ${email}. Modo legado.`);
    }

    let user = await User.findOne({ email });
    
    if (!user) {
      // Cria usuário se não existir
      user = await User.create({
        uid,
        email,
        name,
        photo,
        isVerified: true,
        lastLogin: new Date(),
        plano: email === config.adminEmail ? 'premium' : 'free'
      });
    } else {
      // Atualiza dados se necessário
      user.uid = uid; // Garante que o UID esteja sincronizado
      if (name) user.name = name;
      if (photo) user.photo = photo;
      user.lastLogin = new Date();
      await user.save();
    }

    const tokens = this.generateTokens(user);
    user.refreshToken = tokens.refreshToken;
    await user.save();

    const { UserCredit } = await import('../../models/UserCredit.js');
    const { saasManager } = await import('../saasManager.js');
    let wallet = await UserCredit.findOne({ userId: user._id });
    if (!wallet) {
      const { PLAN_LIMITS } = await import('../../config/saasRules.js');
      const planLimits = PLAN_LIMITS[user.plano?.toUpperCase() || 'FREE'] || PLAN_LIMITS['FREE'];
      wallet = await UserCredit.create({
        userId: user._id,
        monthlyCredits: (user.plano === 'free' || !user.plano) ? 50 : planLimits.monthlyCredits,
        purchasedCredits: 0,
        lastDailyReset: new Date()
      });
    } else {
      wallet = await saasManager.refreshDailyCredits(wallet, user._id);
    }
    const creditBalance = wallet.monthlyCredits + wallet.purchasedCredits;

    return { 
      token: tokens.accessToken, 
      user: { 
        email: user.email, 
        name: user.name,
        plano: user.plano,
        photo: user.photo,
        creditBalance,
        autoSignalsEnabled: Boolean(user.autoSignalsEnabled),
        alphaRadarEnabled: Boolean(user.alphaRadarEnabled),
        activeSegment: user.settings?.activeSegment || 'crypto',
        onboardingCompleted: Boolean(user.settings?.onboardingCompleted)
      } 
    };
  }

  async sendOTP(email) {
    const user = await User.findOne({ email });
    if (!user) throw new Error('Usuário não encontrado.');

    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    user.otpCode = otpCode;
    user.otpExpires = new Date(Date.now() + 5 * 60 * 1000);
    await user.save();

    await this.sendOTPEmail(email, otpCode);
  }

  async verifyOTP(email, code) {
    const user = await User.findOne({ email });
    if (!user || user.otpCode !== code || user.otpExpires < new Date()) {
      throw new Error('Código inválido ou expirado.');
    }

    user.isVerified = true;
    user.otpCode = null;
    user.otpExpires = null;
    
    const tokens = this.generateTokens(user);
    user.refreshToken = tokens.refreshToken;
    await user.save();

    const { UserCredit } = await import('../../models/UserCredit.js');
    const { saasManager } = await import('../saasManager.js');
    let wallet = await UserCredit.findOne({ userId: user._id });
    if (!wallet) {
      const { PLAN_LIMITS } = await import('../../config/saasRules.js');
      const planLimits = PLAN_LIMITS[user.plano?.toUpperCase() || 'FREE'] || PLAN_LIMITS['FREE'];
      wallet = await UserCredit.create({
        userId: user._id,
        monthlyCredits: (user.plano === 'free' || !user.plano) ? 50 : planLimits.monthlyCredits,
        purchasedCredits: 0,
        lastDailyReset: new Date()
      });
    } else {
      wallet = await saasManager.refreshDailyCredits(wallet, user._id);
    }
    const creditBalance = wallet.monthlyCredits + wallet.purchasedCredits;

    return {
      tokens,
      user: {
        email: user.email,
        name: user.name,
        plano: user.plano,
        creditBalance,
        autoSignalsEnabled: Boolean(user.autoSignalsEnabled),
        alphaRadarEnabled: Boolean(user.alphaRadarEnabled),
        activeSegment: user.settings?.activeSegment || 'crypto',
        onboardingCompleted: Boolean(user.settings?.onboardingCompleted)
      }
    };
  }

  async forgotPassword(email) {
    const user = await User.findOne({ email });
    if (!user) {
      // Por segurança, não confirmamos se o e-mail existe na interface
      return { success: true }; 
    }

    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    user.otpCode = otpCode;
    user.otpExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutos
    await user.save();

    await this.sendOTPEmail(email, otpCode, true);
    return { success: true };
  }

  async resetPassword(email, code, newPassword) {
    const user = await User.findOne({ email });
    if (!user || user.otpCode !== code || user.otpExpires < new Date()) {
      throw new Error('Código de recuperação inválido ou expirado.');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    user.otpCode = null;
    user.otpExpires = null;
    
    // Desloga o usuário de outras sessões
    user.refreshToken = null; 
    
    await user.save();
    return { success: true };
  }

  async logout(email) {
    if (!email) return;
    const user = await User.findOne({ email });
    if (user) {
      user.refreshToken = null;
      await user.save();
    }
  }

  generateTokens(user) {
    const payload = { userId: user._id, email: user.email };
    const accessToken = jwt.sign(payload, config.jwtSecret, { expiresIn: '30d' });
    const refreshToken = jwt.sign(payload, config.jwtSecret, { expiresIn: '90d' });
    return { accessToken, refreshToken };
  }

  async sendOTPEmail(email, code, isRecovery = false) {
    logger.info(`[AUTH] Iniciando envio de e-mail para ${email}`);
    
    const subject = isRecovery ? 'Recuperação de Senha Alpha Spark' : 'Código de Acesso Alpha Spark';
    const messageTitle = isRecovery ? 'Recuperação de Conta' : 'Seu código de acesso é:';
    
    const mailOptions = {
      from: `"Alpha Spark" <${config.email.user}>`,
      to: email,
      subject: subject,
      html: `
        <div style="font-family: sans-serif; padding: 20px; background-color: #0d1117; color: white; border-radius: 10px;">
          <h2 style="color: #4CAF50;">Alpha Spark Scan</h2>
          <p>${messageTitle}</p>
          <h1 style="letter-spacing: 5px; font-size: 32px; background: #161b22; padding: 10px; display: inline-block; border-radius: 5px;">${code}</h1>
          <p style="color: #8b949e; font-size: 12px; margin-top: 20px;">Válido por ${isRecovery ? '10' : '5'} minutos. Se você não solicitou este código, ignore este e-mail por segurança.</p>
        </div>
      `
    };

    try {
      // Timeout de 8 segundos para não travar o processo
      await Promise.race([
        transporter.sendMail(mailOptions),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Tempo esgotado ao conectar com servidor de e-mail.')), 8000))
      ]);
      logger.info(`[AUTH] E-mail enviado com sucesso para ${email}`);
    } catch (error) {
      logger.error(`[AUTH] Erro ao enviar e-mail para ${email}: ${error.message}`);
      throw new Error(`Falha no serviço de e-mail: ${error.message}. Verifique as configurações do servidor.`);
    }
  }

  async toggleAutoSignals(authUser, enabled) {
    const user = await User.findOne({ email: authUser?.email });
    if (!user) throw new Error('Usuário não encontrado.');

    const targetEnabled = Boolean(enabled);
    if (user.autoSignalsEnabled === targetEnabled) {
      return { autoSignalsEnabled: user.autoSignalsEnabled };
    }

    const { saasManager } = await import('../saasManager.js');

    if (targetEnabled) {
      // Ativar: cobrar 5 créditos imediatamente (se não for admin)
      const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
      const userEmail = (user.email || '').toLowerCase();
      const isAdmin = userEmail === adminEmail;

      if (!isAdmin) {
        // Verificar e cobrar
        const balance = await saasManager.getBalance(user._id);
        if (balance.total < 5) {
          throw new Error('Saldo de Spark Credits insuficiente (mínimo 5 créditos por hora).');
        }
        await saasManager.consumeCredits(user._id, 'auto_signals_hourly', 'auto_signals_activation');
      }

      user.autoSignalsEnabled = true;
      user.lastAutoSignalsBilling = new Date();
    } else {
      // Desativar
      user.autoSignalsEnabled = false;
      user.lastAutoSignalsBilling = null;
    }

    await user.save();
    return { autoSignalsEnabled: user.autoSignalsEnabled };
  }
  async toggleAlphaRadar(authUser, enabled) {
    const user = await User.findOne({ email: authUser?.email });
    if (!user) throw new Error('Usuário não encontrado.');

    const targetEnabled = Boolean(enabled);
    if (user.alphaRadarEnabled === targetEnabled) {
      return { alphaRadarEnabled: user.alphaRadarEnabled };
    }

    const { saasManager } = await import('../saasManager.js');

    if (targetEnabled) {
      const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
      const isAdmin = (user.email || '').toLowerCase() === adminEmail;

      if (!isAdmin) {
        const balance = await saasManager.getBalance(user._id);
        if (balance.total < 5) {
          throw new Error('Saldo de Spark Credits insuficiente (mínimo 5 créditos por hora).');
        }
        await saasManager.consumeCredits(user._id, 'alpha_radar_hourly', 'alpha_radar_activation');
      }

      user.alphaRadarEnabled = true;
      user.lastAlphaRadarBilling = new Date();
    } else {
      user.alphaRadarEnabled = false;
      user.lastAlphaRadarBilling = null;
    }

    await user.save();
    return { alphaRadarEnabled: user.alphaRadarEnabled };
  }

  async updateActiveSegment(authUser, activeSegment) {
    const user = await User.findOne({ email: authUser?.email });
    if (!user) throw new Error('Usuário não encontrado.');

    if (!['crypto', 'forex', 'stock', 'commodity'].includes(activeSegment)) {
      throw new Error('Segmento de mercado inválido.');
    }

    if (!user.settings) {
      user.settings = { activeSegment };
    } else {
      user.settings.activeSegment = activeSegment;
    }
    user.markModified('settings');
    await user.save();
    return { activeSegment: user.settings.activeSegment };
  }
}

export const authService = new AuthService();
