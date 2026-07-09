import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { User } from '../../models/User.js';
import { config } from '../../config/env.js';
import logger from '../../utils/logger.js';
import { CreditTransaction } from '../../models/CreditTransaction.js';
import { FEATURE_COSTS, PLAN_LIMITS } from '../../config/saasRules.js';
import { sanitizeUser, sanitizeTransaction } from '../../utils/sanitizers.js';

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
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail) throw new Error('E-mail obrigatorio.');

    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      // SECURITY: Nunca revelar se o e-mail já existe. Resposta idêntica ao caso de sucesso.
      logger.warn(`[AUTH] Tentativa de registro com e-mail já existente: ${normalizedEmail}`);
      return { silentDuplicate: true };
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpires = new Date(Date.now() + 5 * 60 * 1000);

    await User.create({
      uid: `email:${normalizedEmail}`,
      email: normalizedEmail,
      password: hashedPassword,
      name,
      otpCode,
      otpExpires,
      isVerified: false
    });

    await this.sendOTPEmail(normalizedEmail, otpCode);
    return { silentDuplicate: false };
  }

  async login(email, password) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    // SECURITY: Mensagens genéricas para impedir enumeração de e-mails.
    if (!user) throw new Error('Credenciais inválidas.');
    if (!user.password) throw new Error('Credenciais inválidas.');

    const validPass = await bcrypt.compare(password, user.password);
    if (!validPass) throw new Error('Credenciais inválidas.');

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
        monthlyCredits: (user.plano === 'free' || !user.plano) ? 65 : planLimits.monthlyCredits,
        purchasedCredits: 0,
        lastDailyReset: new Date()
      });
    } else {
      wallet = await saasManager.refreshDailyCredits(wallet, user._id);
    }
    const creditBalance = wallet.monthlyCredits + wallet.purchasedCredits;

    return { 
      token: tokens.accessToken, 
      user: sanitizeUser(user, { creditBalance })
    };
  }

  async googleLogin(uid, email, name, photo, idToken) {
    // SECURITY: idToken é OBRIGATÓRIO. Sem ele, qualquer pessoa pode forjar identidade via Postman.
    if (!idToken) {
      throw new Error('Credenciais inválidas.');
    }

    let decodedToken;
    try {
      const admin = (await import('firebase-admin')).default;
      if (!admin.apps || admin.apps.length === 0) {
        logger.error('[SECURITY] firebase-admin não inicializado. Login Google rejeitado.');
        throw new Error('Serviço de autenticação indisponível.');
      }
      decodedToken = await admin.auth().verifyIdToken(idToken);
    } catch (e) {
      logger.error(`[SECURITY] Falha ao verificar ID Token do Google: ${e.message}`);
      throw new Error('Credenciais inválidas.');
    }

    // Usar dados do decodedToken como única fonte de verdade
    const verifiedUid = decodedToken.uid;
    const verifiedEmail = String(decodedToken.email || '').trim().toLowerCase();
    const verifiedName = decodedToken.name || decodedToken.email;
    const verifiedPhoto = decodedToken.picture || null;

    if (!verifiedEmail) {
      throw new Error('Credenciais inválidas: e-mail não disponível no token.');
    }

    // Validar email_verified === true, se essa informação estiver disponível no token
    if (decodedToken.email_verified === false) {
      throw new Error('Credenciais inválidas: e-mail não verificado pelo Google.');
    }

    let user = await User.findOne({ email: verifiedEmail });
    
    if (!user) {
      // Cria usuário se não existir
      user = await User.create({
        uid: verifiedUid,
        email: verifiedEmail,
        name: verifiedName,
        photo: verifiedPhoto,
        isVerified: true,
        lastLogin: new Date(),
        plano: verifiedEmail === (config.adminEmail || '').toLowerCase() ? 'premium' : 'free'
      });
    } else {
      // SECURITY: Não sobrescrever o uid de usuário existente sem checar se ele coincide
      if (user.uid && user.uid !== verifiedUid) {
        logger.error(`[SECURITY] Conflito de UID para ${verifiedEmail}. UID atual: ${user.uid}, Recebido: ${verifiedUid}`);
        throw new Error('Credenciais inválidas.');
      }
      
      user.uid = verifiedUid; // Sincroniza se estiver vazio
      if (verifiedName) user.name = verifiedName;
      if (verifiedPhoto) user.photo = verifiedPhoto;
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
        monthlyCredits: (user.plano === 'free' || !user.plano) ? 65 : planLimits.monthlyCredits,
        purchasedCredits: 0,
        lastDailyReset: new Date()
      });
    } else {
      wallet = await saasManager.refreshDailyCredits(wallet, user._id);
    }
    const creditBalance = wallet.monthlyCredits + wallet.purchasedCredits;

    return { 
      token: tokens.accessToken, 
      user: sanitizeUser(user, { creditBalance })
    };
  }

  async sendOTP(email) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    // SECURITY: Nunca revelar se o e-mail existe.
    if (!user) return;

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
        monthlyCredits: (user.plano === 'free' || !user.plano) ? 65 : planLimits.monthlyCredits,
        purchasedCredits: 0,
        lastDailyReset: new Date()
      });
    } else {
      wallet = await saasManager.refreshDailyCredits(wallet, user._id);
    }
    const creditBalance = wallet.monthlyCredits + wallet.purchasedCredits;

    return {
      tokens,
      user: sanitizeUser(user, { creditBalance })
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
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    
    await user.save();
    return { success: true };
  }

  async logout(email) {
    if (!email) return;
    const user = await User.findOne({ email });
    if (user) {
      user.refreshToken = null;
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      await user.save();
    }
  }

  generateTokens(user) {
    const payload = { 
      userId: user._id, 
      email: user.email,
      tokenVersion: user.tokenVersion !== undefined ? user.tokenVersion : 0
    };
    // SECURITY: Expiração reduzida — 7 dias para access, 30 dias para refresh.
    const accessToken = jwt.sign(payload, config.jwtSecret, { expiresIn: '7d' });
    const refreshToken = jwt.sign(payload, config.jwtSecret, { expiresIn: '30d' });
    return { accessToken, refreshToken };
  }

  async sendOTPEmail(email, code, isRecovery = false) {
    logger.info(`[AUTH] Iniciando envio de e-mail para ${email}`);
    
    const subject = isRecovery ? 'Recuperação de Senha Nexus' : 'Código de Acesso Nexus';
    const messageTitle = isRecovery ? 'Recuperação de Conta' : 'Seu código de acesso é:';
    
    const mailOptions = {
      from: `"Nexus" <${config.email.user}>`,
      to: email,
      subject: subject,
      html: `
        <div style="font-family: sans-serif; padding: 20px; background-color: #0d1117; color: white; border-radius: 10px;">
          <h2 style="color: #4CAF50;">Nexus</h2>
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
      const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
      const userEmail = (user.email || '').toLowerCase();
      const isAdmin = userEmail === adminEmail;

      if (!isAdmin) {
        const rawPlan = String(user.plano || 'free').toLowerCase();
        if (rawPlan === 'free') {
          throw new Error('Sinais automáticos exigem plano PLUS ou PRO.');
        }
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

    if (!['all', 'crypto', 'forex', 'stock', 'commodity'].includes(activeSegment)) {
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
