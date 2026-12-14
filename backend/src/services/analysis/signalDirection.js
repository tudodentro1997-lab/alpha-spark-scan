export function normalizeTechnicalDirection(value) {
  const direction = String(value || '').toUpperCase();
  return direction === 'LONG' || direction === 'SHORT' ? direction : 'NO_TRADE';
}
