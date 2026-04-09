import { useState } from "react";
import { type CryptoAsset, formatCurrency, getSignalColor } from "@/lib/crypto-data";
import { SignalBadge } from "./SignalBadge";
import { RiskIndicator } from "./RiskIndicator";
import { AIAssistant } from "./AIAssistant";
import {
  ChevronDown, ChevronUp, Target, Shield, BarChart3, Activity, Info,
  Crosshair, MessageSquareText, TrendingUp, AlertTriangle, CheckCircle2,
  XCircle, Clock, ListChecks, Zap, Eye, Layers, Compass, BookOpen,
} from "lucide-react";
import {
  ResponsiveContainer, Area, AreaChart, CartesianGrid, ComposedChart,
  Bar, ReferenceLine, XAxis, YAxis, Tooltip as RechartsTooltip, Line,
} from "recharts";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

interface CoinDetailViewProps {
  asset: CryptoAsset;
  onBack: () => void;
}

export function CoinDetailView({ asset, onBack }: CoinDetailViewProps) {
  const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set(["decision"]));

  const chartData = asset.sparklineData.map((price, i) => ({
    time: `${i}h`,
    price,
    volume: Math.random() * 100 + 50,
  }));

  const rsiData = asset.sparklineData.map((_, i) => ({
    time: `${i}h`,
    rsi: Math.max(20, Math.min(80, asset.rsi + (Math.random() - 0.5) * 20)),
  }));

  const toggle = (s: string) => {
    setExpandedSections(prev => {
      const next = new Set(prev);
      next.has(s) ? next.delete(s) : next.add(s);
      return next;
    });
  };

  const signalEmoji = asset.signal === "Long" ? "🟢" : asset.signal === "Short" ? "🔴" : "🟡";
  const actionEmoji = asset.decisionFilter.action === "Entrar" ? "✅" : asset.decisionFilter.action === "Esperar" ? "⏳" : "🚫";
  const actionColor = asset.decisionFilter.action === "Entrar" ? "text-success" : asset.decisionFilter.action === "Esperar" ? "text-warning" : "text-destructive";

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1">
        ← Voltar
      </button>

      {/* AVISO DE NORMALIZAÇÃO DE ATIVO */}
      {asset.normalizationNote && (
        <div className="bg-sky-500/10 border-l-4 border-sky-500 p-4 rounded-r-lg flex items-start gap-3">
          <Info size={20} className="text-sky-400 shrink-0 mt-0.5" />
          <p className="text-sm text-sky-100/90 leading-relaxed font-medium">
            {asset.normalizationNote}
          </p>
        </div>
      )}

      {/* 2️⃣ RESULTADO PRINCIPAL */}
      <div className="glass-card p-6 glow-primary">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <h2 className="text-3xl font-bold text-foreground">{asset.symbol}</h2>
              <span className="text-lg text-muted-foreground">{asset.name}</span>
              <span className={`text-xs font-bold uppercase px-2 py-1 rounded ${
                asset.marketType === "futures" 
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/30" 
                  : "bg-sky-500/20 text-sky-400 border border-sky-500/30"
              }`}>
                {asset.exchangeSource ? (asset.marketType === "futures" ? "⚡ " + asset.exchangeSource : "💱 " + asset.exchangeSource) : (asset.marketType === "futures" ? "⚡ Binance Futuros" : "💱 Binance Spot")}
              </span>
            </div>
            <p className="text-4xl font-bold number-mono text-foreground mb-3">{formatCurrency(asset.price)}</p>
            
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-secondary/50">
                <span className="text-2xl">{signalEmoji}</span>
                <span className="text-xl font-bold text-foreground">{asset.signal.toUpperCase()}</span>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary/10">
                <Zap size={16} className="text-primary" />
                <span className="text-sm font-semibold text-foreground">Score: {asset.confidenceScore}/100</span>
              </div>
              <RiskIndicator level={asset.riskLevel} />
            </div>

            <div className={`flex items-center gap-2 text-sm ${asset.change24h >= 0 ? "text-success" : "text-destructive"}`}>
              <span className="number-mono">{asset.change24h >= 0 ? "+" : ""}{asset.change24h.toFixed(2)}%</span>
              <span className="text-muted-foreground">24h</span>
              <span className="text-muted-foreground">•</span>
              <span className="gradient-text-primary font-semibold number-mono">↑{asset.potentialMove}% potencial</span>
            </div>
          </div>
          <div className="md:text-right text-sm space-y-1">
            <div className="flex justify-between md:justify-end gap-4"><span className="text-muted-foreground">Vol. 24h</span><span className="number-mono text-foreground">{formatCurrency(asset.volume24h)}</span></div>
          </div>
        </div>

        <div className="mt-4 p-4 rounded-lg bg-secondary/50">
          <p className="text-sm font-medium text-foreground mb-1">📊 Resumo da Análise</p>
          <p className="text-sm text-muted-foreground leading-relaxed">{asset.signalReason}</p>
        </div>
      </div>

      {/* 🧠 JUSTIFICATIVA INTELIGENTE DO SINAL */}
      {asset.signalJustification && (
        <div className={`glass-card p-5 border-2 ${
          asset.signalJustification.confidenceLevel === "Alta" ? "border-success/50 bg-success/5" :
          asset.signalJustification.confidenceLevel === "Média" ? "border-warning/40 bg-warning/5" :
          asset.signalJustification.confidenceLevel === "Ignorado" ? "border-muted/30 bg-muted/5" :
          "border-destructive/30 bg-destructive/5"
        }`}>
          <div className="flex items-start gap-3 mb-4">
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider ${
                  asset.signalJustification.confidenceLevel === "Alta" ? "bg-success/20 text-success border border-success/30" :
                  asset.signalJustification.confidenceLevel === "Média" ? "bg-warning/20 text-warning border border-warning/30" :
                  asset.signalJustification.confidenceLevel === "Ignorado" ? "bg-muted/20 text-muted-foreground border border-muted/30" :
                  "bg-destructive/20 text-destructive border border-destructive/30"
                }`}>
                  {asset.signalJustification.confidenceLevel === "Alta" ? "🔥 Alta Confiança" :
                   asset.signalJustification.confidenceLevel === "Média" ? "⚡ Média Confiança" :
                   asset.signalJustification.confidenceLevel === "Ignorado" ? "⏸️ Sinal Ignorado" :
                   "⚠️ Baixa Confiança"}
                </span>
                {asset.signalJustification.probability > 0 && (
                  <span className="text-xs font-semibold text-muted-foreground">
                    Probabilidade Est.: <span className={`font-bold ${
                      asset.signalJustification.probability >= 80 ? "text-success" :
                      asset.signalJustification.probability >= 60 ? "text-warning" : "text-muted-foreground"
                    }`}>{asset.signalJustification.probability}%</span>
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold text-foreground leading-relaxed">
                {asset.signalJustification.headline}
              </p>
            </div>
          </div>

          {/* Indicadores Confirmados */}
          {asset.signalJustification.indicators.length > 0 && (
            <div className="mb-3">
              <p className="text-[10px] uppercase font-semibold text-muted-foreground mb-2 tracking-wider">Indicadores Confirmados</p>
              <div className="space-y-1.5">
                {asset.signalJustification.indicators.map((ind, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <CheckCircle2 size={13} className="text-success shrink-0 mt-0.5" />
                    <p className="text-xs text-foreground/80">{ind}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Razões de Filtro (se houver) */}
          {asset.signalJustification.filteredReasons && asset.signalJustification.filteredReasons.length > 0 && (
            <div className="mb-3 p-3 rounded-lg bg-destructive/10 border border-destructive/20">
              <p className="text-[10px] uppercase font-semibold text-destructive mb-1.5 tracking-wider">⚠️ Filtros Aplicados</p>
              <div className="space-y-1">
                {asset.signalJustification.filteredReasons.map((r, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <XCircle size={12} className="text-destructive shrink-0 mt-0.5" />
                    <p className="text-xs text-muted-foreground">{r}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Nota de Risco */}
          <div className="p-3 rounded-lg bg-background/50 border border-border/30 mb-2">
            <p className="text-xs text-foreground/90 leading-relaxed">{asset.signalJustification.riskNote}</p>
          </div>

          {/* Nota do ATR */}
          <div className="flex items-start gap-1.5">
            <Activity size={12} className="text-primary shrink-0 mt-0.5" />
            <p className="text-[11px] text-muted-foreground leading-relaxed italic">{asset.signalJustification.atrNote}</p>
          </div>
        </div>
      )}

      {/* 1️⃣1️⃣ FILTRO DE DECISÃO - O MAIS IMPORTANTE */}
      <div className={`glass-card p-6 border-2 ${asset.decisionFilter.action === "Entrar" ? "border-success/30" : asset.decisionFilter.action === "Esperar" ? "border-warning/30" : "border-destructive/30"}`}>
        <div className="flex items-center gap-3 mb-4">
          <span className="text-3xl">{actionEmoji}</span>
          <div>
            <h3 className={`text-xl font-bold ${actionColor}`}>
              {asset.decisionFilter.action === "Entrar" ? "ENTRAR" : asset.decisionFilter.action === "Esperar" ? "ESPERAR" : "EVITAR"}
            </h3>
            <p className="text-xs text-muted-foreground">Filtro de decisão</p>
          </div>
        </div>
        <ul className="space-y-2">
          {asset.decisionFilter.reasons.map((r, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-muted-foreground">
              {asset.decisionFilter.action === "Entrar" ? <CheckCircle2 size={16} className="text-success shrink-0 mt-0.5" /> :
               asset.decisionFilter.action === "Esperar" ? <Clock size={16} className="text-warning shrink-0 mt-0.5" /> :
               <XCircle size={16} className="text-destructive shrink-0 mt-0.5" />}
              {r}
            </li>
          ))}
        </ul>
      </div>

      {/* 1️⃣2️⃣ DETECÇÃO DE MANIPULAÇÃO (SMART MONEY) */}
      {asset.manipulationDetection?.manipulationDetected && (
        <div className="glass-card p-6 border-l-4 border-l-destructive bg-destructive/10 animate-pulse-glow">
          <div className="flex items-center gap-3 mb-3">
            <AlertTriangle className="text-destructive w-8 h-8" />
            <div>
              <h3 className="font-bold text-destructive text-lg uppercase tracking-wider">Alerta de Manipulação</h3>
              <p className="text-xs font-semibold text-destructive/80">Identificado: {asset.manipulationDetection.type}</p>
            </div>
            <div className="ml-auto text-right">
              <span className="text-2xl font-black text-destructive">{asset.manipulationDetection.probability}%</span>
              <p className="text-[10px] uppercase text-destructive/70">Probabilidade</p>
            </div>
          </div>
          <p className="text-sm text-foreground/90 mt-2 p-3 bg-background/50 rounded-lg">
            {asset.manipulationDetection.justification}
          </p>
        </div>
      )}

      {/* 1️⃣3️⃣ CONCLUSÃO FINAL */}
      <div className="glass-card p-5 bg-primary/5 border border-primary/20">
        <p className="text-sm font-medium text-foreground mb-1 flex items-center gap-2">
          <Compass size={16} className="text-primary" />
          Conclusão Final
        </p>
        <p className="text-sm text-muted-foreground leading-relaxed">{asset.finalConclusion}</p>
      </div>

      {/* 3️⃣ CENÁRIO DO MERCADO */}
      <div className="glass-card p-5">
        <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
          <Eye size={18} className="text-primary" />
          Cenário do Mercado
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-lg bg-secondary/30">
            <p className="text-xs text-muted-foreground mb-1">Tendência Principal</p>
            <p className="text-sm font-semibold text-foreground">{asset.marketScenario.trend === "Alta" ? "📈" : asset.marketScenario.trend === "Baixa" ? "📉" : "↔️"} {asset.marketScenario.trend}</p>
          </div>
          <div className="p-3 rounded-lg bg-secondary/30">
            <p className="text-xs text-muted-foreground mb-1">Situação Atual</p>
            <p className="text-sm font-semibold text-foreground">{asset.marketScenario.situation}</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground mt-3">{asset.marketScenario.description}</p>
      </div>

      {/* 8️⃣ CONDIÇÕES DE ENTRADA */}
      <div className="glass-card p-5">
        <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
          <Crosshair size={18} className="text-accent" />
          Condições de Entrada
        </h3>
        <div className="space-y-3">
          <div className="p-3 rounded-lg bg-success/5 border border-success/20">
            <p className="text-xs font-medium text-success mb-1">📍 Quando entrar:</p>
            <p className="text-sm text-muted-foreground">{asset.entryConditions.whenToEnter}</p>
          </div>
          <div className="p-3 rounded-lg bg-destructive/5 border border-destructive/20">
            <p className="text-xs font-medium text-destructive mb-1">📍 Quando NÃO entrar:</p>
            <p className="text-sm text-muted-foreground">{asset.entryConditions.whenNotToEnter}</p>
          </div>
        </div>
      </div>

      {/* 9️⃣ ESTRATÉGIA DE TRADE */}
      <div className="glass-card p-5">
        <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
          <Target size={18} className="text-primary" />
          Estratégia de Trade
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
          <div className="p-3 rounded-lg bg-primary/10 text-center">
            <p className="text-xs text-muted-foreground mb-1">Entrada</p>
            <p className="text-sm font-bold number-mono text-primary">{formatCurrency(asset.entryPrice!)}</p>
          </div>
          <div className="p-3 rounded-lg bg-success/10 text-center">
            <p className="text-xs text-muted-foreground mb-1">Take Profit</p>
            <p className="text-sm font-bold number-mono text-success">{formatCurrency(asset.tradeStrategy.takeProfit)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">{asset.tradeStrategy.takeProfitReason}</p>
          </div>
          <div className="p-3 rounded-lg bg-destructive/10 text-center">
            <p className="text-xs text-muted-foreground mb-1">Stop Loss</p>
            <p className="text-sm font-bold number-mono text-destructive">{formatCurrency(asset.tradeStrategy.stopLoss)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">{asset.tradeStrategy.stopLossReason}</p>
          </div>
          <div className="p-3 rounded-lg bg-secondary/50 text-center">
            <p className="text-xs text-muted-foreground mb-1">Risco/Retorno</p>
            <p className="text-sm font-bold number-mono text-foreground">{asset.tradeStrategy.riskReward}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Risco: {asset.tradeStrategy.riskLevel}</p>
          </div>
        </div>
        <p className="text-xs text-muted-foreground italic">{asset.tradeStrategy.entry}</p>
      </div>

      {/* 🔟 DETECÇÃO DE ARMADILHAS */}
      {asset.traps.length > 0 && (
        <div className="glass-card p-5 border border-warning/30">
          <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <AlertTriangle size={18} className="text-warning" />
            Detecção de Armadilhas
          </h3>
          <div className="space-y-2">
            {asset.traps.map((trap, i) => (
              <div key={i} className="flex items-start gap-2 p-3 rounded-lg bg-warning/5">
                <AlertTriangle size={14} className="text-warning shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-medium text-foreground">{trap.type}</p>
                  <p className="text-xs text-muted-foreground">{trap.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 🚀 MOVIMENTO CONFIRMADO */}
      {asset.confirmedMovement.ativo && (
        <div className="glass-card p-5 border-2 border-success/40">
          <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <TrendingUp size={18} className="text-success" />
            <span className="text-success">🚀 MOVIMENTO CONFIRMADO</span>
          </h3>
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div className="p-3 rounded-lg bg-success/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">Força</p>
              <p className={`text-sm font-bold ${asset.confirmedMovement.forca === "FORTE" ? "text-success" : asset.confirmedMovement.forca === "MÉDIO" ? "text-warning" : "text-muted-foreground"}`}>
                {asset.confirmedMovement.forca}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">Score: {asset.confirmedMovement.score}/100</p>
            </div>
            <div className="p-3 rounded-lg bg-success/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">Direção</p>
              <p className={`text-sm font-bold ${asset.confirmedMovement.direcao === "LONG" ? "text-success" : "text-destructive"}`}>
                {asset.confirmedMovement.direcao === "LONG" ? "🟢" : "🔴"} {asset.confirmedMovement.direcao}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-success/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">Status</p>
              <p className="text-xs font-medium text-foreground">Em andamento</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mb-2">{asset.confirmedMovement.status}</p>
          <div className="space-y-1">
            {asset.confirmedMovement.detalhes.map((d, i) => (
              <div key={i} className="flex items-start gap-2">
                <TrendingUp size={12} className="text-success shrink-0 mt-0.5" />
                <p className="text-xs text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ⚡ PRÉ-MOVIMENTO */}
      {asset.preMovimento.ativo && !asset.confirmedMovement.ativo && (
        <div className="glass-card p-5 border-2 border-primary/40 glow-primary">
          <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <Zap size={18} className="text-primary" />
            <span className="gradient-text-primary">⚡ PRÉ-MOVIMENTO DETECTADO</span>
          </h3>
          <div className="grid grid-cols-3 gap-3 mb-3">
            <div className="p-3 rounded-lg bg-primary/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">Probabilidade</p>
              <p className={`text-sm font-bold ${asset.preMovimento.intensidade === "ALTA" ? "text-success" : asset.preMovimento.intensidade === "MÉDIA" ? "text-warning" : "text-muted-foreground"}`}>
                {asset.preMovimento.intensidade}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">Score: {asset.preMovimento.score}/100</p>
            </div>
            <div className="p-3 rounded-lg bg-primary/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">Direção Provável</p>
              <p className={`text-sm font-bold ${asset.preMovimento.direcaoProvavel === "LONG" ? "text-success" : "text-destructive"}`}>
                {asset.preMovimento.direcaoProvavel === "LONG" ? "🟢" : "🔴"} {asset.preMovimento.direcaoProvavel}
              </p>
            </div>
            <div className="p-3 rounded-lg bg-primary/10 text-center">
              <p className="text-xs text-muted-foreground mb-1">Status</p>
              <p className="text-xs font-medium text-foreground">Aguardando rompimento</p>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mb-2">{asset.preMovimento.status}</p>
          <div className="space-y-1">
            {asset.preMovimento.detalhes.map((d, i) => (
              <div key={i} className="flex items-start gap-2">
                <Zap size={12} className="text-primary shrink-0 mt-0.5" />
                <p className="text-xs text-muted-foreground">{d}</p>
              </div>
            ))}
          </div>
          <div className="mt-3 p-2 rounded bg-warning/10 border border-warning/20">
            <p className="text-[10px] text-warning">⚠️ Este módulo é complementar e NÃO substitui a análise principal. Não gera entrada automática.</p>
          </div>
        </div>
      )}

      {/* Leitura do Gráfico */}
      {asset.chartAnalysis && (
        <div className="glass-card p-5">
          <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
            <MessageSquareText size={18} className="text-primary" />
            Leitura do Gráfico
          </h3>
          <p className="text-sm text-muted-foreground leading-relaxed">{asset.chartAnalysis}</p>
        </div>
      )}

      {/* Chart */}
      <div className="glass-card p-5">
        <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
          <BarChart3 size={18} className="text-primary" />
          Gráfico de Preço
        </h3>
        <ResponsiveContainer width="100%" height={250}>
          <ComposedChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(220, 20%, 18%)" />
            <XAxis dataKey="time" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} />
            <YAxis tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} domain={["auto", "auto"]} />
            <RechartsTooltip contentStyle={{ background: "hsl(220, 35%, 10%)", border: "1px solid hsl(220, 20%, 18%)", borderRadius: "8px", color: "hsl(210, 40%, 96%)" }} />
            <Area type="monotone" dataKey="price" stroke="hsl(217, 91%, 60%)" fill="hsl(217, 91%, 60%)" fillOpacity={0.1} strokeWidth={2} />
            <Bar dataKey="volume" fill="hsl(217, 91%, 60%)" fillOpacity={0.15} yAxisId="right" />
            <YAxis yAxisId="right" orientation="right" tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 10 }} />
          </ComposedChart>
        </ResponsiveContainer>
        <div className="mt-3">
          <p className="text-xs text-muted-foreground mb-1">RSI (14)</p>
          <ResponsiveContainer width="100%" height={80}>
            <AreaChart data={rsiData}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(220, 20%, 18%)" />
              <YAxis domain={[0, 100]} tick={{ fill: "hsl(215, 20%, 55%)", fontSize: 9 }} ticks={[30, 50, 70]} />
              <ReferenceLine y={70} stroke="hsl(0, 84%, 60%)" strokeDasharray="3 3" strokeOpacity={0.5} />
              <ReferenceLine y={30} stroke="hsl(142, 76%, 45%)" strokeDasharray="3 3" strokeOpacity={0.5} />
              <Area type="monotone" dataKey="rsi" stroke="hsl(187, 94%, 43%)" fill="hsl(187, 94%, 43%)" fillOpacity={0.1} strokeWidth={1.5} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 7️⃣ SETUP IDENTIFICADO */}
      <CollapsibleSection title="Setup Identificado" icon={<Zap size={18} className="text-accent" />} isOpen={expandedSections.has("setup")} onToggle={() => toggle("setup")}>
        <div className="p-4 rounded-lg bg-secondary/30">
          <div className="flex items-center justify-between mb-2">
            <span className="font-medium text-foreground">{asset.setup.name}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full ${asset.setup.status === "Confirmado" ? "bg-success/20 text-success" : asset.setup.status === "Aguardando" ? "bg-warning/20 text-warning" : "bg-destructive/20 text-destructive"}`}>
              {asset.setup.status}
            </span>
          </div>
          <p className="text-sm text-muted-foreground">{asset.setup.description}</p>
        </div>
      </CollapsibleSection>

      {/* 5️⃣ ESTRUTURA DE MERCADO */}
      <CollapsibleSection title="Estrutura de Mercado (Price Action)" icon={<Layers size={18} className="text-primary" />} isOpen={expandedSections.has("structure")} onToggle={() => toggle("structure")}>
        <div className="space-y-2">
          {[
            { label: "Topos e Fundos", value: asset.marketStructure.topsBottoms },
            { label: "BOS (Break of Structure)", value: asset.marketStructure.bos },
            { label: "CHOCH (Change of Character)", value: asset.marketStructure.choch },
          ].map(item => (
            <div key={item.label} className="p-3 rounded-lg bg-secondary/30">
              <p className="text-xs text-muted-foreground mb-0.5">{item.label}</p>
              <p className="text-sm text-foreground">{item.value}</p>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      {/* 4️⃣ INDICADORES */}
      <CollapsibleSection title="Indicadores Técnicos" icon={<Activity size={18} className="text-primary" />} isOpen={expandedSections.has("indicators")} onToggle={() => toggle("indicators")}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {asset.indicators.map((ind) => (
            <div key={ind.name} className="p-3 rounded-lg bg-secondary/30">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-foreground">{ind.name}</span>
                  <Tooltip>
                    <TooltipTrigger><Info size={13} className="text-muted-foreground" /></TooltipTrigger>
                    <TooltipContent className="max-w-xs"><p className="text-xs">{ind.description}</p></TooltipContent>
                  </Tooltip>
                </div>
                <SignalBadge signal={ind.signal} size="sm" />
              </div>
              <p className="text-xs text-muted-foreground mb-1">{ind.value}</p>
              <p className="text-xs text-primary/80 italic">{ind.interpretation}</p>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      {/* Padrões Gráficos */}
      <CollapsibleSection title="Padrões Gráficos" icon={<Target size={18} className="text-accent" />} isOpen={expandedSections.has("patterns")} onToggle={() => toggle("patterns")}>
        <div className="space-y-2">
          {asset.patterns.map((p) => (
            <div key={p.name} className="p-3 rounded-lg bg-secondary/30">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-foreground text-sm">{p.name}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground">{p.type === "reversal" ? "Reversão" : "Continuação"}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">{p.confidence}%</span>
                  <SignalBadge signal={p.direction} size="sm" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">{p.description}</p>
            </div>
          ))}
        </div>
      </CollapsibleSection>

      {/* 6️⃣ SUPORTES & RESISTÊNCIAS */}
      <CollapsibleSection title="Suportes & Resistências" icon={<Shield size={18} className="text-warning" />} isOpen={expandedSections.has("sr")} onToggle={() => toggle("sr")}>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <h4 className="text-xs font-medium text-success mb-2">Suportes</h4>
            {asset.supports.map((s, i) => (
              <div key={i} className="flex items-center justify-between p-2 rounded bg-success/10 mb-1">
                <span className="text-xs text-muted-foreground">S{i + 1}</span>
                <span className="text-sm font-medium number-mono text-success">{formatCurrency(s)}</span>
              </div>
            ))}
          </div>
          <div>
            <h4 className="text-xs font-medium text-destructive mb-2">Resistências</h4>
            {asset.resistances.map((r, i) => (
              <div key={i} className="flex items-center justify-between p-2 rounded bg-destructive/10 mb-1">
                <span className="text-xs text-muted-foreground">R{i + 1}</span>
                <span className="text-sm font-medium number-mono text-destructive">{formatCurrency(r)}</span>
              </div>
            ))}
          </div>
        </div>
      </CollapsibleSection>

      {/* Consenso Timeframes */}
      <CollapsibleSection title="Consenso por Timeframe" icon={<BarChart3 size={18} className="text-primary" />} isOpen={expandedSections.has("tf")} onToggle={() => toggle("tf")}>
        <div className="flex flex-wrap gap-3">
          {[
            { label: "Semanal (50%)", value: asset.timeframeConsensus.weekly },
            { label: "Diário (30%)", value: asset.timeframeConsensus.daily },
            { label: "4h (15%)", value: asset.timeframeConsensus.h4 },
            { label: "1h (5%)", value: asset.timeframeConsensus.h1 },
          ].map(tf => (
            <div key={tf.label} className="flex items-center gap-2 p-2 rounded-lg bg-secondary/30">
              <span className="text-xs text-muted-foreground">{tf.label}</span>
              <SignalBadge signal={tf.value} size="sm" />
            </div>
          ))}
        </div>
      </CollapsibleSection>

      {/* 1️⃣2️⃣ PASSO A PASSO */}
      <div className="glass-card p-5">
        <h3 className="text-base font-semibold text-foreground mb-3 flex items-center gap-2">
          <ListChecks size={18} className="text-primary" />
          Passo a Passo para o Usuário
        </h3>
        <div className="space-y-2">
          {asset.stepByStep.map((step, i) => (
            <div key={i} className="flex items-start gap-2 p-2 rounded-lg bg-secondary/20">
              <BookOpen size={14} className="text-primary shrink-0 mt-0.5" />
              <p className="text-sm text-muted-foreground">{step}</p>
            </div>
          ))}
        </div>
      </div>
      {/* ISENÇÃO DE RESPONSABILIDADE */}
      <div className="mt-6 p-4 rounded-lg bg-secondary/20 border border-border/40 text-center">
        <p className="text-[10px] text-muted-foreground max-w-3xl mx-auto leading-relaxed">
          <strong className="block mb-1 text-foreground/70">Aviso de Isenção de Responsabilidade (Disclaimer):</strong>
          As análises, classificações e pontuações fornecidas por este sistema baseiam-se em algoritmos técnicos automatizados e não constituem aconselhamento financeiro, recomendação de investimento ou indicação de compra/venda. O mercado de criptomoedas é altamente volátil e envolve riscos significativos de perda de capital. Sempre faça sua própria pesquisa (DYOR) e consulte um profissional financeiro certificado antes de tomar qualquer decisão de investimento. O Alpha Spark Scan não se responsabiliza por perdas financeiras resultantes do uso desta ferramenta.
        </p>
      </div>

      {/* Assistente de IA */}
      <AIAssistant asset={asset} />
    </div>
  );
}

function CollapsibleSection({ title, icon, isOpen, onToggle, children }: {
  title: string; icon: React.ReactNode; isOpen: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <div className="glass-card overflow-hidden">
      <button onClick={onToggle} className="w-full flex items-center justify-between p-4 hover:bg-secondary/30 transition-colors">
        <div className="flex items-center gap-2">
          {icon}
          <span className="font-semibold text-foreground text-sm">{title}</span>
        </div>
        {isOpen ? <ChevronUp size={16} className="text-muted-foreground" /> : <ChevronDown size={16} className="text-muted-foreground" />}
      </button>
      {isOpen && <div className="px-4 pb-4">{children}</div>}
    </div>
  );
}
