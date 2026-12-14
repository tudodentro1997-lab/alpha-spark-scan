import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import Datastore from 'nedb-promises';
import path from 'path';
import mongoose from 'mongoose';
import { sendSuccess, sendError } from './response.js';
import { logger } from './logger.js';


const router = express.Router();

// === CONFIGURAÇÃO DO BANCO DE DADOS (HÍBRIDO) ===
let db;
const MONGODB_URI = process.env.MONGODB_URI;

if (MONGODB_URI) {
    logger.info('🚀 Iniciando conexão com MongoDB Atlas...');
    mongoose.connect(MONGODB_URI, {
        serverSelectionTimeoutMS: 5000,
    })
        .then(() => logger.info('✅ [DATABASE] Conectado ao MongoDB Atlas com sucesso.'))
        .catch(err => {
            logger.error('❌ [DATABASE] ERRO CRÍTICO NA CONEXÃO MONGODB:', err.message);
            
            if (err.message.includes('alert number 80') || err.message.includes('ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR')) {
                logger.warn('⚠️ ALERTA DE SEGURANÇA: IP BLOQUEADO PELO MONGO ATLAS');
                logger.warn('AÇÃO NECESSÁRIA: No MongoDB Atlas, vá em "Network Access" e adicione "0.0.0.0/0".');
            }
        });
    
    const userSchema = new mongoose.Schema({
        email: { type: String, required: true, unique: true },
        password: { type: String },
        name: { type: String },
        photo: { type: String },
        isVerified: { type: Boolean, default: false },
        otpCode: { type: String },
        otpExpires: { type: Number },
        googleId: { type: String },
        createdAt: { type: Date, default: Date.now }
    });
    
    const User = mongoose.models.User || mongoose.model('User', userSchema);
    
    db = {
        findOne: (query) => User.findOne(query).lean().exec(),
        insert: (data) => User.create(data),
        update: (query, update) => User.updateOne(query, update).exec(),
        deleteOne: (query) => User.deleteOne(query).exec()
    };
} else {
    logger.info('📂 [DATABASE] MONGODB_URI não encontrada. Usando Banco Local (NeDB)...');
    const usersDb = Datastore.create({ filename: path.join(process.cwd(), '.data/users.db'), autoload: true });
    db = {
        findOne: (query) => usersDb.findOne(query),
        insert: (data) => usersDb.insert(data),
        update: (query, update) => usersDb.update(query, update),
        deleteOne: (query) => usersDb.remove(query)
    };
}

// === CONFIGURAÇÕES DE SEGURANÇA ===
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 characters.');
}

let transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.GMAIL_USER,
        pass: process.env.GMAIL_PASS
    }
});

const sendOTPEmail = async (email, code) => {
    logger.info(`[AUTH] Tentando enviar e-mail para ${email}...`);
    const mailOptions = {
        from: `"Alpha Spark Scan" <${process.env.GMAIL_USER || 'noreply@alphaspark.com'}>`,
        to: email,
        subject: 'Seu Código de Acesso Alpha Spark',
        html: `
            <div style="font-family: Arial, sans-serif; background-color: #0d1117; color: white; padding: 40px; border-radius: 10px; border: 1px solid #30363d;">
                <h2 style="color: #4CAF50; text-align: center;">Alpha Spark Scan</h2>
                <p style="text-align: center; font-size: 16px;">Olá! Use o código abaixo para validar seu acesso:</p>
                <div style="font-size: 36px; font-weight: bold; letter-spacing: 8px; background: #1f2937; padding: 20px; text-align: center; border-radius: 8px; margin: 30px 0; color: #4CAF50; border: 1px solid #4CAF50;">
                    ${code}
                </div>
                <p style="text-align: center; color: #888;">Este código expira em 5 minutos.</p>
                <hr style="border: 0; border-top: 1px solid #30363d; margin: 30px 0;">
                <p style="text-align: center; font-size: 12px; color: #555;">Se você não solicitou este acesso, por favor ignore este e-mail.</p>
            </div>
        `
    };
    return transporter.sendMail(mailOptions);
};

router.post('/register', async (req, res) => {
    const { email, password, name } = req.body;
    try {
        const existingUser = await db.findOne({ email });
        if (existingUser) return sendError(res, new Error('E-mail já cadastrado.'), 400);

        const hashedPassword = await bcrypt.hash(password, 10);
        const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
        const otpExpires = Date.now() + 5 * 60 * 1000;

        await db.insert({
            email,
            password: hashedPassword,
            name,
            isVerified: false,
            otpCode,
            otpExpires,
            createdAt: new Date()
        });

        await sendOTPEmail(email, otpCode);
        sendSuccess(res, { message: 'Código enviado! Verifique seu e-mail.' });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/send-code', async (req, res) => {
    const { email } = req.body;
    try {
        const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
        const otpExpires = Date.now() + 5 * 60 * 1000;

        await db.update({ email }, { $set: { otpCode, otpExpires } });

        await sendOTPEmail(email, otpCode);
        logger.info(`[AUTH] Código OTP enviado para ${email}: ${otpCode}`);

        sendSuccess(res, { message: 'Código enviado com sucesso!' });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/verify-code', async (req, res) => {
    const { email, code } = req.body;
    try {
        const user = await db.findOne({ email });
        if (!user) return sendError(res, new Error('Usuário não encontrado.'), 404);

        if (user.otpCode !== code || Date.now() > user.otpExpires) {
            return sendError(res, new Error('Código inválido ou expirado.'), 400);
        }

        await db.update({ email }, { $set: { isVerified: true, otpCode: null, otpExpires: null } });

        const token = jwt.sign({ userId: user._id || user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
        sendSuccess(res, { token, user: { email: user.email, name: user.name } });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/login', async (req, res) => {
    const { email, password } = req.body;
    logger.info(`[AUTH] Tentativa de login recebida para: ${email}`);
    try {
        const user = await db.findOne({ email });
        if (!user) {
            logger.warn(`[AUTH] Usuário não encontrado: ${email}`);
            return sendError(res, new Error('Usuário não encontrado.'), 404);
        }

        const validPass = await bcrypt.compare(password, user.password);
        if (!validPass) {
            logger.warn(`[AUTH] Senha incorreta para: ${email}`);
            return sendError(res, new Error('Senha incorreta.'), 401);
        }

        logger.info(`[AUTH] Login (Fase 1) bem-sucedido para ${email}. Solicitando OTP.`);
        sendSuccess(res, { requireOTP: true, message: 'Insira o código enviado ao seu e-mail.' });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/google', async (req, res) => {
    const { email, name, photo } = req.body;
    logger.info(`[AUTH-GOOGLE] Login solicitado para: ${email}`);
    
    try {
        if (!email) {
            logger.warn(`[AUTH-GOOGLE] E-mail ausente no payload!`);
            return sendError(res, new Error('E-mail é obrigatório para login Google.'), 400);
        }

        let user = await db.findOne({ email });
        if (!user) {
            logger.info(`[AUTH-GOOGLE] Criando novo perfil para: ${email}`);
            user = await db.insert({ 
                email, 
                name, 
                photo, 
                isVerified: true, 
                googleId: 'google-auth', 
                createdAt: new Date() 
            });
        } else {
            if (photo && user.photo !== photo) {
                logger.info(`[AUTH-GOOGLE] Atualizando foto de perfil para: ${email}`);
                await db.update({ email }, { $set: { photo } });
            }
        }

        const token = jwt.sign(
            { userId: user._id || user.id, email: user.email }, 
            JWT_SECRET, 
            { expiresIn: '7d' }
        );
        
        logger.info(`[AUTH-GOOGLE] Login finalizado com sucesso: ${email}`);
        sendSuccess(res, { 
            token, 
            user: { 
                email: user.email, 
                name: user.name,
                photo: photo || user.photo
            } 
        });
    } catch (error) {
        sendError(res, error);
    }
});

export default router;
