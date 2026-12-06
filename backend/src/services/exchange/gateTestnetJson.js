// Gate returns some identifiers as int64 JSON numbers. Preserve their exact digits.
export function parseGateTestnetJson(text) {
  return JSON.parse(text, (_key,value,context) => {
    if(typeof value==='number' && Number.isInteger(value) && !Number.isSafeInteger(value)) {
      if(typeof context?.source!=='string' || !/^-?(?:0|[1-9]\d*)$/.test(context.source)) throw new Error('TESTNET_UNSAFE_NUMBER');
      return context.source;
    }
    return value;
  });
}
