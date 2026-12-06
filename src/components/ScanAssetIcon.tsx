import { useState } from 'react';
import { scanAssetIcon } from '@/lib/scan-asset-icons';

export function ScanAssetIcon({ symbol, className }: { symbol: string; className: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const src = scanAssetIcon(symbol);
  return <span className={className}>
    {src && src !== failedSrc ? <img src={src} alt="" onError={() => setFailedSrc(src)} /> : symbol.trim().slice(0, 1)}
  </span>;
}
