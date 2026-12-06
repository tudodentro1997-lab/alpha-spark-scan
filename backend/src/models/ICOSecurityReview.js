import mongoose from 'mongoose';

// Review requests are evidence submissions, not a determination of safety.
const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  fingerprint: { type: String, required: true },
  actorId: { type: String, required: true },
  projectKey: { type: String, required: true, index: true },
  alertId: { type: String, required: true },
  alertObservedAt: { type: String, required: true },
  evidenceHash: { type: String, required: true },
  evidenceText: { type: String },
  reason: { type: String, required: true },
  status: { type: String, enum: ['PENDING_REVIEW'], required: true },
  submittedAt: { type: Date, required: true },
}, { versionKey: false });

export const ICOSecurityReview = mongoose.model('ICOSecurityReview', schema);
