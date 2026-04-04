import { useState } from "react";
import { type CryptoAsset, formatCurrency, getSignalColor } from "@/lib/crypto-data";
import { SignalBadge } from "./SignalBadge";
import { RiskIndicator } from "./RiskIndicator";
import { Sparkline } from "./Sparkline";
import {
  ChevronDown,
  ChevronUp,
  Target,
  Shield,
  BarChart3,
  Activity,
  Info,
  Crosshair,
  MessageSquareText,
} from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  ResponsiveContainer,
  Area,
  AreaChart,
  BarChart,
  Bar,
  CartesianGrid,
  ComposedChart,
  ReferenceLine,
} from "recharts";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

interface CoinDetailViewProps {
  asset: CryptoAsset;
  onBack: () => void;
}

export function CoinDetailView({ asset, onBack }: CoinDetailViewProps) {
  const [expandedSection, setExpandedSection] = useState<string | null>("indicators");

  const chartData = asset.sparklineData.map((price, i) => ({
    time: `${i}h`,
    price,
    volume: Math.random() * 100 + 50,
    ema14: price * (1 + (Math.random() - 0.5) * 0.01),
    ema50: price * (1 + (Math.random() - 0.48) * 0.015),
  }));

  const rsiData = asset.sparklineData.map((_, i) => ({
    time: `${i}h`,
    rsi: Math.max(20, Math.min(80, asset.rsi + (Math.random() - 0.5) * 20)),
  }));

  const toggleSection = (section: string) => {
    setExpandedSection(expandedSection === section ? null : section);
  };

  return (
    <div className="space-y-6">
      {/* Back button */}
      <button
        onClick={onBack}
        className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
      >
        ← Voltar à varredura
      </button>

      {/* Header with consolidated result */}
      <div className="glass-card p-6 glow-primary">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 mb-2">
              <h2 className="text-3xl font-bold text-foreground">{asset.symbol}</h2>
              <span className="text-lg text-muted-foreground">{asset.name}</span>
              <SignalBadge signal={asset.signal} size="lg" />
            </div>
            <p className="text-4xl font-bold number-mono text-foreground mb-2">
              {formatCurrency(asset.price)}
            </p>
            <div className={`flex items-center gap-2 text-sm ${asset.change24h >= 0 ? "text-success" : "text-destructive"}`}>
              <span className="number-mono">{asset.change24h >= 0 ? "+" : ""}{asset.change24h.toFixed(2)}%</span>
              <span className="text-muted-foreground">24h</span>
              <span className="text-muted-foreground">•</span>
              <span className="gradient-text-primary font-semibold number-mono">↑{asset.potentialMove}% potencial</span>
            </div>
          </div>
          <div className="md:text-right">
            <RiskIndicator level={asset.riskLevel} />
            <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
              <span className="text-muted-foreground">Vol. 24h</span>
              <span className="number-mono text-foreground">{formatCurrency(asset.volume24h)}</span>
              <span className="text-muted-foreground">Market Cap</span>
              <span className="number-mono text-foreground">{formatCurrency(asset.marketCap)}</span>
            </div>
          </div>
        </div>

        <div className="mt-4 p-4 rounded-lg bg-secondary/50">
          <p className="text-sm font-medium text-foreground mb-1">📊 Motivo do Sinal</p>
          <p className="text-sm text-muted-foreground leading-relaxed">{asset.signalReason}</p>
        </div>

        {/* Chart Analysis Description */}
        {asset.chartAnalysis && (
          <div className="mt-3 p-4 rounded-lg bg-primary/5 border border-primary/20">
            <p className="text-sm font-medium text-foreground mb-1 flex items-center gap-2">
              <MessageSquareText size={16} className="text-primary" />
              Leitura do Gráfico
            </p>
            <p className="text-sm text-muted-foreground leading-relaxed">{asset.chartAnalysis}</p>
          </div>
        )}

        {/* Entry & Exit Points */}
        {asset.entryPrice && (
          <div className="mt-3 p-4 rounded-lg bg-accent/5 border border-accent/20">
            <p className="text-sm font-medium text-foreground mb-3 flex items-center gap-2">
              <Crosshair size={16} className="text-accent" />
              Pontos de Entrada & Saída
            </p>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div className="p-2 rounded bg-primary/10 text-center">
                <p className="text-xs text-muted-foreground mb-1">Entrada</p>
                <p className="text-sm font-bold number-mono text-primary">{formatCurrency(asset.entryPrice)}</p>
              </div>
              <div className="p-2 rounded bg-success/10 text-center">
                <p className="text-xs text-muted-foreground mb-1">TP 1</p>
                <p className="text-sm font-bold number-mono text-success">{formatCurrency(asset.takeProfit1!)}</p>
              </div>
              <div className="p-2 rounded bg-success/10 text-center">
                <p className="text-xs text-muted-foreground mb-1">TP 2</p>
                <p className="text-sm font-bold number-mono text-success">{formatCurrency(asset.takeProfit2!)}</p>
              </div>
              <div className="p-2 rounded bg-success/10 text-center">
                <p className="text-xs text-muted-foreground mb-1">TP 3</p>
                <p className="text-sm font-bold number-mono text-success">{formatCurrency(asset.takeProfit3!)}</p>
              </div>
              <div className="p-2 rounded bg-destructive/10 text-center">
                <p className="text-xs text-muted-foreground mb-1">Stop Loss</p>
                <p className="text-sm font-bold number-mono text-destructive">{formatCurrency(asset.stopLoss!)}</p>
              </div>
            </div>
          </div>
        )}

        {/* Timeframe consensus */}
        <div className="mt-4 flex items-center gap-3 flex-wrap">
          <span className="text-xs text-muted-foreground">Consenso:</span>
          {[
            { label: "Semanal", value: asset.timeframeConsensus.weekly, weight: "50%" },
            { label: "Diário", value: asset.timeframeConsensus.daily, weight: "30%" },
            { label: "4h", value: asset.timeframeConsensus.h4, weight: "15%" },
            { label: "1h", value: asset.timeframeConsensus.h1, weight: "5%" },
          ].map((tf) => (
            <div key={tf.label} className="flex items-center gap-1.5">
              <span className="text-xs text-muted-foreground">{tf.label} ({tf.weight}):</span>
              <SignalBadge signal={tf.value} size="sm" />
            </div>
          ))}
        </div>
      </div>

      {/* Chart section */}
      <div className="glass-card p-6">
        <h3 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
          <BarChart3 size={20} className="text-primary" />
          Gráfico de Preço + EMAs
        </h3>
        <ResponsiveContainer width="100%" height={300}>
          <ComposedChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(220, 20%, 18%)" />
            <XAxis dataKey="time" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 11 }} />
            <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 11 }} domain={["auto", "auto"]} />
            <RechartsTooltip
              contentStyle={{
                background: "hsl(220, 35%, 10%)",
                border: "1px solid hsl(220, 20%, 18%)",
                borderRadius: "8px",
                color: "hsl(210, 40%, 96%)",
              }}
            />
            <Area type="monotone" dataKey="price" stroke="hsl(217, 91%, 60%)" fill="hsl(217, 91%, 60%)" fillOpacity={0.1} strokeWidth={2} />
            <Line type="monotone" dataKey="ema14" stroke="hsl(142, 76%, 45%)" dot={false} strokeWidth={1} strokeDasharray="4 2" />
            <Line type="monotone" dataKey="ema50" stroke="hsl(38, 92%, 50%)" dot={false} strokeWidth={1} strokeDasharray="4 2" />
            <Bar dataKey="volume" fill="hsl(217, 91%, 60%)" fillOpacity={0.2} yAxisId="right" />
            <YAxis yAxisId="right" orientation="right" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 11 }} />
          </ComposedChart>
        </ResponsiveContainer>

        {/* RSI mini chart */}
        <div className="mt-4">
          <h4 className="text-sm font-medium text-muted-foreground mb-2">RSI (14)</h4>
          <ResponsiveContainer width="100%" height={100}>
            <AreaChart data={rsiData}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(220, 20%, 18%)" />
              <YAxis domain={[0, 100]} tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} ticks={[30, 50, 70]} />
              <ReferenceLine y={70} stroke="hsl(0, 84%, 60%)" strokeDasharray="3 3" strokeOpacity={0.5} />
              <ReferenceLine y={30} stroke="hsl(142, 76%, 45%)" strokeDasharray="3 3" strokeOpacity={0.5} />
              <Area type="monotone" dataKey="rsi" stroke="hsl(187, 94%, 43%)" fill="hsl(187, 94%, 43%)" fillOpacity={0.1} strokeWidth={1.5} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Expandable sections */}
      {/* Indicators */}
      <CollapsibleSection
        title="Indicadores Técnicos"
        icon={<Activity size={18} className="text-primary" />}
        isOpen={expandedSection === "indicators"}
        onToggle={() => toggleSection("indicators")}
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {asset.indicators.map((ind) => (
            <div key={ind.name} className="flex items-start gap-3 p-3 rounded-lg bg-secondary/30">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-sm font-medium text-foreground">{ind.name}</span>
                  <Tooltip>
                    <TooltipTrigger>
                      <Info size={14} className="text-muted-foreground" />
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs">
                      <p className="text-xs">{ind.description}</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
                <p className="text-xs text-muted-foreground">{ind.value}</p>
              </div>
              <SignalBadge signal={ind.signal} size="sm" />
            </div>
          ))}
        </div>
      </CollapsibleSection>

      {/* Patterns */}
      <CollapsibleSection
        title="Padrões Gráficos Detectados"
        icon={<Target size={18} className="text-accent" />}
        isOpen={expandedSection === "patterns"}
        onToggle={() => toggleSection("patterns")}
      >
        <div className="space-y-3">
          {asset.patterns.map((pattern) => (
            <div key={pattern.name} className="p-4 rounded-lg bg-secondary/30">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-foreground">{pattern.name}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                    {pattern.type === "reversal" ? "Reversão" : "Continuação"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Confiança: {pattern.confidence}%</span>
                  <SignalBadge signal={pattern.direction} size="sm" />
                </div>
              </div>
              <p className="text-sm text-muted-foreground">{pattern.description}</p>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      {/* Supports & Resistances */}
      <CollapsibleSection
        title="Suportes & Resistências"
        icon={<Shield size={18} className="text-warning" />}
        isOpen={expandedSection === "sr"}
        onToggle={() => toggleSection("sr")}
      >
        <div className="grid grid-cols-2 gap-4">
          <div>
            <h4 className="text-sm font-medium text-success mb-2">Suportes</h4>
            <div className="space-y-2">
              {asset.supports.map((s, i) => (
                <div key={i} className="flex items-center justify-between p-2 rounded bg-success/10">
                  <span className="text-xs text-muted-foreground">S{i + 1}</span>
                  <span className="text-sm font-medium number-mono text-success">{formatCurrency(s)}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h4 className="text-sm font-medium text-destructive mb-2">Resistências</h4>
            <div className="space-y-2">
              {asset.resistances.map((r, i) => (
                <div key={i} className="flex items-center justify-between p-2 rounded bg-destructive/10">
                  <span className="text-xs text-muted-foreground">R{i + 1}</span>
                  <span className="text-sm font-medium number-mono text-destructive">{formatCurrency(r)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </CollapsibleSection>
    </div>
  );
}

function CollapsibleSection({
  title,
  icon,
  isOpen,
  onToggle,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="glass-card overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between p-5 hover:bg-secondary/30 transition-colors"
      >
        <div className="flex items-center gap-2">
          {icon}
          <span className="font-semibold text-foreground">{title}</span>
        </div>
        {isOpen ? <ChevronUp size={18} className="text-muted-foreground" /> : <ChevronDown size={18} className="text-muted-foreground" />}
      </button>
      {isOpen && <div className="px-5 pb-5">{children}</div>}
    </div>
  );
}
