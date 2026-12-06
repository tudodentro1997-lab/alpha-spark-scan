import mongoose from 'mongoose';

// The built-in _id unique index arbitrates contenders; no TTL can reopen an uncertain order.
const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  recordType: { type: String, enum: ['LOCK', 'ORDER'], required: true },
  state: { type: String, required: true },
  owner: String,
  clientOrderId: String,
  fingerprint: String,
  kind: String,
  orderId: String
}, {
  collection: 'execution_reservations', timestamps: true,
  autoCreate: false, autoIndex: false, bufferCommands: false,
  writeConcern: { w: 'majority', j: true, wtimeout: 10000 }
});
export const ExecutionReservation = mongoose.models.ExecutionReservation || mongoose.model('ExecutionReservation', schema);
