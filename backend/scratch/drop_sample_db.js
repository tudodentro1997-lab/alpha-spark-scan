import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;

async function run() {
  console.log('🔌 Conectando ao MongoDB...');
  try {
    await mongoose.connect(mongoUri);
    console.log('✅ Conectado com sucesso. Removendo banco sample_mflix...');
    
    // Conecta e apaga o banco de exemplo
    const db = mongoose.connection.useDb('sample_mflix');
    await db.dropDatabase();
    console.log('✅ Banco de dados sample_mflix removido com sucesso do Atlas!');
  } catch (err) {
    console.error('❌ Erro ao remover banco de dados:', err);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

run();
