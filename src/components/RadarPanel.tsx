import React, { useEffect, useState } from 'react';
import { Radar, X, Zap, Clock, ShieldCheck, TrendingUp, TrendingDown, Target, AlertTriangle, RefreshCw } from 'lucide-react';
import { getApiBaseUrl } from '@/lib/exchange-hub-api';
import { Button } from './ui/button';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

interface RadarAsset {
  _id: string;
  symbol: string;
  base: string;
  signal: 'LONG' | 'SHORT' | 'NO_TRADE';
  reason: string;
  score100: number;
  alphaScore: number;
  expiresAt: string;
  createdAt: string;
  data?: {
    radarMinScore?: number;
    alphaEntryScore?: number;
  };
}

interface RadarPanelProps {
  onAnalyzeAsset?: (symbol: string) => void;
}

export const RadarPanel = ({ onAnalyzeAsset }: RadarPanelProps) => {
  const [radarAssets, setRadarAssets] = useState<RadarAsset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchRadar = async () => {
    try {
      setError(null);
      const res = await fetch(`${getApiBaseUrl()}/radar`, {
        headers: { 'Bypass-Tunnel-Reminder': 'true' }
      });
      const text = await res.text();

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const payload = JSON.parse(text);
      setRadarAssets(sortRadarAssets(normalizeRadarPayload(payload)));
      setLastUpdated(new Date());
    } catch (err) {
      console.error("Erro ao buscar radar:", err);
      setError(err instanceof Error ? err.message : "Erro ao buscar Alpha Radar.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRadar();
    const interval = setInterval(fetchRadar, 15000); // Atualiza a cada 15s
    return () => clearInterval(interval);
  }, []);

  const handleCancel = async (symbol: string) => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/radar/${encodeURIComponent(symbol)}`, {
        method: 'DELETE'
      });
      if (res.ok) {
        toast.success(`Monitoramento de ${symbol} cancelado.`);
        setRadarAssets(prev => prev.filter(a => a.symbol !== symbol));
      }
    } catch (err) {
      toast.error("Erro ao cancelar monitoramento.");
    }
  };

  const handleAnalyze = (asset: RadarAsset) => {
    const symbol = asset.base || asset.symbol.split('/')[0] || asset.symbol;
    if (!symbol || !onAnalyzeAsset) return;
    onAnalyzeAsset(symbol);
  };

  if (isLoading && radarAssets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4">
        <Radar size={48} className="text-primary animate-pulse" />
        <p className="text-white/40 font-black uppercase tracking-widest text-[10px]">Iniciando Motor de Monitoramento...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header Informativo */}
      <div className="glass-premium p-6 md:p-10 flex flex-col md:flex-row items-center gap-6 md:gap-10 border-primary/20 bg-primary/5 relative overflow-hidden">
        <div className="absolute top-0 right-0 p-4 opacity-5">
           <Radar size={120} />
        </div>
        <div className="w-16 h-16 rounded-2xl bg-primary/20 flex items-center justify-center shrink-0">
          <ShieldCheck size={32} className="text-primary" />
        </div>
        <div className="space-y-2 text-center md:text-left">
          <h2 className="text-xl md:text-2xl font-black uppercase italic tracking-tighter">Alpha Proactive Radar</h2>
          <p className="text-white/60 text-xs md:text-sm max-w-2xl leading-relaxed">
            Aqui o robô monitora em <span className="text-primary font-bold">ciclos rápidos (3 min)</span> os ativos que já possuem padrão gráfico, mas aguardam confluência matemática. Se o Score Alpha bater o alvo, o Nexus executa na hora.
          </p>
          <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 pt-2">
            <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[9px] font-black uppercase tracking-widest text-white/50">
              {radarAssets.length}/10 monitorados
            </span>
            {lastUpdated && (
              <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[9px] font-black uppercase tracking-widest text-white/50">
                Atualizado {lastUpdated.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
            <Button
              onClick={fetchRadar}
              variant="ghost"
              size="sm"
              className="h-7 px-3 rounded-full text-[9px] font-black uppercase tracking-widest text-primary hover:text-black hover:bg-primary"
            >
              <RefreshCw size={12} className="mr-1.5" />
              Atualizar
            </Button>
          </div>
        </div>
      </div>

      {error ? (
        <div className="glass-premium p-8 text-center space-y-3 border-destructive/20 bg-destructive/5">
          <AlertTriangle size={24} className="text-destructive mx-auto" />
          <p className="text-destructive font-black uppercase tracking-widest text-[10px]">Falha ao carregar Alpha Radar</p>
          <p className="text-white/50 text-xs">{error}</p>
        </div>
      ) : radarAssets.length === 0 ? (
        <div className="glass-premium p-20 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mx-auto mb-2">
            <Target size={24} className="text-white/20" />
          </div>
          <p className="text-white/40 font-black uppercase tracking-widest text-[10px]">Nenhum ativo promissor detectado no radar global no momento.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {radarAssets.map((asset) => (
            <div
              key={asset._id}
              role="button"
              tabIndex={0}
              aria-label={`Analisar grafico de ${asset.base || asset.symbol.split('/')[0] || asset.symbol}`}
              onClick={() => handleAnalyze(asset)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  handleAnalyze(asset);
                }
              }}
              className="glass-premium p-6 border-white/5 hover:border-primary/30 transition-all group relative cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/70"
            >
              {/* Radar Animation Pulse */}
              <div className="absolute top-4 right-4 flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full bg-primary animate-ping" />
                <span className="text-[9px] font-black text-primary uppercase tracking-widest">Tracking</span>
              </div>

              <div className="flex items-center gap-4 mb-6">
                 <div className={cn(
                   "w-12 h-12 rounded-xl flex items-center justify-center font-black text-xs shadow-lg",
                   asset.signal === 'LONG' ? "bg-success/20 text-success border border-success/30" : "bg-destructive/20 text-destructive border border-destructive/30"
                 )}>
                   {asset.signal === 'LONG' ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
                 </div>
                 <div>
                   <div className="flex items-center gap-2">
                      <h4 className="text-lg font-black text-white">{asset.symbol.split('/')[0]}</h4>
                      <span className="text-[10px] font-bold text-white/30 uppercase tracking-widest">USDT</span>
                   </div>
                   <div className="flex items-center gap-2 text-[10px] font-bold text-white/40">
                      <Clock size={10} />
                      Monitorando há {Math.floor((Date.now() - new Date(asset.createdAt).getTime()) / 60000)} min
                   </div>
                 </div>
              </div>

              <div className="space-y-4 mb-6">
                <div className="space-y-1.5">
                   <div className="flex justify-between text-[9px] font-black uppercase tracking-widest text-white/40">
                      <span>Confiança Atual</span>
                      <span className="text-white">{asset.score100}%</span>
                   </div>
                   <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden">
                      <div 
                        className={cn("h-full transition-all duration-1000", asset.signal === 'LONG' ? "bg-success" : "bg-destructive")}
                        style={{ width: `${asset.score100}%` }}
                      />
                   </div>
                </div>

                <div className="bg-white/5 rounded-xl p-4 border border-white/5">
                  <div className="flex items-center gap-2 mb-2">
                    <AlertTriangle size={12} className="text-amber-500" />
                    <span className="text-[9px] font-black text-amber-500 uppercase">Motivo do Radar</span>
                  </div>
                  <p className="text-[11px] text-white/70 italic leading-tight">
                    {asset.reason}
                  </p>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <Button 
                  onClick={(event) => {
                    event.stopPropagation();
                    handleCancel(asset.symbol);
                  }}
                  variant="outline" 
                  className="flex-1 border-white/10 text-white/40 hover:text-white hover:bg-destructive/10 hover:border-destructive/20 h-10 text-[10px] font-black uppercase tracking-widest rounded-xl"
                >
                  <X size={14} className="mr-2" />
                  Cancelar
                </Button>
                <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shadow-inner">
                  <Zap size={16} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

function normalizeRadarPayload(payload: unknown): RadarAsset[] {
  if (Array.isArray(payload)) return payload as RadarAsset[];
  if (payload && typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record.data)) return record.data as RadarAsset[];
    if (Array.isArray(record.assets)) return record.assets as RadarAsset[];
    if (Array.isArray(record.value)) return record.value as RadarAsset[];
  }
  return [];
}

function sortRadarAssets(assets: RadarAsset[]): RadarAsset[] {
  return [...assets].sort((a, b) => (b.score100 || 0) - (a.score100 || 0));
}
