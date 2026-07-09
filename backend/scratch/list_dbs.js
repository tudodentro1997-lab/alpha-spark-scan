import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;

async function run() {
  try {
    await mongoose.connect(mongoUri);
    const adminDb = mongoose.connection.db.admin();
    const result = await adminDb.listDatabases();
    console.log('--- Databases on Cluster ---');
    console.log(JSON.stringify(result, null, 2));
  } catch (err) {
    console.error('Error listing databases:', err);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

run();
