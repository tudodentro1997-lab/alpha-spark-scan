/**
 * Backend Formatting Utilities
 */

/**
 * Formats a numeric price to a string with appropriate decimal places
 * and currency symbol.
 */
export const getPricePrecision = (price) => {
  const absolute = Math.abs(Number(price));
  if (!Number.isFinite(absolute) || absolute === 0) return 2;
  if (absolute >= 1000) return 2;
  if (absolute >= 1) return 4;
  const leadingDecimalZeros = Math.max(0, Math.floor(-Math.log10(absolute)));
  return Math.min(12, Math.max(6, leadingDecimalZeros + 4));
};

export const formatRawPrice = (price, precision = null) => {
  if (typeof price !== 'number' || !Number.isFinite(price)) return '0.00';
  return price.toFixed(precision ?? getPricePrecision(price));
};

export const formatPrice = (price, currency = '$', precision = null) => {
  if (typeof price !== 'number' || !Number.isFinite(price)) return `${currency}0.00`;
  
  if (precision !== null) {
    return `${currency}${price.toFixed(precision)}`;
  }

  return `${currency}${formatRawPrice(price)}`;
};

/**
 * Formats a short price for logs and signals
 */
export const fp = (price, precision = null) => formatPrice(price, '$', precision);

export default {
  getPricePrecision,
  formatRawPrice,
  formatPrice,
  fp
};
