import { IndicatorData } from './IndicatorsEngine';
import { TrendStatus } from './MultiTimeframeEngine';
import { PressureStatus } from './OrderFlowEngine';
import { Regimes } from './VolatilityEngine';
import { MarketRegime } from './MarketRegimeEngine';

export interface Interpretation {
  status: string;
  description: string;
  color: string;
}

export class InterpretationEngine {
  public static getTrendInterpretation(trend: TrendStatus, price: number, ema200: number): Interpretation {
    if (trend === 'bullish') {
      return {
        status: "ALTA",
        description: price > ema200 
          ? "Tendência clara de alta. Preço acima das médias principais." 
          : "Recuperação de alta detectada no curto prazo.",
        color: "text-emerald-400"
      };
    } else if (trend === 'bearish') {
      return {
        status: "BAIXA",
        description: price < ema200 
          ? "Tendência de baixa estabelecida com forte pressão vendedora." 
          : "Correção de baixa em andamento.",
        color: "text-red-400"
      };
    }
    return {
      status: "LATERAL",
      description: "Mercado sem direção definida. Aguarde por volume.",
      color: "text-gray-400"
    };
  }

  public static getVolumeInterpretation(volume: number, avgVolume: number, direction: 'LONG'|'SHORT'|null): Interpretation {
    const isHigh = volume > avgVolume * 1.2;
    if (isHigh) {
      return {
        status: "ALTO",
        description: direction 
          ? "Volume confirma o movimento atual. Alta convicção." 
          : "Aumento de volume detectado sem direção clara.",
        color: "text-emerald-400"
      };
    }
    return {
      status: "BAIXO",
      description: "Volume insuficiente para confirmar o movimento.",
      color: "text-red-400"
    };
  }

  public static getRSIInterpretation(rsi: number): Interpretation {
    if (rsi > 70) return { status: "SOBRECOMPRA", description: "Ativo extremamente esticado. Risco de correção.", color: "text-red-400" };
    if (rsi < 30) return { status: "SOBREVENDA", description: "Nível de pânico atingido. Possível exaustão vendedora.", color: "text-emerald-400" };
    if (rsi > 50) return { status: "FORÇA ALTA", description: "Dominância compradora acima da média.", color: "text-emerald-500/80" };
    return { status: "FORÇA BAIXA", description: "Poder de compra minguando abaixo de 50.", color: "text-red-500/80" };
  }

  public static getMACDInterpretation(histogram: number): Interpretation {
    if (histogram > 0) return { status: "POSITIVO", description: "Momentum comprador acelerando.", color: "text-emerald-400" };
    if (histogram < 0) return { status: "NEGATIVO", description: "Momentum vendedor em controle.", color: "text-red-400" };
    return { status: "NEUTRO", description: "Ausência de momentum direcional.", color: "text-gray-400" };
  }

  public static getInstitutionalInterpretation(indicators: IndicatorData, price: number): Interpretation {
    const emaAligned = indicators.ema9 > indicators.ema21 && indicators.ema21 > indicators.ema50;
    const bearishAligned = indicators.ema9 < indicators.ema21 && indicators.ema21 < indicators.ema50;
    
    if (emaAligned && price > indicators.ema200) {
      return { status: "ALTA INSTITUCIONAL", description: "Estrutura de médias perfeita. Instituições defendendo a tendência.", color: "text-primary" };
    }
    if (bearishAligned && price < indicators.ema200) {
      return { status: "BAIXA INSTITUCIONAL", description: "Varejo sendo liquidado. Pressão vendedora de grandes players.", color: "text-red-500" };
    }
    return { status: "ACUMULAÇÃO", description: "Mercado em fase de briga institucional. Aguarde rompimento.", color: "text-gray-400" };
  }
}
