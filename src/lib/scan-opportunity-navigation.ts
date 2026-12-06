import type { CryptoAsset } from './crypto-data';

type ScanOpportunityNavigationOptions = {
  activeTab: string;
  isMobile: boolean;
  setSelectedAsset: (asset: CryptoAsset) => void;
  setActiveTab: (tab: string) => void;
};

export function openScanOpportunity(
  asset: CryptoAsset,
  { activeTab, isMobile, setSelectedAsset, setActiveTab }: ScanOpportunityNavigationOptions,
): string | null {
  setSelectedAsset(asset);
  if (!isMobile) return null;
  setActiveTab('manual-analysis');
  return activeTab;
}
