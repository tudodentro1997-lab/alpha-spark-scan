/**
 * Backend Formatting Utilities
 */

/**
 * Formats a numeric price to a string with appropriate decimal places
 * and currency symbol.
 */
export const formatPrice = (price, currency = '$', precision = null) => {
  if (typeof price !== 'number') return `${currency}0.00`;
  
  if (precision !== null) {
    return `${currency}${price.toFixed(precision)}`;
  }
  
  // High precision for small prices (e.g. memecoins)
  if (price < 0.0001) return `${currency}${price.toFixed(8)}`;
  if (price < 1) return `${currency}${price.toFixed(6)}`;
  
  // Standard format for major assets
  return `${currency}${price.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
};

/**
 * Formats a short price for logs and signals
 */
export const fp = (price, precision = null) => formatPrice(price, '$', precision);

export default {
  formatPrice,
  fp
};
