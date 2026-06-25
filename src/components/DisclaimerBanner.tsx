import { ShieldAlert, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

interface DisclaimerBannerProps {
  className?: string;
  isRigid?: boolean;
}

export function DisclaimerBanner({ className, isRigid = false }: DisclaimerBannerProps) {
  if (isRigid) {
    return (
      <div className={cn(
        "glass-premium p-5 border-2 border-red-500/30 bg-red-500/[0.03] rounded-2xl flex flex-col md:flex-row items-start gap-4 shadow-xl shadow-red-950/10 relative overflow-hidden",
        className
      )}>
        {/* Glow effect */}
        <div className="absolute -top-12 -left-12 w-24 h-24 bg-red-500/10 rounded-full blur-xl pointer-events-none" />
        <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-red-400 shrink-0">
          <ShieldAlert size={20} className="animate-pulse" />
        </div>
        <div className="space-y-1">
          <h4 className="text-xs font-black text-white uppercase tracking-widest flex items-center gap-2">
            AVISO DE RISCO EXTREMO: ICO & PRE-SALES SCANNER
          </h4>
          <p className="text-[11px] leading-relaxed text-red-200/80">
            A participação em ofertas iniciais de moedas (ICOs), pré-vendas e lançamentos de tokens de estágio inicial é uma atividade de <strong>altíssimo risco financeiro</strong>. A grande maioria desses projetos falha, e muitos são golpes estruturados (rug pulls, honeypots ou falhas críticas de contrato).
          </p>
          <p className="text-[10px] leading-relaxed text-red-300/60 mt-1">
            As pontuações e vereditos gerados pela nossa inteligência artificial baseiam-se em dados públicos históricos e análises estáticas do contrato inteligente. Eles <strong>não constituem</strong> assessoria de investimento, recomendação de compra, endosso financeiro ou garantia de qualquer tipo de retorno. É sua responsabilidade exclusiva realizar pesquisas profundas (DYOR), revisar os contratos e entender que você pode perder 100% de todo o capital aportado. A plataforma Alpha Spark não se responsabiliza por perdas e danos decorrentes de suas decisões de investimento.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={cn(
      "glass-premium p-4 border border-white/5 bg-white/[0.01] rounded-xl flex items-start gap-3 mt-8 opacity-75 hover:opacity-100 transition-opacity",
      className
    )}>
      <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-400 shrink-0">
        <AlertTriangle size={15} />
      </div>
      <div>
        <h5 className="text-[10px] font-black text-[#9CA3D4] uppercase tracking-widest">Aviso Legal & Isenção de Responsabilidade</h5>
        <p className="text-[10px] leading-relaxed text-[#9CA3D4]/70 mt-1">
          As análises, gráficos, sinais e dados exibidos nesta plataforma são de caráter exclusivamente educacional e informativo. O mercado de ativos digitais e renda variável é altamente volátil e envolve riscos significativos. Nenhuma informação aqui contida deve ser interpretada como conselho financeiro, recomendação de trade ou indicação de compra/venda de ativos. Decisões de investimento são de sua inteira responsabilidade.
        </p>
      </div>
    </div>
  );
}
