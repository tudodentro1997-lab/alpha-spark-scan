
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve('backend/.env') });

const emailUser = process.env.GMAIL_USER || '';
const isHotmail = emailUser.includes('hotmail') || emailUser.includes('outlook') || emailUser.includes('live');

const transporter = nodemailer.createTransport({
  service: isHotmail ? 'hotmail' : 'gmail',
  auth: {
    user: emailUser,
    pass: process.env.GMAIL_PASS
  }
});

async function testEmail() {
  console.log('Tentando enviar e-mail para:', process.env.GMAIL_USER);
  try {
    const info = await transporter.sendMail({
      from: `"Alpha Spark Test" <${process.env.GMAIL_USER}>`,
      to: process.env.GMAIL_USER,
      subject: 'Teste de Conexão',
      text: 'Se você recebeu isso, o nodemailer está funcionando.'
    });
    console.log('E-mail enviado com sucesso:', info.messageId);
  } catch (error) {
    console.error('Erro ao enviar e-mail:', error);
  }
}

testEmail();
