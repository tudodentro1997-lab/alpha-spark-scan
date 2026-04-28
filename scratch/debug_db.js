import mongoose from 'mongoose';
import dotenv from 'dotenv';

dotenv.config();

async function debugDB() {
  try {
    const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
    await mongoose.connect(uri);
    console.log('Connected to:', mongoose.connection.name);
    
    const collections = await mongoose.connection.db.listCollections().toArray();
    console.log('Collections:', collections.map(c => c.name));
    
    for (const col of collections) {
      const count = await mongoose.connection.db.collection(col.name).countDocuments();
      console.log(`Collection ${col.name}: ${count} documents`);
      if (count > 0) {
        const docs = await mongoose.connection.db.collection(col.name).find().sort({_id: -1}).limit(5).toArray();
        console.log(`Latest docs in ${col.name}:`, JSON.stringify(docs, null, 2));
      }
    }
    
    await mongoose.disconnect();
  } catch (err) {
    console.error('Error:', err.message);
  }
}

debugDB();
