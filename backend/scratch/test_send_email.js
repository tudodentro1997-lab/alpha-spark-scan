import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, '../.env');

dotenv.config({ path: envPath, override: true });

const user = process.env.GMAIL_USER ? process.env.GMAIL_USER.trim() : '';
const pass = process.env.GMAIL_PASS ? process.env.GMAIL_PASS.replace(/\s+/g, '') : '';

console.log('Testando credenciais com precisão:');
console.log('GMAIL_USER:', JSON.stringify(user), 'Tamanho:', user.length);
console.log('GMAIL_PASS (sem espaços):', JSON.stringify(pass), 'Tamanho:', pass.length);

if (!user || !pass) {
  console.error('Erro: GMAIL_USER ou GMAIL_PASS não estão configurados no .env');
  process.exit(1);
}

const transporter = nodemailer.createTransport({
  host: 'smtp.gmail.com',
  port: 587,
  secure: false, // false para usar STARTTLS na porta 587
  auth: {
    user: user,
    pass: pass
  },
  tls: {
    rejectUnauthorized: false
  }
});

const mailOptions = {
  from: `"Alpha Spark Test" <${user}>`,
  to: user, // envia para si mesmo para testar
  subject: 'Teste de Envio de Email Alpha Spark',
  text: 'Este é um email de teste de envio do Alpha Spark Scan. Se você recebeu isso, o Nodemailer está funcionando perfeitamente!'
};

console.log('Tentando enviar e-mail...');
transporter.sendMail(mailOptions, (error, info) => {
  if (error) {
    console.error('❌ Erro ao enviar e-mail:', error);
  } else {
    console.log('✅ E-mail enviado com sucesso!');
    console.log('Resposta do servidor:', info.response);
  }
});
