import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import Datastore from 'nedb-promises';
import path from 'path';

const router = express.Router();
const usersDb = Datastore.create({ filename: path.join(process.cwd(), '.data/users.db'), autoload: true });

// Configuração do JWT (use uma string aleatória em produção)
const JWT_SECRET = 'alpha-spark-secret-key-2024';

// Configuração do Nodemailer (Usando Ethereal para testes - mude para Gmail/SendGrid depois)
// Se quiser testar com e-mail real, me peça para mudar para Gmail.
let transporter = nodemailer.createTransport({
    host: 'smtp.ethereal.email',
    port: 587,
    secure: false,
    auth: {
        user: 'reynold.bartell@ethereal.email', // Conta de teste gerada
        pass: '6S6Z4CjQzT3H7X5NnB'
    }
});

/**
 * Envia código OTP por e-mail
 */
const sendOTPEmail = async (email, code) => {
    const mailOptions = {
        from: '"Alpha Spark Scan" <no-reply@alphaspark.com>',
        to: email,
        subject: 'Seu Código de Acesso Alpha Spark',
        html: `
            <div style="font-family: Arial, sans-serif; background-color: #0d1117; color: white; padding: 20px; border-radius: 10px;">
                <h2 style="color: #4CAF50;">Alpha Spark Scan</h2>
                <p>Use o código abaixo para validar seu acesso:</p>
                <div style="font-size: 32px; font-weight: bold; letter-spacing: 5px; background: #1f2937; padding: 10px; text-align: center; border-radius: 5px; margin: 20px 0;">
                    ${code}
                </div>
                <p>Este código expira em 5 minutos.</p>
                <hr style="border: 0; border-top: 1px solid #333;">
                <small>Se você não solicitou este código, ignore este e-mail.</small>
            </div>
        `
    };
    return transporter.sendMail(mailOptions);
};

/**
 * 📝 Registro de Usuário
 */
router.post('/register', async (req, res) => {
    const { email, password, name } = req.body;
    try {
        const existingUser = await usersDb.findOne({ email });
        if (existingUser) return res.status(400).json({ error: 'E-mail já cadastrado.' });

        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = await usersDb.insert({
            email,
            password: hashedPassword,
            name,
            isVerified: false,
            createdAt: new Date()
        });

        res.json({ success: true, message: 'Conta criada! Verifique seu e-mail.' });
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

        await usersDb.update({ email }, { $set: { otpCode, otpExpires } });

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
        const user = await usersDb.findOne({ email });
        if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });

        if (user.otpCode !== code || Date.now() > user.otpExpires) {
            return res.status(400).json({ error: 'Código inválido ou expirado.' });
        }

        // Limpa o código após uso e marca como verificado
        await usersDb.update({ email }, { $set: { isVerified: true, otpCode: null, otpExpires: null } });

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
    try {
        const user = await usersDb.findOne({ email });
        if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });

        const validPass = await bcrypt.compare(password, user.password);
        if (!validPass) return res.status(401).json({ error: 'Senha incorreta.' });

        // Em vez de logar direto, manda o código OTP
        res.json({ success: true, requireOTP: true, message: 'Insira o código enviado ao seu e-mail.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

/**
 * 🌐 Login via Google (Simulado - Integração Firebase no Frontend)
 */
router.post('/google', async (req, res) => {
    const { googleToken, email, name, photo } = req.body;
    try {
        let user = await usersDb.findOne({ email });
        if (!user) {
            user = await usersDb.insert({ email, name, photo, isVerified: true, googleId: 'google-auth', createdAt: new Date() });
        }

        const token = jwt.sign({ userId: user._id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
        res.json({ success: true, token, user: { email: user.email, name: user.name } });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

export default router;
