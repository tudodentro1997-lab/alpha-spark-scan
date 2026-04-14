import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { User } from '../../models/User.js';
import { config } from '../../config/env.js';
import logger from '../../utils/logger.js';

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: config.email.user,
    pass: config.email.pass
  }
});

class AuthService {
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

    const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    user.otpCode = otpCode;
    user.otpExpires = new Date(Date.now() + 5 * 60 * 1000);
    await user.save();

    await this.sendOTPEmail(email, otpCode);
    return { requireOTP: true };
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

    return { tokens, user: { email: user.email, name: user.name } };
  }

  generateTokens(user) {
    const payload = { userId: user._id, email: user.email };
    const accessToken = jwt.sign(payload, config.jwtSecret, { expiresIn: '1h' });
    const refreshToken = jwt.sign(payload, config.jwtSecret, { expiresIn: '7d' });
    return { accessToken, refreshToken };
  }

  async sendOTPEmail(email, code) {
    logger.info(`[AUTH] Enviando OTP para ${email}`);
    const mailOptions = {
      from: `"Alpha Spark" <${config.email.user}>`,
      to: email,
      subject: 'Código de Acesso Alpha Spark',
      html: `<h2>Código: ${code}</h2><p>Válido por 5 minutos.</p>`
    };
    return transporter.sendMail(mailOptions);
  }
}

export const authService = new AuthService();
