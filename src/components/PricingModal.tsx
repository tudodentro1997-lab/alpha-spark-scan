import React, { useState } from 'react';
import { Crown, Zap, Check, ShieldCheck, Star, X, Loader2 } from 'lucide-react';
import { Button } from './ui/button';
import { authFetch, getApiBaseUrl } from '@/lib/exchange-hub-api';
import { toast } from 'sonner';

interface PricingModalProps {
  onClose: () => void;
  currentPlan?: 'FREE' | 'PLUS' | 'PRO' | 'ULTRA';
}

export const PricingModal: React.FC<PricingModalProps> = ({ onClose, currentPlan = 'FREE' }) => {
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'quarterly' | 'annual'>('monthly');

  const handleCheckout = async (planType: string) => {
    try {
      setLoadingPlan(planType);
      const response = await authFetch(`${getApiBaseUrl()}/stripe/create-checkout-session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planType })
      });
      
      const responseData = await response.json();
      if (!response.ok) {
        throw new Error(responseData.error || 'Erro ao iniciar checkout');
      }

      // Redirecionar para o Stripe
      window.location.href = responseData.data.url;
    } catch (error: any) {
      toast.error(error.message);
      setLoadingPlan(null);
    }
  };

  const getPlanPrice = (plan: 'plus' | 'pro' | 'ultra') => {
    if (plan === 'plus') {
      return { price: '29,90', detail: 'Pagamento mensal standard' };
    }
    if (plan === 'pro') {
      return { price: '49,90', detail: 'Pagamento mensal standard' };
    }
    // ultra
    return { price: '297,90', detail: 'Pagamento mensal standard' };
  };

  const getCheckoutPlanType = (plan: 'plus' | 'pro' | 'ultra') => {
    return plan;
  };

  const plusPrice = getPlanPrice('plus');
  const proPrice = getPlanPrice('pro');
  const ultraPrice = getPlanPrice('ultra');

  const isPlusLoading = loadingPlan?.startsWith('plus');
  const isProLoading = loadingPlan?.startsWith('pro');
  const isUltraLoading = loadingPlan?.startsWith('ultra');

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-[#0a0a1a] border border-[#4F46E5]/30 rounded-2xl md:rounded-[32px] w-full max-w-6xl max-h-[90vh] overflow-y-auto relative shadow-[0_0_100px_rgba(79,70,229,0.15)] flex flex-col">
        
        {/* Header */}
        <div className="sticky top-0 bg-[#0a0a1a]/95 backdrop-blur-md z-10 px-6 py-4 md:px-10 md:py-6 border-b border-[#4F46E5]/15 flex justify-between items-center">
          <div>
            <h2 className="text-xl md:text-3xl font-black uppercase tracking-wider bg-gradient-to-r from-white to-[#9CA3D4] bg-clip-text text-transparent">
              Alpha Spark <span className="text-[#00D1FF]">Plans</span>
            </h2>
            <p className="text-xs md:text-sm text-[#9CA3D4]/70 font-bold mt-1 uppercase tracking-widest">
              Escolha seu nível de acesso institucional
            </p>
          </div>
          <button 
            onClick={onClose}
            className="p-2 md:p-3 rounded-full hover:bg-white/5 transition-colors text-[#9CA3D4] hover:text-white"
          >
            <X size={24} />
          </button>
        </div>

        <div className="p-6 md:p-10 space-y-12">
          
          {/* Ciclo de Faturamento Único (Mensal) */}

          {/* Planos de Assinatura */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* FREE */}
            <div className="glass-panel p-6 md:p-8 rounded-[24px] border border-white/5 flex flex-col relative opacity-70 hover:opacity-100 transition-opacity">
              <div className="text-[#9CA3D4] font-black tracking-widest text-sm uppercase mb-2">FREE</div>
              <div className="text-4xl font-black text-white mb-6">Grátis</div>
              <ul className="space-y-4 mb-8 flex-1">
                <li className="flex items-center gap-3 text-xs text-white font-bold"><Check size={14} className="text-primary shrink-0" /> 50 Spark Credits Iniciais</li>
                <li className="flex items-center gap-3 text-xs text-[#9CA3D4]"><Check size={14} className="text-primary shrink-0" /> 25 Spark Credits/mês</li>
                <li className="flex items-center gap-3 text-xs text-[#9CA3D4]"><Check size={14} className="text-primary shrink-0" /> +5 Créditos Diários</li>
                <li className="flex items-center gap-3 text-xs text-[#9CA3D4]"><Check size={14} className="text-primary shrink-0" /> Monitoramento de até 3 moedas</li>
                <li className="flex items-center gap-3 text-xs text-[#9CA3D4]"><Check size={14} className="text-primary shrink-0" /> Histórico de 3 sinais</li>
                <li className="flex items-center gap-3 text-xs text-[#9CA3D4]/40 line-through"><X size={14} className="text-destructive/40 shrink-0" /> Nexus Executor - em breve</li>
                <li className="flex items-center gap-3 text-xs text-[#9CA3D4]/40 line-through"><X size={14} className="text-destructive/40 shrink-0" /> Conexão por API - em breve</li>
              </ul>
              <Button disabled={currentPlan === 'FREE'} onClick={() => currentPlan !== 'FREE' && handleCheckout('free')} className={`w-full font-black uppercase tracking-wider ${currentPlan === 'FREE' ? 'bg-[#141432] text-[#9CA3D4]' : 'bg-gray-500/10 text-gray-400 border border-gray-500/30 hover:bg-gray-500/20'}`}>
                {currentPlan === 'FREE' ? 'Plano Atual' : 'Downgrade'}
              </Button>
            </div>

            {/* PLUS */}
            <div className="glass-panel p-6 md:p-8 rounded-[24px] border border-white/10 flex flex-col relative">
              <div className="text-[#00D1FF] font-black tracking-widest text-sm uppercase mb-2">PLUS</div>
              <div className="text-4xl font-black text-white mb-2">
                R$ {plusPrice.price}
                <span className="text-lg text-[#9CA3D4] font-bold">/mês</span>
              </div>
              <div className="text-[10px] text-[#00D1FF] font-black uppercase tracking-wider mb-2">{plusPrice.detail}</div>
              <div className="text-xs text-[#9CA3D4] mb-6">Para analistas manuais</div>
              <ul className="space-y-4 mb-8 flex-1">
                <li className="flex items-center gap-3 text-xs text-white font-bold"><Check size={14} className="text-[#00D1FF] shrink-0" /> 100 Spark Credits/mês</li>
                <li className="flex items-center gap-3 text-xs text-white font-bold"><Check size={14} className="text-[#00D1FF] shrink-0" /> +20 Créditos Diários</li>
                <li className="flex items-center gap-3 text-xs text-white"><Check size={14} className="text-[#00D1FF] shrink-0" /> Monitoramento de até 10 moedas</li>
                <li className="flex items-center gap-3 text-xs text-white"><Check size={14} className="text-[#00D1FF] shrink-0" /> Análise de Fundamentos Completa</li>
                <li className="flex items-center gap-3 text-xs text-white font-bold"><Check size={14} className="text-[#00D1FF] shrink-0" /> Nexus Alpha Radar: limite de 5 moedas</li>
                <li className="flex items-center gap-3 text-xs text-[#9CA3D4]/40 line-through"><X size={14} className="text-destructive/40 shrink-0" /> ICO & Pre-Sales Scanner</li>
              </ul>
              <Button onClick={() => handleCheckout(getCheckoutPlanType('plus'))} disabled={loadingPlan !== null || currentPlan === 'PLUS'} className={`w-full font-black uppercase tracking-wider ${currentPlan === 'PLUS' ? 'bg-[#141432] text-[#00D1FF]' : 'bg-[#00D1FF]/10 text-[#00D1FF] border border-[#00D1FF]/30 hover:bg-[#00D1FF]/20'}`}>
                {isPlusLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {currentPlan === 'PLUS' ? 'Plano Atual' : 'Assinar Plus'}
              </Button>
            </div>

            {/* PRO */}
            <div className="glass-panel p-6 md:p-8 rounded-[24px] border border-[#4F46E5] flex flex-col relative shadow-[0_0_40px_rgba(79,70,229,0.2)]">
              <div className="absolute -top-3 inset-x-0 flex justify-center">
                <span className="bg-[#4F46E5] text-white text-[10px] font-black uppercase tracking-widest px-3 py-1 rounded-full">
                  Mais Popular
                </span>
              </div>
              <div className="text-[#4F46E5] font-black tracking-widest text-sm uppercase mb-2 flex items-center gap-2">
                PRO <Star size={14} className="fill-[#4F46E5]" />
              </div>
              <div className="text-4xl font-black text-white mb-2">
                R$ {proPrice.price}
                <span className="text-lg text-[#9CA3D4] font-bold">/mês</span>
              </div>
              <div className="text-[10px] text-[#4F46E5] font-black uppercase tracking-wider mb-2">{proPrice.detail}</div>
              <div className="text-xs text-[#9CA3D4] mb-6">Para traders ativos</div>
              <ul className="space-y-4 mb-8 flex-1">
                <li className="flex items-center gap-3 text-xs text-white font-bold"><Check size={14} className="text-[#4F46E5] shrink-0" /> 300 Spark Credits/mês</li>
                <li className="flex items-center gap-3 text-xs text-white font-bold"><Check size={14} className="text-[#4F46E5] shrink-0" /> +30 Créditos Diários</li>
                <li className="flex items-center gap-3 text-xs text-white"><Check size={14} className="text-[#4F46E5] shrink-0" /> Monitoramento de até 30 moedas</li>
                <li className="flex items-center gap-3 text-xs text-white font-bold"><Check size={14} className="text-[#4F46E5] shrink-0" /> Nexus Alpha Radar: acesso ilimitado</li>
                <li className="flex items-center gap-3 text-xs text-white font-bold"><Check size={14} className="text-[#4F46E5] shrink-0" /> ICO & Pre-Sales Scanner</li>
                <li className="flex items-center gap-3 text-xs text-[#9CA3D4]/40 line-through"><X size={14} className="text-destructive/40 shrink-0" /> Executor Automático (Admin apenas)</li>
              </ul>
              <Button onClick={() => handleCheckout(getCheckoutPlanType('pro'))} disabled={loadingPlan !== null || currentPlan === 'PRO'} className={`w-full font-black uppercase tracking-wider ${currentPlan === 'PRO' ? 'bg-[#141432] text-[#4F46E5]' : 'bg-[#4F46E5] text-white hover:bg-[#4338ca] shadow-[0_4px_20px_rgba(79,70,229,0.4)]'}`}>
                {isProLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {currentPlan === 'PRO' ? 'Plano Atual' : 'Assinar Pro'}
              </Button>
            </div>
          </div>

          <div className="h-px w-full bg-gradient-to-r from-transparent via-[#4F46E5]/30 to-transparent my-10" />

          {/* Spark Credits Avulsos */}
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="w-10 h-10 rounded-xl bg-[#00D1FF]/10 flex items-center justify-center">
                <Zap size={20} className="text-[#00D1FF]" />
              </div>
              <div>
                <h3 className="text-xl md:text-2xl font-black text-white uppercase tracking-wider">
                  Spark Credits
                </h3>
                <p className="text-xs text-[#9CA3D4]">Compre créditos avulsos que não expiram para usar no Scanner e Análises</p>
              </div>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="glass-panel p-4 rounded-xl border border-white/5 flex flex-col items-center text-center hover:bg-white/5 transition-colors cursor-pointer">
                <div className="text-2xl font-black text-white">100</div>
                <div className="text-[10px] text-[#9CA3D4] uppercase tracking-widest font-bold mb-4">Créditos</div>
                <div className="text-sm font-bold text-white mb-4">R$ 25,00</div>
                <Button onClick={() => handleCheckout('credits100')} disabled={loadingPlan !== null} variant="outline" size="sm" className="w-full text-xs">
                  {loadingPlan === 'credits100' ? <Loader2 className="h-3 w-3 animate-spin" /> : "Comprar"}
                </Button>
              </div>
              <div className="glass-panel p-4 rounded-xl border border-[#00D1FF]/30 flex flex-col items-center text-center hover:bg-[#00D1FF]/5 transition-colors cursor-pointer relative overflow-hidden">
                <div className="absolute top-0 right-0 bg-[#00D1FF] text-black text-[9px] font-black px-2 py-0.5 rounded-bl-lg">POPULAR</div>
                <div className="text-2xl font-black text-[#00D1FF]">300</div>
                <div className="text-[10px] text-[#00D1FF] uppercase tracking-widest font-bold mb-4">Créditos</div>
                <div className="text-sm font-bold text-white mb-4">R$ 65,00</div>
                <Button onClick={() => handleCheckout('credits300')} disabled={loadingPlan !== null} size="sm" className="w-full text-xs bg-[#00D1FF]/20 text-[#00D1FF] hover:bg-[#00D1FF]/30 border-0">
                  {loadingPlan === 'credits300' ? <Loader2 className="h-3 w-3 animate-spin" /> : "Comprar"}
                </Button>
              </div>
              <div className="glass-panel p-4 rounded-xl border border-white/5 flex flex-col items-center text-center hover:bg-white/5 transition-colors cursor-pointer">
                <div className="text-2xl font-black text-white">500</div>
                <div className="text-[10px] text-[#9CA3D4] uppercase tracking-widest font-bold mb-4">Créditos</div>
                <div className="text-sm font-bold text-white mb-4">R$ 95,00</div>
                <Button onClick={() => handleCheckout('credits500')} disabled={loadingPlan !== null} variant="outline" size="sm" className="w-full text-xs">
                  {loadingPlan === 'credits500' ? <Loader2 className="h-3 w-3 animate-spin" /> : "Comprar"}
                </Button>
              </div>
              <div className="glass-panel p-4 rounded-xl border border-[#7C3AED]/30 flex flex-col items-center text-center hover:bg-[#7C3AED]/5 transition-colors cursor-pointer relative">
                <div className="text-2xl font-black text-[#7C3AED]">1.500</div>
                <div className="text-[10px] text-[#7C3AED] uppercase tracking-widest font-bold mb-4">Créditos</div>
                <div className="text-sm font-bold text-white mb-4">R$ 250,00</div>
                <Button onClick={() => handleCheckout('credits1500')} disabled={loadingPlan !== null} size="sm" className="w-full text-xs bg-[#7C3AED]/20 text-[#7C3AED] hover:bg-[#7C3AED]/30 border-0">
                  {loadingPlan === 'credits1500' ? <Loader2 className="h-3 w-3 animate-spin" /> : "Comprar"}
                </Button>
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
};
