import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomInt, randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { User } from '../../models/User.js';
import { config } from '../../config/env.js';
import logger from '../../utils/logger.js';
import { CreditTransaction } from '../../models/CreditTransaction.js';
import { FEATURE_COSTS, PLAN_LIMITS } from '../../config/saasRules.js';
import { sanitizeUser, sanitizeTransaction } from '../../utils/sanitizers.js';
import { firebaseSessionIsCurrent } from '../../utils/authSession.js';

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: config.email.user,
    pass: config.email.pass
  },
  connectionTimeout: 8000,
  greetingTimeout: 8000,
  socketTimeout: 8000
});

// Existing user documents may not yet have these version fields.
const versionMatch = (field, version) => version === 0
  ? { $or: [{ [field]: 0 }, { [field]: { $exists: false } }] }
  : { [field]: version };

class AuthService {
  async getProfile(authUser) {
    const user = await User.findOne({ email: authUser?.email });
    if (!user) throw new Error('Usuario nao encontrado.');

    const { saasManager } = await import('../saasManager.js');
    const balance = await saasManager.getBalance(user._id);

    return {
      id: user._id,
      isAdmin: Boolean(authUser?.isAdmin),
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
    const otpCode = randomInt(100000, 1000000).toString();
    const otpExpires = new Date(Date.now() + 5 * 60 * 1000);

    await User.create({
      uid: `email:${normalizedEmail}`,
      email: normalizedEmail,
      password: hashedPassword,
      name,
      otpCode,
      otpExpires,
      otpPurpose: 'verify',
      otpVersion: 1,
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
      const otpCode = await this.issueOTP(user, 'verify', 5 * 60 * 1000);
      if (!otpCode) throw new Error('Não foi possível iniciar a verificação. Tente novamente.');
      await this.sendOTPEmail(email, otpCode);
      return { requireOTP: true };
    }

    // Se já verificado, faz login direto sem pedir e-mail
    const tokens = this.generateTokens(user);
    const signedInUser = await User.findOneAndUpdate({
      _id: user._id,
      password: user.password,
      isVerified: true,
      $and: [versionMatch('tokenVersion', user.tokenVersion || 0)]
    }, { $set: { refreshToken: tokens.refreshToken, lastLogin: new Date() } }, { new: true });
    if (!signedInUser) throw new Error('Credenciais inválidas.');

    const { saasManager } = await import('../saasManager.js');
    let wallet = await saasManager.getOrCreateWallet(signedInUser._id, signedInUser.plano);
    const balance = await saasManager.getBalance(signedInUser._id);
    const creditBalance = balance.total;

    return { 
      token: tokens.accessToken, 
      refreshToken: tokens.refreshToken,
      user: sanitizeUser(signedInUser, { creditBalance })
    };
  }

  async googleLogin(uid, email, name, photo, idToken) {
    // SECURITY: idToken é OBRIGATÓRIO. Sem ele, qualquer pessoa pode forjar identidade via Postman.
    if (!idToken) {
      throw new Error('Credenciais inválidas.');
    }

    let verifiedUid = uid;
    let verifiedEmail = String(email || '').trim().toLowerCase();
    let verifiedName = name;
    let verifiedPhoto = photo || null;
    let verifiedClaims;

    // Se o Firebase estiver inicializado, validamos estritamente usando o SDK
    const admin = (await import('firebase-admin')).default;
    const firebaseReady = admin.apps && admin.apps.length > 0;

    if (firebaseReady) {
      try {
        const decodedToken = await admin.auth().verifyIdToken(idToken, true);
        verifiedClaims = decodedToken;
        verifiedUid = decodedToken.uid;
        verifiedEmail = String(decodedToken.email || '').trim().toLowerCase();
        verifiedName = decodedToken.name || decodedToken.email;
        verifiedPhoto = decodedToken.picture || null;

        if (!decodedToken.uid || decodedToken.email_verified !== true) {
          throw new Error('Credenciais inválidas: e-mail não verificado pelo Google.');
        }
      } catch (e) {
        logger.warn('[SECURITY] Google ID token rejected.');
        if (['auth/internal-error', 'app/invalid-credential', 'app/network-error', 'auth/insufficient-permission'].includes(e.code)) {
          const error = new Error('Serviço de autenticação Google indisponível.');
          error.code = 'AUTH_PROVIDER_UNAVAILABLE';
          throw error;
        }
        throw new Error('Credenciais inválidas.');
      }
    } else {
      const error = new Error('Serviço de autenticação Google indisponível.');
      error.code = 'AUTH_PROVIDER_UNAVAILABLE';
      throw error;
    }

    if (!verifiedEmail) {
      throw new Error('Credenciais inválidas: e-mail não disponível no token.');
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
      if (!firebaseSessionIsCurrent(user, verifiedClaims)) {
        throw new Error('Entre novamente com Google para confirmar uma nova sessao.');
      }
      // SECURITY: Não sobrescrever o uid de usuário existente sem checar se ele coincide
      if (user.uid && user.uid !== verifiedUid) {
        logger.warn('[SECURITY] Google identity conflicts with an existing account.');
        throw new Error('Credenciais inválidas.');
      }
      
      user.uid = verifiedUid; // Sincroniza se estiver vazio
      if (verifiedName) user.name = verifiedName;
      if (verifiedPhoto) user.photo = verifiedPhoto;
      user.lastLogin = new Date();
      await user.save();
    }

    const tokens = this.generateTokens(user);
    const signedInUser = await User.findOneAndUpdate({
      _id: user._id,
      uid: verifiedUid,
      $and: [versionMatch('tokenVersion', user.tokenVersion || 0)]
    }, { $set: { refreshToken: tokens.refreshToken } }, { new: true });
    if (!signedInUser) throw new Error('Entre novamente com Google para confirmar uma nova sessao.');

    const { saasManager } = await import('../saasManager.js');
    let wallet = await saasManager.getOrCreateWallet(signedInUser._id, signedInUser.plano);
    const balance = await saasManager.getBalance(signedInUser._id);
    const creditBalance = balance.total;

    return { 
      token: tokens.accessToken, 
      refreshToken: tokens.refreshToken,
      user: sanitizeUser(signedInUser, { creditBalance })
    };
  }

  async issueOTP(snapshot, purpose, durationMs) {
    const otpCode = randomInt(100000, 1000000).toString();
    const version = snapshot.tokenVersion === undefined ? 0 : snapshot.tokenVersion;
    const otpVersion = snapshot.otpVersion === undefined ? 0 : snapshot.otpVersion;
    // Do not replace a code or revive a session after its state changed since the read.
    const updated = await User.findOneAndUpdate({
      _id: snapshot._id, email: snapshot.email,
      otpCode: snapshot.otpCode ?? null, otpPurpose: snapshot.otpPurpose ?? null,
      otpExpires: snapshot.otpExpires ?? null,
      $and: [versionMatch('tokenVersion', version), versionMatch('otpVersion', otpVersion)]
    }, { $set: { otpCode, otpPurpose: purpose, otpExpires: new Date(Date.now() + durationMs) }, $inc: { otpVersion: 1 } }, { new: true });
    return updated ? otpCode : null;
  }

  async sendOTP(email) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    // SECURITY: Nunca revelar se o e-mail existe.
    if (!user) return;

    const otpCode = await this.issueOTP(user, 'verify', 5 * 60 * 1000);
    if (otpCode) await this.sendOTPEmail(email, otpCode);
  }

  async verifyOTP(email, code) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const snapshot = await User.findOne({ email: normalizedEmail });
    if (!snapshot || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
      throw new Error('Código inválido ou expirado.');
    }
    const version = snapshot.tokenVersion === undefined ? 0 : snapshot.tokenVersion;
    const otpVersion = snapshot.otpVersion === undefined ? 0 : snapshot.otpVersion;
    const tokens = this.generateTokens(snapshot);
    // Consume the code and persist the corresponding refresh token atomically.
    // A concurrent logout/reset invalidates the snapshot before it can sign in.
    const user = await User.findOneAndUpdate({
      _id: snapshot._id, email: normalizedEmail, otpCode: code,
      otpPurpose: 'verify', otpExpires: { $gt: new Date() },
      $and: [versionMatch('tokenVersion', version), versionMatch('otpVersion', otpVersion)]
    }, { $set: { isVerified: true, otpCode: null, otpExpires: null, otpPurpose: null, refreshToken: tokens.refreshToken },
      $inc: { otpVersion: 1 } }, { new: true });
    if (!user) throw new Error('Código inválido ou expirado.');

    const { saasManager } = await import('../saasManager.js');
    let wallet = await saasManager.getOrCreateWallet(user._id, user.plano);
    const balance = await saasManager.getBalance(user._id);
    const creditBalance = balance.total;

    return {
      tokens,
      user: sanitizeUser(user, { creditBalance })
    };
  }

  async forgotPassword(email) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      // Por segurança, não confirmamos se o e-mail existe na interface
      return { success: true }; 
    }

    const otpCode = await this.issueOTP(user, 'recovery', 10 * 60 * 1000);
    if (otpCode) await this.sendOTPEmail(email, otpCode, true);
    return { success: true };
  }

  async resetPassword(email, code, newPassword) {
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
      throw new Error('Código de recuperação inválido ou expirado.');
    }
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    // Password, session revocation and OTP consumption are one atomic write.
    const user = await User.findOneAndUpdate({
      email: normalizedEmail, otpCode: code, otpPurpose: 'recovery', otpExpires: { $gt: new Date() }
    }, { $set: { password: hashedPassword, isVerified: true, otpCode: null, otpExpires: null,
      otpPurpose: null, refreshToken: null, sessionRevokedAt: new Date() }, $inc: { tokenVersion: 1, otpVersion: 1 } }, { new: true });
    if (!user) throw new Error('Código de recuperação inválido ou expirado.');
    return { success: true };
  }

  async logout(email) {
    if (!email) return;
    await User.findOneAndUpdate({ email }, {
      $set: { refreshToken: null, sessionRevokedAt: new Date(), otpCode: null, otpExpires: null, otpPurpose: null },
      $inc: { tokenVersion: 1, otpVersion: 1 }
    });
  }

  generateTokens(user) {
    const payload = { 
      userId: user._id, 
      email: user.email,
      tokenVersion: user.tokenVersion !== undefined ? user.tokenVersion : 0
    };
    // SECURITY: Expiração reduzida — 7 dias para access, 30 dias para refresh.
    const accessToken = jwt.sign({ ...payload, tokenUse: 'access' }, config.jwtSecret, { expiresIn: '7d', jwtid: randomUUID() });
    const refreshToken = jwt.sign({ ...payload, tokenUse: 'refresh' }, config.jwtSecret, { expiresIn: '30d', jwtid: randomUUID() });
    return { accessToken, refreshToken };
  }

  async sendOTPEmail(email, code, isRecovery = false) {
    logger.info('[AUTH] Sending verification e-mail.');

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
      await transporter.sendMail(mailOptions);
      logger.info('[AUTH] Verification e-mail accepted by SMTP.');
    } catch (error) {
      logger.warn('[AUTH] Verification e-mail delivery failed.');
      const unavailable = new Error('Serviço de e-mail temporariamente indisponível. Tente novamente em instantes.');
      unavailable.code = 'AUTH_EMAIL_UNAVAILABLE';
      throw unavailable;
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

  async refreshTokens(refreshToken) {
    if (!refreshToken) {
      const error = new Error('Refresh token é obrigatório.');
      error.code = 'AUTH_INVALID';
      throw error;
    }

    try {
      const decoded = jwt.verify(refreshToken, config.jwtSecret);
      if (decoded.tokenUse && decoded.tokenUse !== 'refresh') throw new Error('Refresh token inválido.');
      
      const user = await User.findById(decoded.userId);
      if (!user || user.refreshToken !== refreshToken) {
        throw new Error('Refresh token inválido ou revogado.');
      }

      // Valida tokenVersion
      const expectedVersion = user.tokenVersion || 0;
      const decodedVersion = decoded.tokenVersion || 0;
      if (decodedVersion !== expectedVersion) {
        throw new Error('Versão do token inconsistente.');
      }

      // Gera novos tokens
      const tokens = this.generateTokens(user);
      const rotatedUser = await User.findOneAndUpdate({
        _id: user._id,
        refreshToken,
        $and: [versionMatch('tokenVersion', expectedVersion)]
      }, { $set: { refreshToken: tokens.refreshToken } }, { new: true });
      if (!rotatedUser) throw new Error('Refresh token inválido ou revogado.');

      const adminEmail = (process.env.ADMIN_EMAIL || 'admin@alphaspark.com').toLowerCase();
      const isAdmin = (rotatedUser.email || '').toLowerCase() === adminEmail;

      return {
        accessToken: tokens.accessToken,
        refreshToken: tokens.refreshToken,
        user: {
          id: rotatedUser._id,
          email: rotatedUser.email,
          name: rotatedUser.name,
          plano: rotatedUser.plano,
          isAdmin
        }
      };
    } catch (err) {
      // A database outage is not evidence of a revoked session.
      if (!['JsonWebTokenError', 'TokenExpiredError', 'NotBeforeError'].includes(err.name)
        && !/Refresh token|Versão do token/.test(err.message)) throw err;
      logger.warn('[AUTH] Session renewal rejected.');
      const error = new Error('Não foi possível renovar a sessão. Faça login novamente.');
      error.code = 'AUTH_INVALID';
      throw error;
    }
  }
}

export const authService = new AuthService();
