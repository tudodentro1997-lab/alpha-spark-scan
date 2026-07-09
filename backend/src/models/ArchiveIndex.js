import mongoose from 'mongoose';

const archiveIndexSchema = new mongoose.Schema({
  collectionName: { type: String, required: true, index: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  recordCount: { type: Number, required: true },
  fileName: { type: String, required: true }, // e.g. "androsintelligentcandles_2026-07-09.jsonl.gz"
  fileSize: { type: Number, required: true }, // bytes
  sha256: { type: String, required: true },
  storageType: { type: String, enum: ['LOCAL', 'SUPABASE', 'REMOTE'], default: 'LOCAL' },
}, { timestamps: true });

archiveIndexSchema.index({ collectionName: 1, startDate: 1, endDate: 1 });

export const ArchiveIndex = mongoose.models.ArchiveIndex 
  || mongoose.model('ArchiveIndex', archiveIndexSchema);
