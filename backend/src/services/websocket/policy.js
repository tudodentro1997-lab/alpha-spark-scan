const integer = (value, fallback, min, max) => {
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : fallback;
};

export function websocketLimits(env = process.env) {
  return { maxPayload: 16 * 1024,
    maxConnections: integer(env.WS_MAX_CONNECTIONS, 128, 1, 1024),
    maxConnectionsPerUser: integer(env.WS_MAX_CONNECTIONS_PER_USER, 4, 1, 16),
    maxChannels: 32, maxMessagesPerMinute: 60, maxPendingMessages: 64, maxBufferedBytes: 1024 * 1024 };
}

export function allowedChannel(channel) {
  return typeof channel === 'string' && (channel === 'scans' || channel === 'whales' || /^price:[A-Z0-9/_.:-]{1,32}$/.test(channel));
}

export function originAllowed(origin, config) {
  if (!origin) return true; // Native clients still need authorization for protected data.
  if (!config.isProduction && config.allowedOrigin === '*') return true;
  const origins = String(config.allowedOrigin && config.allowedOrigin !== '*' ? config.allowedOrigin : config.corsOrigin || '')
    .split(',').map(value => value.trim()).filter(Boolean);
  return origins.includes(origin);
}

export function broadcastAccess(type, channel) {
  if (['SCAN_UPDATE', 'SCAN_RESULT', 'SCAN_COMPLETE'].includes(type)) return 'admin';
  if (channel === 'whales' && /^(?:whale:[a-z-]+|WHALE_[A-Z_]+)$/.test(type)) return 'user';
  if (type === 'PRICE_UPDATE' && typeof channel === 'string' && channel.startsWith('price:')) return 'public';
  if (type === 'MARKET_OVERVIEW_UPDATE' && !channel) return 'public';
  return null;
}

export function projectMessage(type, data) {
  return type === 'PRICE_UPDATE' ? { exchange: data?.exchange, symbol: data?.symbol, price: data?.price } : data;
}

export function scanCommand(data = {}) {
  const input = data?.options || data;
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('INVALID_SCAN_COMMAND');
  const options = {};
  const enums = { market: ['spot', 'futures', 'forex', 'stock', 'commodity'], mode: ['safe', 'aggressive'], scanScope: ['rotation', 'fast_discovery', 'global', 'focused'] };
  for (const [key, values] of Object.entries(enums)) {
    if (input[key] !== undefined) {
      if (!values.includes(input[key])) throw new Error('INVALID_SCAN_COMMAND');
      options[key] = input[key];
    }
  }
  if (input.executeNexus !== undefined && typeof input.executeNexus !== 'boolean') throw new Error('INVALID_SCAN_COMMAND');
  options.executeNexus = input.executeNexus === true;
  return { options };
}
