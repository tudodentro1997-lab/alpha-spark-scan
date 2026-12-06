const ICONS: Record<string, string> = {
  BTC: '/brand/crypto-icons/btc.svg',
  ETH: '/brand/crypto-icons/eth.svg',
  SOL: '/brand/crypto-icons/sol.svg',
  BNB: '/brand/crypto-icons/bnb.svg',
  ADA: '/brand/crypto-icons/ada.svg',
  LINK: '/brand/crypto-icons/link.svg',
};

export function scanAssetIcon(symbol: string): string | null {
  const match = symbol.trim().toUpperCase().match(/^(BTC|ETH|SOL|BNB|ADA|LINK)(?:\/USDT(?::USDT)?|USDT)?$/);
  return match ? ICONS[match[1]] : null;
}
