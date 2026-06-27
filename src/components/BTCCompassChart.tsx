import React, { useMemo } from "react";
import { formatPrice, formatPercent } from "@/utils/formatters";
import { type Kline, type MarketDataSource } from "@/services/marketData";
import { type BTCCompassProjectionResult } from "@/utils/projection";
import { calculateRSIArray } from "@/utils/indicators";
import { detectSupportResistance } from "@/utils/supportResistance";

interface BTCCompassChartProps {
  candles: Kline[];
  status: string;
  pattern: {
    name: string;
    status: string;
    type: string;
    explanation: string;
  };
  projection: BTCCompassProjectionResult;
  source?: MarketDataSource | null;
  timeframeLabel?: string;
}

export function BTCCompassChart({
  candles,
  status,
  pattern,
  projection,
  source = "binance",
  timeframeLabel = "4H"
}: BTCCompassChartProps) {
  // Pegamos os últimos 54 candles para renderização histórica do gráfico
  const numVisible = 54;
  const chartCandles = useMemo(() => candles.slice(-numVisible), [candles, numVisible]);

  // Calcula o RSI (14) usando o histórico total
  const rsiList = useMemo(() => {
    const fullRsi = calculateRSIArray(candles, 14);
    return fullRsi.slice(-chartCandles.length);
  }, [candles, chartCandles]);

  const lastCandle = chartCandles[chartCandles.length - 1];
  const lastRsiValue = rsiList[rsiList.length - 1] ?? 50;

  // Detecção dinâmica de suportes e resistências
  const levels = useMemo(() => detectSupportResistance(chartCandles), [chartCandles]);
  const { support, resistance } = levels;

  if (chartCandles.length < 6 || !lastCandle) {
    return (
      <div className="h-[400px] rounded-2xl border border-white/10 bg-black/30 flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-xs font-bold text-white/50">Carregando gráfico em tempo real do Bitcoin...</p>
        </div>
      </div>
    );
  }

  // Dimensões do canvas SVG
  const width = 960;
  const height = 400;
  const padX = 40;
  const padY = 32;

  // Divisão vertical do canvas
  const priceChartHeight = 240;
  const rsiChartHeight = 72;
  const chartGap = 20;

  const priceStartY = padY;
  const priceEndY = priceStartY + priceChartHeight;
  const rsiStartY = priceEndY + chartGap;
  const rsiEndY = rsiStartY + rsiChartHeight;

  // Preço de projeção vindo do motor
  const targetPrice = projection.target > 0 ? projection.target : lastCandle.close;

  // Escala de preço Y (considera candles visíveis + alvo + invalidação da projeção técnica)
  const priceLevels = [support, resistance, targetPrice, projection.invalidation]
    .filter((v) => Number.isFinite(v) && v > 0);
  const maxPrice = Math.max(...chartCandles.map((c) => c.high), ...priceLevels) * 1.002;
  const minPrice = Math.min(...chartCandles.map((c) => c.low), ...priceLevels) * 0.998;
  const priceRange = maxPrice - minPrice;

  const yPrice = (price: number) => {
    return priceStartY + ((maxPrice - price) / priceRange) * priceChartHeight;
  };

  // Escala de RSI Y (0 a 100)
  const yRsi = (rsi: number) => {
    return rsiStartY + ((100 - rsi) / 100) * rsiChartHeight;
  };

  // Escala de Volume Y (ocupa a base do gráfico de preços)
  const maxVolume = Math.max(...chartCandles.map((c) => c.volume), 1);
  const volHeightLimit = 45; // limite máximo de altura dos volumes
  const yVol = (volume: number) => {
    return (volume / maxVolume) * volHeightLimit;
  };

  // Escala de tempo X (reserva espaço à direita para os slots futuros de projeção do motor)
  const totalSlots = chartCandles.length + 8;
  const xStep = (width - padX * 2) / (totalSlots - 1);
  const x = (index: number) => {
    return padX + index * xStep;
  };

  // Variação do último candle
  const firstCandle = chartCandles[0];
  const lastClose = lastCandle.close;
  const lastOpen = lastCandle.open;
  const candleChangePct = ((lastClose - lastOpen) / lastOpen) * 100;
  const changeColorClass = lastClose >= lastOpen ? "text-emerald-400" : "text-rose-400";

  // Canais de tendência diagonais baseados nos extremos
  const midIndex = Math.floor(chartCandles.length / 2);
  const upperStartVal = Math.max(...chartCandles.slice(0, midIndex).map((c) => c.high));
  const upperEndVal = Math.max(...chartCandles.slice(midIndex).map((c) => c.high));
  const lowerStartVal = Math.min(...chartCandles.slice(0, midIndex).map((c) => c.low));
  const lowerEndVal = Math.min(...chartCandles.slice(midIndex).map((c) => c.low));

  const upperStart = yPrice(upperStartVal);
  const upperEnd = yPrice(upperEndVal);
  const lowerStart = yPrice(lowerStartVal);
  const lowerEnd = yPrice(lowerEndVal);

  const channelColor = status === "BULLISH" ? "#10b981" : status === "BEARISH" ? "#ef4444" : "#00d1ff";

  // Cores da projeção
  const projectionColor = projection.direction === "SHORT" ? "#ef4444" : projection.direction === "LONG" ? "#10b981" : "#ffffff";
  const startX = x(chartCandles.length - 1);
  const startY = yPrice(lastClose);

  // Mapear os pontos de projeção técnica gerados pelo motor
  const projectionPathStr = useMemo(() => {
    return projection.points.map((p) => {
      return `${x(p.index)},${yPrice(p.price)}`;
    }).join(" ");
  }, [projection.points, chartCandles.length]);

  // Largura das barras dos candles
  const bodyWidth = Math.max(3, Math.min(10, xStep * 0.58));

  // Título da fonte de dados
  const sourceName = source.toUpperCase().replace("_", " ");

  // Zonas horizontais de Suporte e Resistência (retângulos com labels)
  const zoneThickness = (maxPrice - minPrice) * 0.025; // 2.5% do range para espessura da zona
  const resTopY = yPrice(resistance + zoneThickness);
  const resBottomY = yPrice(resistance);
  const supTopY = yPrice(support);
  const supBottomY = yPrice(support - zoneThickness);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#050912] p-4">
      {/* Header técnico do gráfico */}
      <div className="flex items-center justify-between text-[11px] font-black tracking-wider text-[#8B9CAD] mb-3 px-2">
        <div className="flex items-center gap-3">
          <span className="text-white font-black">BTC/USDT</span>
          <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px]">{timeframeLabel}</span>
          <span className="text-primary">{sourceName}</span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[10px]">
          <span>O <strong className="text-white font-bold">{formatPrice(lastCandle.open)}</strong></span>
          <span>H <strong className="text-emerald-400 font-bold">{formatPrice(lastCandle.high)}</strong></span>
          <span>L <strong className="text-rose-400 font-bold">{formatPrice(lastCandle.low)}</strong></span>
          <span>C <strong className={changeColorClass}>{formatPrice(lastCandle.close)}</strong></span>
          <span className={changeColorClass}>{formatPercent(candleChangePct)}</span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
        <defs>
          <linearGradient id="chart-grid-bg" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#080e1a" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#050912" stopOpacity="1" />
          </linearGradient>

          {/* Sombreado do canal RSI (30 a 70) */}
          <linearGradient id="rsi-band-gradient" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#818cf8" stopOpacity="0.04" />
            <stop offset="100%" stopColor="#818cf8" stopOpacity="0.1" />
          </linearGradient>

          {/* Marcador de seta para a linha de projeção */}
          <marker
            id="projection-arrow"
            viewBox="0 0 10 10"
            refX="6"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill={projectionColor} />
          </marker>
        </defs>

        {/* Fundo do Gráfico */}
        <rect width={width} height={height} fill="url(#chart-grid-bg)" />

        {/* ==================================================== */}
        {/* GRÁFICO DE PREÇO (MAIN CHART) */}
        {/* ==================================================== */}

        {/* Linhas horizontais de grade de preço */}
        {[0.2, 0.4, 0.6, 0.8].map((p) => (
          <line
            key={p}
            x1={padX}
            x2={width - padX}
            y1={priceStartY + priceChartHeight * p}
            y2={priceStartY + priceChartHeight * p}
            stroke="rgba(255,255,255,0.04)"
            strokeDasharray="4 6"
          />
        ))}

        {/* Zona de Resistência */}
        <rect
          x={padX}
          y={resTopY}
          width={width - padX * 2}
          height={Math.max(6, resBottomY - resTopY)}
          fill="rgba(239, 68, 68, 0.08)"
          stroke="#ef4444"
          strokeWidth="0.8"
          strokeDasharray="4 4"
        />
        <text
          x={width - padX - 8}
          y={resBottomY - 6}
          fill="#ef4444"
          fontSize="10"
          fontWeight="900"
          textAnchor="end"
        >
          RESISTÊNCIA {formatPrice(resistance)}
        </text>

        {/* Zona de Suporte */}
        <rect
          x={padX}
          y={supTopY}
          width={width - padX * 2}
          height={Math.max(6, supBottomY - supTopY)}
          fill="rgba(16, 185, 129, 0.08)"
          stroke="#10b981"
          strokeWidth="0.8"
          strokeDasharray="4 4"
        />
        <text
          x={width - padX - 8}
          y={supTopY + 14}
          fill="#10b981"
          fontSize="10"
          fontWeight="900"
          textAnchor="end"
        >
          SUPORTE {formatPrice(support)}
        </text>

        {/* Canais de Tendência Diagonais */}
        <line
          x1={x(0)}
          y1={upperStart}
          x2={x(chartCandles.length - 1)}
          y2={upperEnd}
          stroke={channelColor}
          strokeWidth="1.2"
          opacity="0.55"
        />
        <line
          x1={x(0)}
          y1={lowerStart}
          x2={x(chartCandles.length - 1)}
          y2={lowerEnd}
          stroke={channelColor}
          strokeWidth="1.2"
          opacity="0.55"
        />

        {/* Desenho da Projeção Dinâmica em Zigzag baseada no Motor Técnico */}
        {projection.target > 0 && projection.points.length > 1 && (
          <>
            {/* Linha reta pontilhada até o alvo principal */}
            <line
              x1={startX}
              y1={startY}
              x2={x(chartCandles.length - 1 + 8)}
              y2={yPrice(targetPrice)}
              stroke={projectionColor}
              strokeWidth="1"
              strokeDasharray="4 4"
              opacity="0.5"
            />
            {/* Ondulação (Zigzag) contínua da projeção baseada no motor */}
            <polyline
              points={projectionPathStr}
              fill="none"
              stroke={projectionColor}
              strokeWidth="2.2"
              strokeDasharray="5 4"
              markerEnd="url(#projection-arrow)"
              opacity="0.9"
            />
            <text
              x={x(chartCandles.length - 1 + 8) - 4}
              y={yPrice(targetPrice) - 8}
              fill={projectionColor}
              fontSize="11"
              fontWeight="900"
              textAnchor="end"
            >
              Projeção estimada ({formatPrice(targetPrice)})
            </text>
          </>
        )}

        {/* Candles e Volume Histórico */}
        {chartCandles.map((c, i) => {
          const isBull = c.close >= c.open;
          const color = isBull ? "#00D4A1" : "#FB7185";
          const candleX = x(i);
          const openY = yPrice(c.open);
          const closeY = yPrice(c.close);
          const highY = yPrice(c.high);
          const lowY = yPrice(c.low);
          
          const bodyTop = Math.min(openY, closeY);
          const bodyHeight = Math.max(1.8, Math.abs(closeY - openY));
          const volHeight = yVol(c.volume);

          return (
            <g key={`${c.time}-${i}`}>
              {/* Wick (Sombra) */}
              <line
                x1={candleX}
                x2={candleX}
                y1={highY}
                y2={lowY}
                stroke={color}
                strokeWidth="1.3"
                opacity="0.85"
              />
              {/* Body (Corpo) */}
              <rect
                x={candleX - bodyWidth / 2}
                y={bodyTop}
                width={bodyWidth}
                height={bodyHeight}
                rx="1"
                fill={color}
                opacity="0.9"
              />
              {/* Barra de Volume na base do gráfico */}
              <rect
                x={candleX - bodyWidth / 2}
                y={priceEndY - volHeight}
                width={bodyWidth}
                height={volHeight}
                rx="0.5"
                fill={color}
                opacity="0.16"
              />
            </g>
          );
        })}

        {/* Linha horizontal tracejada estendida do preço atual */}
        <line
          x1={startX}
          x2={width - padX}
          y1={startY}
          y2={startY}
          stroke="#8B9CAD"
          strokeWidth="0.8"
          strokeDasharray="2 3"
          opacity="0.6"
        />

        {/* Marcador e indicador de Preço Atual do BTC */}
        <g>
          <rect
            x={width - padX - 82}
            y={startY - 9}
            width={82}
            height={18}
            rx="3"
            fill="#0f172a"
            stroke="#8B9CAD"
            strokeWidth="0.8"
          />
          <text
            x={width - padX - 6}
            y={startY + 4}
            fill="#ffffff"
            fontSize="10"
            fontWeight="900"
            fontFamily="monospace"
            textAnchor="end"
          >
            {formatPrice(lastClose)}
          </text>
        </g>

        {/* Eixo de preços na extrema direita */}
        <text x={width - padX + 6} y={priceStartY + 8} fill="#4b5563" fontSize="9" fontWeight="bold">{formatPrice(maxPrice)}</text>
        <text x={width - padX + 6} y={priceEndY} fill="#4b5563" fontSize="9" fontWeight="bold">{formatPrice(minPrice)}</text>

        {/* ==================================================== */}
        {/* GRÁFICO DE RSI (RSI SUB-CHART) */}
        {/* ==================================================== */}

        {/* Fundo cinza do canal RSI */}
        <rect
          x={padX}
          y={yRsi(70)}
          width={width - padX * 2}
          height={yRsi(30) - yRsi(70)}
          fill="url(#rsi-band-gradient)"
        />

        {/* Linhas de níveis (30, 50, 70) */}
        <line x1={padX} x2={width - padX} y1={yRsi(70)} y2={yRsi(70)} stroke="rgba(129, 140, 248, 0.22)" strokeDasharray="3 3" />
        <line x1={padX} x2={width - padX} y1={yRsi(50)} y2={yRsi(50)} stroke="rgba(255, 255, 255, 0.08)" strokeDasharray="3 3" />
        <line x1={padX} x2={width - padX} y1={yRsi(30)} y2={yRsi(30)} stroke="rgba(129, 140, 248, 0.22)" strokeDasharray="3 3" />

        {/* Textos auxiliares dos níveis RSI */}
        <text x={width - padX - 8} y={yRsi(70) - 4} fill="#818cf8" fontSize="8" fontWeight="bold" opacity="0.6">70</text>
        <text x={width - padX - 8} y={yRsi(50) + 3} fill="#8b9cad" fontSize="8" fontWeight="bold" opacity="0.4">50</text>
        <text x={width - padX - 8} y={yRsi(30) + 10} fill="#818cf8" fontSize="8" fontWeight="bold" opacity="0.6">30</text>

        {/* Título do RSI no topo esquerdo do quadrante */}
        <text x={padX + 8} y={rsiStartY + 14} fill="#8B9CAD" fontSize="9" fontWeight="900" opacity="0.8">
          RSI (14, close) <tspan fill="#818cf8" fontWeight="black">{lastRsiValue.toFixed(2)}</tspan>
        </text>

        {/* Curva do RSI */}
        <path
          d={rsiList.map((val, i) => `${i === 0 ? 'M' : 'L'} ${x(i)} ${yRsi(val)}`).join(" ")}
          fill="none"
          stroke="#818cf8"
          strokeWidth="1.5"
          opacity="0.9"
        />

        {/* Linha vertical de tempo para sincronizar o RSI com o último candle */}
        <line
          x1={startX}
          x2={startX}
          y1={priceStartY}
          y2={rsiEndY}
          stroke="rgba(255, 255, 255, 0.05)"
          strokeWidth="1.2"
        />
      </svg>

      {/* Aviso de Disclaimer Técnico */}
      <div className="absolute right-4 bottom-4 z-10 text-[9px] font-black text-white/30 uppercase tracking-widest pointer-events-none select-none bg-black/60 px-2 py-1 rounded border border-white/5">
        Projeção baseada em dados reais, não é garantia de resultado.
      </div>
    </div>
  );
}
