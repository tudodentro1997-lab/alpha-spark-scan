import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import Datastore from 'nedb-promises';
import path from 'path';
import mongoose from 'mongoose';

const router = express.Router();

// === CONFIGURAÇÃO DO BANCO DE DADOS (HÍBRIDO) ===
let db;
const MONGODB_URI = process.env.MONGODB_URI;

if (MONGODB_URI) {
    console.log('🚀 Iniciando conexão com MongoDB Atlas...');
    mongoose.connect(MONGODB_URI, {
        serverSelectionTimeoutMS: 5000, // 5 segundos para falhar se não conectar
    })
        .then(() => console.log('✅ [DATABASE] Conectado ao MongoDB Atlas com sucesso.'))
        .catch(err => {
            console.error('❌ [DATABASE] ERRO CRÍTICO NA CONEXÃO MONGODB:');
            console.error(err.message);
            
            if (err.message.includes('alert number 80') || err.message.includes('ERR_SSL_TLSV1_ALERT_INTERNAL_ERROR')) {
                console.error('\n' + '!'.repeat(60));
                console.error('⚠️ ALERTA DE SEGURANÇA: IP BLOQUEADO PELO MONGO ATLAS');
                console.error('O MongoDB Atlas rejeitou a conexão. O Render pode estar usando um IP novo.');
                console.error('AÇÃO NECESSÁRIA: No MongoDB Atlas, vá em "Network Access" e adicione "0.0.0.0/0".');
                console.error('!'.repeat(60) + '\n');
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
    
    // Adaptador para manter o código dos endpoints igual
    db = {
        findOne: (query) => User.findOne(query).lean().exec(),
        insert: (data) => User.create(data),
        update: (query, update) => User.updateOne(query, update).exec(),
        deleteOne: (query) => User.deleteOne(query).exec()
    };
} else {
    console.log('📂 [DATABASE] MONGODB_URI não encontrada. Usando Banco Local (NeDB)...');
    const usersDb = Datastore.create({ filename: path.join(process.cwd(), '.data/users.db'), autoload: true });
    db = {
        findOne: (query) => usersDb.findOne(query),
        insert: (data) => usersDb.insert(data),
        update: (query, update) => usersDb.update(query, update),
        deleteOne: (query) => usersDb.remove(query)
    };
}

// === CONFIGURAÇÕES DE SEGURANÇA ===
const JWT_SECRET = process.env.JWT_SECRET || 'alpha-spark-secret-key-2024';

// Configuração do Gmail (Usando variáveis de ambiente na nuvem)
let transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: process.env.GMAIL_USER || 'tudodentro1997@gmail.com',
        pass: process.env.GMAIL_PASS || 'saabebxqblqxvtra'
    }
});

/**
 * Envia código OTP por e-mail real
 */
const sendOTPEmail = async (email, code) => {
    console.log(`[AUTH] Tentando enviar e-mail para ${email}...`);
    const mailOptions = {
        from: '"Alpha Spark Scan" <tudodentro1997@gmail.com>',
        to: email,
        subject: 'Seu Código de Acesso Alpha Spark',
        // ... rest of email template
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

/**
 * 📝 Registro de Usuário + Envio de OTP
 */
router.post('/register', async (req, res) => {
    const { email, password, name } = req.body;
    try {
        const existingUser = await db.findOne({ email });
        if (existingUser) return res.status(400).json({ error: 'E-mail já cadastrado.' });

        const hashedPassword = await bcrypt.hash(password, 10);
        const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
        const otpExpires = Date.now() + 5 * 60 * 1000;

        const newUser = await db.insert({
            email,
            password: hashedPassword,
            name,
            isVerified: false,
            otpCode,
            otpExpires,
            createdAt: new Date()
        });

        await sendOTPEmail(email, otpCode);
        res.json({ success: true, message: 'Código enviado! Verifique seu e-mail.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

/**
 * 📧 Enviar Código OTP
 */
router.post('/send-code', async (req, res) => {
    const { email } = req.body;
    try {
        const otpCode = Math.floor(100000 + Math.random() * 900000).toString(); // 6 dígitos
        const otpExpires = Date.now() + 5 * 60 * 1000; // 5 minutos

        await db.update({ email }, { $set: { otpCode, otpExpires } });

        await sendOTPEmail(email, otpCode);
        console.log(`[AUTH] Código OTP enviado para ${email}: ${otpCode}`);

        res.json({ success: true, message: 'Código enviado com sucesso!' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

/**
 * 🔢 Verificar Código OTP e Fazer Login
 */
router.post('/verify-code', async (req, res) => {
    const { email, code } = req.body;
    try {
        const user = await db.findOne({ email });
        if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });

        if (user.otpCode !== code || Date.now() > user.otpExpires) {
            return res.status(400).json({ error: 'Código inválido ou expirado.' });
        }

        // Limpa o código após uso e marca como verificado
        await db.update({ email }, { $set: { isVerified: true, otpCode: null, otpExpires: null } });

        const token = jwt.sign({ userId: user._id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
        res.json({ success: true, token, user: { email: user.email, name: user.name } });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

/**
 * 🔑 Login Tradicional (Email + Senha) -> Dispara OTP
 */
router.post('/login', async (req, res) => {
    const { email, password } = req.body;
    console.log(`[AUTH] Tentativa de login recebida para: ${email}`);
    try {
        const user = await db.findOne({ email });
        if (!user) {
            console.warn(`[AUTH] Usuário não encontrado: ${email}`);
            return res.status(404).json({ error: 'Usuário não encontrado.' });
        }

        const validPass = await bcrypt.compare(password, user.password);
        if (!validPass) {
            console.warn(`[AUTH] Senha incorreta para: ${email}`);
            return res.status(401).json({ error: 'Senha incorreta.' });
        }

        console.log(`[AUTH] Login (Fase 1) bem-sucedido para ${email}. Solicitando OTP.`);
        res.json({ success: true, requireOTP: true, message: 'Insira o código enviado ao seu e-mail.' });
    } catch (error) {
        console.error(`[AUTH] Erro no login de ${email}:`, error.message);
        res.status(500).json({ error: error.message });
    }
});

/**
 * 🌐 Login via Google (Simulado - Integração Firebase no Frontend)
 */
router.post('/google', async (req, res) => {
    const { email, name, photo } = req.body;
    console.log(`[AUTH-GOOGLE] Login solicitado para: ${email}`);
    console.log(`[AUTH-GOOGLE] Payload recebido:`, { email, name, photo: photo ? 'Possui foto' : 'Sem foto' });
    
    try {
        if (!email) {
            console.warn(`[AUTH-GOOGLE] E-mail ausente no payload!`);
            return res.status(400).json({ error: 'E-mail é obrigatório para login Google.' });
        }

        let user = await db.findOne({ email });
        if (!user) {
            console.log(`[AUTH-GOOGLE] Criando novo perfil para: ${email}`);
            user = await db.insert({ 
                email, 
                name, 
                photo, 
                isVerified: true, 
                googleId: 'google-auth', 
                createdAt: new Date() 
            });
        } else {
            // Atualiza a foto se ela mudou ou não existia
            if (photo && user.photo !== photo) {
                console.log(`[AUTH-GOOGLE] Atualizando foto de perfil para: ${email}`);
                await db.update({ email }, { $set: { photo } });
            }
        }

        const token = jwt.sign(
            { userId: user._id || user.id, email: user.email }, 
            JWT_SECRET, 
            { expiresIn: '7d' }
        );
        
        console.log(`[AUTH-GOOGLE] Login finalizado com sucesso: ${email}`);
        res.json({ 
            success: true, 
            token, 
            user: { 
                email: user.email, 
                name: user.name,
                photo: photo || user.photo
            } 
        });
    } catch (error) {
        console.error(`[AUTH-GOOGLE] FALHA NO LOGIN:`, error.message);
        res.status(500).json({ error: 'Erro interno ao processar login Google.' });
    }
});

export default router;
