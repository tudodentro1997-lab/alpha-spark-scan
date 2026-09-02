/**
 * Funções centralizadas de sanitização de respostas.
 *
 * Nunca retornar: password, hash, otpCode, otpExpires, refreshToken,
 * subscriptionId, __v, ou campos internos do Mongoose.
 */

/**
 * Sanitiza um documento de usuário para resposta da API.
 * @param {Object} userDoc - Documento Mongoose ou objeto plano do User.
 * @param {Object} [extras] - Campos extras opcionais (creditBalance, etc.)
 * @returns {Object} Objeto seguro para o frontend.
 */
export function sanitizeUser(userDoc, extras = {}) {
  if (!userDoc) return null;

  const doc = userDoc.toObject ? userDoc.toObject() : userDoc;

  return {
    id: doc._id || doc.id,
    email: doc.email,
    name: doc.name,
    photo: doc.photo || null,
    plano: doc.plano || 'free',
    autoSignalsEnabled: Boolean(doc.autoSignalsEnabled),
    alphaRadarEnabled: Boolean(doc.alphaRadarEnabled),
    activeSegment: doc.settings?.activeSegment || 'crypto',
    onboardingCompleted: Boolean(doc.settings?.onboardingCompleted),
    ...extras
  };
}

/**
 * Sanitiza um documento de transação de crédito.
 * @param {Object} txDoc - Documento Mongoose ou objeto plano.
 * @returns {Object} Objeto seguro para o frontend.
 */
export function sanitizeTransaction(txDoc) {
  if (!txDoc) return null;

  const doc = txDoc.toObject ? txDoc.toObject() : txDoc;

  return {
    id: doc._id || doc.id,
    type: doc.type,
    amount: doc.amount,
    featureUsed: doc.featureUsed || null,
    createdAt: doc.createdAt
  };
}
