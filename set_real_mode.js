import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

async function setRealMode() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    const Settings = mongoose.connection.collection('settings');
    await Settings.updateOne(
      { key: 'trading_mode' },
      { $set: { value: 'REAL', updatedAt: new Date() } },
      { upsert: true }
    );
    console.log('🚀 BEBEL ATUALIZADA PARA: MODO REAL (EXECUÇÃO NA EXCHANGE)');
    process.exit(0);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}

setRealMode();
