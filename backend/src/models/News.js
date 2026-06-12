import mongoose from 'mongoose';

const sourceConfirmationSchema = new mongoose.Schema({
  sourceName: { type: String, default: '' },
  source: { type: String, default: '' },
  url: { type: String, default: '' },
  publishedAt: { type: Date, default: null },
}, { _id: false });

const newsSchema = new mongoose.Schema({
  id: { type: String, index: true },
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  url: { type: String, default: '' },
  canonicalUrl: { type: String, index: true, sparse: true },

  titleOriginal: { type: String, default: '' },
  titlePtBr: { type: String, default: '' },
  summaryOriginal: { type: String, default: '' },
  summaryPtBr: { type: String, default: '' },

  source: { type: String, default: '', index: true },
  sourceName: { type: String, default: '' },
  sourceHomepage: { type: String, default: '' },
  sourceTier: { type: String, default: 'tier2' },
  sourceUrl: { type: String, default: '' },

  publishedAt: { type: Date, default: null, index: true },
  fetchedAt: { type: Date, default: Date.now },
  languageOriginal: { type: String, default: 'en' },

  relatedAssets: [{ type: String }],
  category: { type: String, default: 'Geral' },
  sentiment: { type: String, enum: ['BULLISH', 'BEARISH', 'NEUTRAL'], default: 'NEUTRAL' },
  impactScore: { type: Number, default: 0 },
  impactLevel: { type: String, default: 'LOW' },
  impactCategory: { type: String, default: 'Geral' },
  confirmationStatus: { type: String, default: 'single_source', index: true },
  confidenceScore: { type: Number, default: 0 },
  confirmedBy: [sourceConfirmationSchema],
  riskFlags: [{ type: String }],

  isTranslated: { type: Boolean, default: false },
  isAiSummarized: { type: Boolean, default: true },
  isMock: { type: Boolean, default: false },
}, { timestamps: true });

newsSchema.index({ canonicalUrl: 1 }, { unique: true, sparse: true });
newsSchema.index({ publishedAt: -1, confidenceScore: -1 });
newsSchema.index({ relatedAssets: 1, publishedAt: -1 });

export const News = mongoose.models.News || mongoose.model('News', newsSchema);
