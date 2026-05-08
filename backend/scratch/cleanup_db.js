import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

async function cleanup() {
  await mongoose.connect(process.env.MONGO_URI);
  const collection = mongoose.connection.collection('tradehistories');
  
  console.log('Listando índices atuais...');
  const indexes = await collection.indexes();
  console.log(indexes);

  try {
    console.log('Tentando remover índice tradeId_1...');
    await collection.dropIndex('tradeId_1');
    console.log('Índice tradeId_1 removido com sucesso.');
  } catch (e) {
    console.warn('Índice tradeId_1 não encontrado ou já removido.');
  }

  // Opcional: Remover todos os trades manuais antigos que estão poluindo o histórico
  console.log('Removendo trades manuais sem botTradeId...');
  const res = await collection.deleteMany({ botTradeId: { $exists: false } });
  console.log(`Removidos ${res.deletedCount} registros manuais.`);

  process.exit(0);
}
cleanup();
