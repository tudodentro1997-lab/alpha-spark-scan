import { 
  ArrowLeft, ShieldAlert, ShieldCheck, CheckCircle2, 
  XCircle, AlertTriangle, ExternalLink, Activity, Lock, 
  Files, PieChart, Flame, Clock, 
  Info, AlertCircle, FileText, TrendingUp
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ICOAnalysisResult } from "@/lib/ico-analyzer";
import { useI18n } from "@/lib/i18n";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useState } from "react";
import { getUserFacingDecisionReason, getUserFacingIcoVerdict, getUserFacingPublicText } from "@/lib/public-messages";

interface ICODetailViewProps {
  ico: ICOAnalysisResult;
  onBack: () => void;
}

export function ICODetailView({ ico, onBack }: ICODetailViewProps) {
  const { t } = useI18n();
  const [activeSubTab, setActiveSubTab] = useState("overview");

  // Helpers
  const renderLink = (label: string, url: string | null, isRequired: boolean = true) => {
    if (!url) {
      return (
        <div className="flex items-center justify-between p-3.5 bg-destructive/5 rounded-xl border border-destructive/20 hover:bg-destructive/10 transition-all">
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-foreground">{label}</span>
            <span className="text-[10px] text-muted-foreground">{isRequired ? "Não localizado nas fontes consultadas" : "Referência complementar não localizada"}</span>
          </div>
          <span className="flex items-center gap-1.5 text-xs font-black text-destructive bg-destructive/10 px-2.5 py-1 rounded-lg border border-destructive/25 uppercase tracking-wider">
            <XCircle size={13} /> Não encontrado
          </span>
        </div>
      );
    }
    return (
      <div className="flex items-center justify-between p-3.5 bg-primary/5 rounded-xl border border-primary/20 hover:bg-primary/10 transition-all">
        <div className="flex flex-col">
          <span className="text-sm font-semibold text-foreground">{label}</span>
          <span className="text-[10px] text-primary/80">Link informado pelo projeto ou pela fonte consultada.</span>
        </div>
        <a 
          href={url} 
          target="_blank" 
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-xs font-black text-primary bg-primary/10 hover:bg-primary/25 px-2.5 py-1 rounded-lg border border-primary/30 transition-all"
        >
          <CheckCircle2 size={13} /> Abrir <ExternalLink size={11} className="ml-0.5 opacity-80" />
        </a>
      </div>
    );
  };

  const getAggregatorLabel = (url: string | null) => {
    if (!url) return "Listagem de Agregador";
    const lower = url.toLowerCase();
    if (lower.includes("dexscreener.com")) return "Par no DexScreener";
    if (lower.includes("cryptorank.io")) return "Página no CryptoRank";
    if (lower.includes("foundico.com")) return "Página no Foundico";
    if (lower.includes("icodrops.com")) return "Página no ICODrops";
    return "Listagem Complementar";
  };

  const getVerdictGradient = (verdict: string) => {
    const v = (verdict || "").toUpperCase();
    if (v.includes("RISCO ELEVADO") || v.includes("EVITAR")) return "from-destructive/15 via-destructive/5 to-transparent border-destructive/30 text-destructive";
    if (v.includes("AGUARDAR") || v.includes("DADOS INSUFICIENTES") || v.includes("INCONCLUSIVA")) return "from-warning/15 via-warning/5 to-transparent border-warning/30 text-warning";
    return "from-primary/10 via-primary/5 to-transparent border-primary/20 text-primary";
  };

  const getEvidenceTone = (status: string) => {
    if (status === "verified") return "text-success border-success/25 bg-success/10";
    if (status === "present") return "text-primary border-primary/25 bg-primary/10";
    if (status === "weak") return "text-warning border-warning/25 bg-warning/10";
    if (status === "suspicious") return "text-warning border-warning/25 bg-warning/10";
    return "text-muted-foreground border-border/40 bg-card/30";
  };

  const hardBlockers = ico.hardBlockers || ico.dueDiligence?.hardBlockers || [];
  const evidence = ico.evidence || ico.dueDiligence?.evidence || [];
  const publicVerdict = getUserFacingIcoVerdict(ico.verdict);
  const riskLabel = ({
    "CRÍTICO": "Elevado na triagem",
    "CRITICO": "Elevado na triagem",
    ALTO: "Elevado na triagem",
    "MÉDIO": "Moderado na triagem",
    MEDIO: "Moderado na triagem",
    BAIXO: "Sem alerta elevado identificado",
    DESCONHECIDO: "Sem classificação disponível",
  } as Record<string, string>)[ico.security?.rugPullRisk || "DESCONHECIDO"] || "Sem classificação disponível";
  const statusLabel = ({
    "PRÉ-ICO": "Pré-venda",
    "ICO ATIVO": "Oferta ativa",
    FINALIZADO: "Finalizado",
    DEX_NEW_LISTING: "Nova listagem em DEX",
    MARKET_TRENDING: "Em destaque no mercado",
    AGUARDANDO_DADOS: "Aguardando dados",
  } as Record<string, string>)[ico.status] || "Status não informado";
  const categoryCode = String(ico.category || "").trim();
  const categoryLabel = ({
    DEX_NEW_LISTING: "Nova listagem em DEX",
    FUNDING_DISCOVERY: "Rodada de financiamento",
    MARKET_DISCOVERY: "Projeto recém-identificado",
    MARKET_TRENDING: "Projeto em destaque no mercado",
  } as Record<string, string>)[categoryCode.toUpperCase()]
    || getUserFacingPublicText(categoryCode, "Categoria não informada");
  const blockchainLabel = /^(?:n\/?a|unknown|null|undefined|-)$/i.test(String(ico.blockchain || "").trim())
    ? "Não informada"
    : getUserFacingPublicText(ico.blockchain, "Não informada");
  const description = getUserFacingPublicText(ico.description, "Descrição não disponível. Consulte as fontes oficiais do projeto.");
  const rawTokenomics = !ico.institutionalData?.isSimulated ? ico.institutionalData?.tokenomicsChart : null;
  const tokenomicsChart = rawTokenomics && Object.values(rawTokenomics).every((value) => Number.isFinite(value) && value >= 0 && value <= 100)
    ? rawTokenomics
    : null;
  const formatPublicPercent = (value: unknown) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100 ? `${parsed}%` : "Indisponível";
  };
  const formatTax = (value: unknown) => {
    const parsed = value === null || value === undefined || value === "" ? Number.NaN : Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? `${(parsed * 100).toFixed(1)}%` : "Indisponível";
  };
  const goPlus = ico.security?.goPlusData;
  const goPlusBuyTax = formatTax(goPlus?.buyTax);
  const goPlusSellTax = formatTax(goPlus?.sellTax);
  const goPlusTaxIsHigh = [goPlus?.buyTax, goPlus?.sellTax].some((value) => Number.isFinite(Number(value)) && Number(value) >= 0.1);
  const publicGoPlusStatus = goPlus?.isScam === true
    ? "Alerta de risco identificado"
    : ico.security?.historyStatus === "UNAVAILABLE"
      ? "Histórico de alertas indisponível"
    : goPlus?.isScam === false
      ? "Sem alerta nesta verificação"
      : "Resultado indisponível";
  const evidenceStatusLabel = (status: string) => ({
    verified: "Fonte verificada",
    present: "Encontrado",
    weak: "Parcial",
    suspicious: "Requer atenção",
    missing: "Não encontrado",
  } as Record<string, string>)[status] || "Não informado";

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-6 max-w-none w-full">
      {/* Header Bar */}
      <div className="flex items-center gap-4 bg-[#141432]/40 p-4 rounded-2xl border border-border/40 backdrop-blur-xl">
        <Button 
          variant="ghost" 
          size="icon"
          onClick={onBack}
          className="rounded-xl hover:bg-[#4F46E5]/15 text-[#9CA3D4] hover:text-white shrink-0 border border-border/40"
        >
          <ArrowLeft size={20} />
        </Button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl md:text-2xl font-black text-white tracking-tight">
              {ico.name}
            </h2>
            <span className="text-sm font-bold text-muted-foreground bg-[#0a0a1a]/60 px-2 py-0.5 rounded-lg border border-border/30">
              {ico.symbol}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] font-medium text-muted-foreground">
            <span className="bg-[#4F46E5]/10 text-[#00D1FF] px-2 py-0.5 rounded-md border border-[#4F46E5]/20">{categoryLabel}</span>
            <span className="bg-secondary/40 text-secondary-foreground px-2 py-0.5 rounded-md border border-border/40">{blockchainLabel}</span>
            <span className="bg-card border border-border/50 px-2 py-0.5 rounded-md tracking-wider text-[9px] font-black">{statusLabel}</span>
          </div>
        </div>
      </div>

      {ico.security?.historyStatus === "UNAVAILABLE" && (
        <p role="status" className="m-0 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm text-warning">
          Histórico de alertas indisponível. Uma consulta atual sem alerta não confirma que riscos anteriores foram resolvidos.
        </p>
      )}

      {/* Main Tabs Navigation */}
      <Tabs defaultValue="overview" value={activeSubTab} onValueChange={setActiveSubTab} className="w-full space-y-6">
        <div className="p-[1px] rounded-2xl bg-gradient-to-r from-[#4F46E5]/30 via-[#00D1FF]/20 to-transparent">
          <TabsList className="bg-[#0a0a1a]/80 border-0 p-1.5 rounded-2xl h-auto w-full flex overflow-x-auto no-scrollbar md:grid md:grid-cols-5 gap-1.5">
            <TabsTrigger 
              value="overview" 
              className="py-3 px-4 rounded-xl text-[10px] md:text-[11px] font-black uppercase tracking-widest gap-2 data-[state=active]:bg-[#4F46E5] data-[state=active]:text-white transition-all text-[#9CA3D4] hover:text-white shrink-0 whitespace-nowrap"
            >
              <Info size={14} /> Visão Geral
            </TabsTrigger>
            <TabsTrigger 
              value="security" 
              className="py-3 px-4 rounded-xl text-[10px] md:text-[11px] font-black uppercase tracking-widest gap-2 data-[state=active]:bg-[#4F46E5] data-[state=active]:text-white transition-all text-[#9CA3D4] hover:text-white shrink-0 whitespace-nowrap"
            >
              <Lock size={14} /> Contrato & Auditoria
            </TabsTrigger>
            <TabsTrigger 
              value="tokenomics" 
              className="py-3 px-4 rounded-xl text-[10px] md:text-[11px] font-black uppercase tracking-widest gap-2 data-[state=active]:bg-[#4F46E5] data-[state=active]:text-white transition-all text-[#9CA3D4] hover:text-white shrink-0 whitespace-nowrap"
            >
              <PieChart size={14} /> Distribuição
            </TabsTrigger>
            <TabsTrigger 
              value="hype" 
              className="py-3 px-4 rounded-xl text-[10px] md:text-[11px] font-black uppercase tracking-widest gap-2 data-[state=active]:bg-[#4F46E5] data-[state=active]:text-white transition-all text-[#9CA3D4] hover:text-white shrink-0 whitespace-nowrap"
            >
              <Flame size={14} /> Comunidade
            </TabsTrigger>
            <TabsTrigger 
              value="links" 
              className="py-3 px-4 rounded-xl text-[10px] md:text-[11px] font-black uppercase tracking-widest gap-2 data-[state=active]:bg-[#4F46E5] data-[state=active]:text-white transition-all text-[#9CA3D4] hover:text-white shrink-0 whitespace-nowrap"
            >
              <Files size={14} /> Documentação
            </TabsTrigger>
          </TabsList>
        </div>

        {/* Tab 1: Visão Geral */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              {/* Veredito Premium Banner */}
              <div className={`glass-premium p-8 rounded-3xl border-2 bg-gradient-to-br ${getVerdictGradient(publicVerdict)} text-center relative overflow-hidden`}>
                <div className="absolute inset-0 bg-[#4F46E5]/5 blur-3xl pointer-events-none" />
                <h3 className="text-[10px] font-black uppercase tracking-[0.25em] opacity-70 mb-2">{t("final_verdict_analysis")}</h3>
                <div className="text-3xl md:text-5xl font-black mb-4 drop-shadow-md tracking-tight uppercase">
                  {publicVerdict}
                </div>
              </div>

              {/* Descrição Narrativa */}
              <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <h3 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">
                    <ShieldCheck size={16} className="text-primary" /> Matriz de Evidencia
                  </h3>
                  <span className="text-[10px] text-muted-foreground font-bold uppercase">
                    {hardBlockers.length > 0
                      ? "A triagem encontrou itens que precisam ser conferidos nas fontes originais."
                      : "Resumo automático das informações públicas encontradas; ausência de alertas não confirma segurança ou legitimidade."}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="p-4 rounded-2xl bg-[#0a0a1a]/60 border border-border/40">
                    <span className="text-[9px] text-muted-foreground font-black uppercase tracking-widest">Classificação da triagem</span>
                    <div className={`text-sm font-black mt-2 ${["ALTO", "CRÍTICO", "CRITICO"].includes(ico.security?.rugPullRisk || "") ? "text-warning" : "text-muted-foreground"}`}>{riskLabel}</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#0a0a1a]/60 border border-border/40">
                    <span className="text-[9px] text-muted-foreground font-black uppercase tracking-widest">Evidências consultadas</span>
                    <div className="text-sm font-black mt-2 text-white">{evidence.length || "Indisponível"}</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#0a0a1a]/60 border border-border/40">
                    <span className="text-[9px] text-muted-foreground font-black uppercase tracking-widest">Fontes identificadas</span>
                    <div className="text-sm font-black mt-2 text-white">{evidence.length || "Indisponível"}</div>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Estas faixas resumem dados públicos disponíveis; não são probabilidades de fraude, segurança ou retorno. Ausência de dados não prova fraude.
                </p>

                {hardBlockers.length > 0 && (
                  <div className="rounded-2xl border border-destructive/25 bg-destructive/10 p-4 space-y-2">
                    <h4 className="text-xs font-black text-destructive uppercase tracking-widest flex items-center gap-2">
                      <ShieldAlert size={15} /> Bloqueadores de Due Diligence
                    </h4>
                    {hardBlockers.map((blocker, idx) => (
                      <div key={`${blocker.code}-${idx}`} className="text-xs text-destructive/90 flex items-start gap-2">
                        <XCircle size={13} className="mt-0.5 shrink-0" />
                        <span><strong>{blocker.severity === "critical" ? "Crítico" : "Alto"}:</strong> {getUserFacingDecisionReason(blocker.message, "Sinal de risco encontrado; confira a fonte original.")}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="glass-premium p-6 rounded-3xl space-y-4 border border-border/30">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Activity size={18} className="text-primary" /> Análise Qualitativa
                </h3>
                <p className="text-muted-foreground text-sm leading-relaxed whitespace-pre-line">
                  {description}
                </p>
                
                {/* Consensus source count badge if available */}
              </div>
            </div>

            {/* Sidebar Overview Stats */}
            <div className="space-y-6">
              {/* Alerts Box */}
              {(ico.risks.length > 0 || ico.missingLinks.length > 0 || hardBlockers.length > 0) ? (
                <div className="glass-premium p-6 rounded-3xl border-l-4 border-l-destructive bg-destructive/5 border-destructive/20">
                  <h3 className="text-sm font-black text-destructive tracking-wider flex items-center gap-2 mb-4">
                    <AlertTriangle size={18} />
                    Informações que exigem atenção
                  </h3>
                  <ul className="space-y-3">
                    {ico.missingLinks.length > 0 && (
                      <li className="flex items-start gap-2 text-xs text-destructive font-semibold leading-relaxed">
                        <XCircle size={15} className="shrink-0 mt-0.5" />
                        Faltam {ico.missingLinks.length} links para consulta nas fontes do projeto.
                      </li>
                    )}
                    {hardBlockers.map((blocker, i) => (
                      <li key={`blocker-${blocker.code}-${i}`} className="flex items-start gap-2 text-xs text-destructive/90 leading-relaxed">
                        <AlertTriangle size={15} className="shrink-0 mt-0.5 opacity-80" />
                        {getUserFacingDecisionReason(blocker.message, "Alerta de risco identificado; consulte a fonte original.")}
                      </li>
                    ))}
                    {ico.risks.map((riskText, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs text-destructive/90 leading-relaxed">
                        <AlertTriangle size={15} className="shrink-0 mt-0.5 opacity-80" />
                        {getUserFacingDecisionReason(riskText, "Alerta de risco identificado; consulte a fonte original.")}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="glass-premium p-6 rounded-3xl border-l-4 border-l-warning bg-warning/5 border-warning/20 text-warning flex items-start gap-3">
                  <Info size={22} className="shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-black tracking-wider mb-1">Nenhum alerta identificado</h4>
                    <p className="text-xs text-warning/90 leading-relaxed">
                      As verificações disponíveis não sinalizaram alertas. Isso não certifica a segurança do contrato ou do projeto.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </TabsContent>

        {/* Tab 2: Contrato & Auditoria */}
        <TabsContent value="security" className="space-y-6">
          {/* Educação de Risco inteligente */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-[#141432]/40 p-4 rounded-2xl border border-border/40 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-primary/10 border border-primary/20 text-primary shrink-0">
                <ShieldCheck size={16} />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white mb-0.5">Auditoria de contrato</h4>
                <p className="text-[10px] text-muted-foreground leading-relaxed">
                  Indica se uma auditoria externa foi identificada nas fontes consultadas. A ausência de auditoria limita a revisão, mas não comprova fraude.
                </p>
              </div>
            </div>

            <div className="bg-[#141432]/40 p-4 rounded-2xl border border-border/40 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-[#00D1FF]/10 border border-[#00D1FF]/20 text-[#00D1FF] shrink-0">
                <AlertCircle size={16} />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white mb-0.5">Verificação de venda</h4>
                <p className="text-[10px] text-muted-foreground leading-relaxed">
                  A consulta automatizada procura sinais de restrição à venda. O resultado depende da cobertura da fonte e não substitui uma revisão independente do contrato.
                </p>
              </div>
            </div>

            <div className="bg-[#141432]/40 p-4 rounded-2xl border border-border/40 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive shrink-0">
                <ShieldAlert size={16} />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white mb-0.5">Permissões administrativas</h4>
                <p className="text-[10px] text-muted-foreground leading-relaxed">
                  Mostra sinais de permissões para criar tokens ou administrar o contrato. Renúncia de propriedade, quando indicada, não elimina outros riscos.
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              {/* GoPlus Data */}
              {ico.security.goPlusData && (
                <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-5">
                  <div className="flex items-center justify-between border-b border-border/30 pb-3">
                    <span className="text-sm font-bold text-white flex items-center gap-2">
                      <ShieldCheck size={18} className="text-primary" /> Auditoria Avançada On-Chain (GoPlus)
                    </span>
                    <span className={`text-[10px] font-black px-2.5 py-1 rounded-lg border tracking-wider ${
                      goPlus.isScam === true
                        ? "bg-destructive/20 text-destructive border-destructive/30"
                        : "bg-warning/10 text-warning border-warning/30"
                    }`}>
                      {publicGoPlusStatus}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col gap-1">
                      <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest">Restrição de venda</span>
                      <span className={`text-xs font-black ${goPlus.isHoneypot === true ? "text-destructive" : "text-muted-foreground"}`}>
                        {goPlus.isHoneypot === true ? "Sinal identificado" : goPlus.isHoneypot === false ? "Não identificado nesta consulta" : "Sem resultado"}
                      </span>
                    </div>

                    <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col gap-1">
                      <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest">Taxa Compra/Venda</span>
                      <span className={`text-xs font-black ${goPlusTaxIsHigh ? "text-warning" : "text-muted-foreground"}`}>
                        {goPlusBuyTax} / {goPlusSellTax}
                      </span>
                    </div>

                    <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col gap-1">
                      <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest">Mint Ativo</span>
                      <span className={`text-xs font-black ${goPlus.hasMint === true ? "text-warning" : "text-muted-foreground"}`}>
                        {goPlus.hasMint === true ? "Criação de tokens permitida" : goPlus.hasMint === false ? "Não identificada nesta consulta" : "Sem resultado"}
                      </span>
                    </div>

                    <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col gap-1">
                      <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest">Dono Renunciou</span>
                      <span className={`text-xs font-black ${goPlus.ownershipRenounced === false ? "text-warning" : "text-muted-foreground"}`}>
                        {goPlus.ownershipRenounced === true ? "Renúncia indicada pela fonte" : goPlus.ownershipRenounced === false ? "Proprietário mantém permissões" : "Sem resultado"}
                      </span>
                    </div>
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    Verificação automatizada e limitada à cobertura da fonte. Um resultado sem alerta não certifica a segurança do contrato.
                  </p>
                </div>
              )}

              {/* GoPlus Data Fallback or Solana Warning */}
              {!ico.security.goPlusData && (
                <div className="glass-premium p-6 rounded-3xl border border-warning/30 bg-warning/5 space-y-3">
                  <h4 className="text-sm font-black uppercase tracking-wider text-warning flex items-center gap-2">
                    <AlertTriangle size={16} /> Auditoria Automatizada Não Disponível
                  </h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    O escaneamento automático de contrato inteligente não pôde ser realizado.
                    {ico.blockchain?.toLowerCase().includes("solana") 
                      ? " A blockchain Solana não possui suporte a verificações básicas de EVM no momento. Verifique o contrato manualmente através de ferramentas específicas como Rugcheck.xyz ou no Solscan." 
                      : " A rede atual não é suportada para verificações em lote ou o serviço externo de auditoria GoPlus está temporariamente indisponível. Proceda com cautela."}
                  </p>
                </div>
              )}

              {/* Anomalies List */}
              {ico.security.anomaliesFound.length > 0 && (
                <div className="glass-premium p-6 rounded-3xl border border-warning/20 bg-warning/5 space-y-3">
                  <h4 className="text-sm font-black uppercase tracking-wider text-warning flex items-center gap-2">
                    <AlertTriangle size={16} /> Anomalias Críticas no Contrato
                  </h4>
                  <ul className="text-xs text-warning/90 space-y-2 leading-relaxed font-semibold">
                    {ico.security.anomaliesFound.map((anomaly, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">• {getUserFacingDecisionReason(anomaly, "Sinal de atenção identificado na verificação do contrato.")}</li>
                    ))}
                  </ul>
                </div>
              )}

              {ico.security.contractRisks && ico.security.contractRisks.length > 0 && (
                <div className="glass-premium p-6 rounded-3xl border border-destructive/20 bg-destructive/5 space-y-3">
                  <h4 className="text-sm font-black uppercase tracking-wider text-destructive flex items-center gap-2">
                    <XCircle size={16} /> Riscos do Contrato
                  </h4>
                  <ul className="text-xs text-destructive/90 space-y-2 leading-relaxed font-medium">
                    {ico.security.contractRisks.map((riskText, idx) => (
                      <li key={idx} className="flex items-center gap-1.5"><XCircle size={12}/> {getUserFacingDecisionReason(riskText, "Risco identificado na verificação do contrato.")}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Sidebar Security Controls */}
            <div className="space-y-6">
              {/* Audit Status */}
              <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-4">
                <span className="text-[10px] text-muted-foreground uppercase font-black tracking-widest block">{t("audit_status")}</span>
                
                {ico.security.audited ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground bg-card/40 border border-border/40 px-3 py-2.5 rounded-xl font-bold">
                      <CheckCircle2 size={16} /> Auditoria identificada: {ico.security.auditorList.join(", ")}
                    </div>
                    
                    {/* Direct Audit Links */}
                    {ico.security.auditLinks && Object.entries(ico.security.auditLinks).map(([auditor, url]) => (
                      <a 
                        key={auditor}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 text-[10px] font-black uppercase tracking-widest bg-[#4F46E5]/10 hover:bg-[#4F46E5]/20 text-white border border-[#4F46E5]/30 px-3.5 py-3 rounded-xl transition-all group"
                      >
                        <span className="flex items-center gap-2">
                          <CheckCircle2 size={13} className="text-[#00D1FF] group-hover:scale-110 transition-transform" />
                          Relatório {auditor}
                        </span>
                        <ExternalLink size={12} className="opacity-70 group-hover:opacity-100" />
                      </a>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-warning bg-warning/5 border border-warning/20 p-3.5 rounded-xl font-bold">
                    <ShieldAlert size={16} /> Auditoria independente não identificada nas fontes consultadas.
                  </div>
                )}
              </div>

              {/* Rugpull Risk indicator */}
              <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-3">
                <span className="text-[10px] text-muted-foreground uppercase font-black tracking-widest block">Classificação da triagem automatizada</span>
                <div className={`text-xs p-3.5 rounded-xl font-black flex items-center gap-2 border ${
                  ["ALTO", "CRÍTICO", "CRITICO"].includes(ico.security.rugPullRisk) ? "bg-destructive/10 border-destructive/30 text-destructive" :
                  ["MÉDIO", "MEDIO"].includes(ico.security.rugPullRisk) ? "bg-warning/10 border-warning/30 text-warning" :
                  "bg-card/40 border-border/40 text-muted-foreground"
                }`}>
                  {["ALTO", "CRÍTICO", "CRITICO"].includes(ico.security.rugPullRisk) && <AlertTriangle size={15}/>}
                  {["MÉDIO", "MEDIO"].includes(ico.security.rugPullRisk) && <AlertCircle size={15}/>}
                  {riskLabel}
                </div>
                <p className="text-[10px] text-muted-foreground">A classificação cobre apenas os sinais consultados e não é uma certificação de segurança.</p>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* Tab 3: Tokenomics */}
        <TabsContent value="tokenomics" className="space-y-6">
          {ico.institutionalData && !ico.institutionalData.isSimulated ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Tokenomics Allocation Cards */}
                <div className="lg:col-span-2 glass-premium p-6 rounded-3xl border border-border/30 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                      <PieChart size={18} className="text-primary" /> Distribuição do token
                    </h4>
                  </div>

                  {tokenomicsChart ? (
                    <div className="space-y-4">
                      <div className="h-6 w-full rounded-2xl overflow-hidden flex text-[10px] font-black text-black select-none border border-border/30">
                        {tokenomicsChart.community > 0 && (
                          <div className="h-full bg-success flex items-center justify-center" style={{ width: `${tokenomicsChart.community}%` }} title={`Comunidade: ${formatPublicPercent(tokenomicsChart.community)}`}>
                            {formatPublicPercent(tokenomicsChart.community)}
                          </div>
                        )}
                        {tokenomicsChart.investors > 0 && (
                          <div className="h-full bg-[#00D1FF] flex items-center justify-center" style={{ width: `${tokenomicsChart.investors}%` }} title={`Investidores: ${formatPublicPercent(tokenomicsChart.investors)}`}>
                            {formatPublicPercent(tokenomicsChart.investors)}
                          </div>
                        )}
                        {tokenomicsChart.treasury > 0 && (
                          <div className="h-full bg-primary flex items-center justify-center" style={{ width: `${tokenomicsChart.treasury}%` }} title={`Tesouraria: ${formatPublicPercent(tokenomicsChart.treasury)}`}>
                            {formatPublicPercent(tokenomicsChart.treasury)}
                          </div>
                        )}
                        {tokenomicsChart.team > 0 && (
                          <div className="h-full bg-warning flex items-center justify-center" style={{ width: `${tokenomicsChart.team}%` }} title={`Equipe: ${formatPublicPercent(tokenomicsChart.team)}`}>
                            {formatPublicPercent(tokenomicsChart.team)}
                          </div>
                        )}
                        {tokenomicsChart.liquidity > 0 && (
                          <div className="h-full bg-destructive flex items-center justify-center" style={{ width: `${tokenomicsChart.liquidity}%` }} title={`Liquidez: ${formatPublicPercent(tokenomicsChart.liquidity)}`}>
                            {formatPublicPercent(tokenomicsChart.liquidity)}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5 text-xs font-semibold">
                        <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col justify-between">
                          <span className="text-success uppercase text-[8px] font-black tracking-widest flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-success"/> Comunidade</span>
                          <span className="font-black text-white text-base mt-1">{formatPublicPercent(tokenomicsChart.community)}</span>
                        </div>
                        <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col justify-between">
                          <span className="text-[#00D1FF] uppercase text-[8px] font-black tracking-widest flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-[#00D1FF]"/> Investidores</span>
                          <span className="font-black text-white text-base mt-1">{formatPublicPercent(tokenomicsChart.investors)}</span>
                        </div>
                        <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col justify-between">
                          <span className="text-primary uppercase text-[8px] font-black tracking-widest flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-primary"/> Tesouraria</span>
                          <span className="font-black text-white text-base mt-1">{formatPublicPercent(tokenomicsChart.treasury)}</span>
                        </div>
                        <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col justify-between">
                          <span className="text-warning uppercase text-[8px] font-black tracking-widest flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-warning"/> Equipe</span>
                          <span className="font-black text-white text-base mt-1">{formatPublicPercent(tokenomicsChart.team)}</span>
                        </div>
                        <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col justify-between">
                          <span className="text-destructive uppercase text-[8px] font-black tracking-widest flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-destructive"/> Liquidez em DEX</span>
                          <span className="font-black text-white text-base mt-1">{formatPublicPercent(tokenomicsChart.liquidity)}</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-warning bg-warning/5 p-4 rounded-xl border border-warning/20 font-semibold text-center leading-relaxed">
                      A distribuição de tokens não está disponível nas fontes consultadas. Sem esses dados, não é possível avaliar a concentração das alocações.
                    </div>
                  )}
                </div>

                {/* Educational Card Tokenomics */}
                <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-4 flex flex-col justify-between">
                  <h4 className="text-xs font-black uppercase tracking-widest text-[#9CA3D4]">Como avaliar a distribuição</h4>
                  <div className="bg-[#0a0a1a]/50 p-4 rounded-2xl border border-border/40 space-y-2.5 text-xs text-muted-foreground leading-relaxed">
                    <p>
                      <strong className="text-white font-bold">Concentração e desbloqueios</strong>: avalie quem controla os tokens, os prazos de vesting e o volume que pode entrar em circulação. Não existe um limite único que determine se um projeto é seguro.
                    </p>
                    <p>
                      <strong className="text-white font-bold">Liquidez</strong>: confira o valor, a concentração dos provedores e as condições de bloqueio nas fontes originais. A presença de liquidez não elimina o risco de perda.
                    </p>
                  </div>
                </div>
              </div>

              {/* Timeline de Desbloqueios */}
              <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-4">
                  <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Clock size={18} className="text-primary" /> Calendário de desbloqueios
                </h4>
                
                {ico.institutionalData.unlockTimeline && ico.institutionalData.unlockTimeline.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                    {ico.institutionalData.unlockTimeline.map((ev, i) => (
                      <div key={i} className="p-4 rounded-2xl border border-border/40 bg-[#0a0a1a]/60 flex items-start justify-between relative group hover:border-[#4F46E5]/45 transition-all">
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-mono font-bold text-muted-foreground uppercase tracking-wider block bg-secondary/35 px-2 py-0.5 rounded-lg border border-border/40 w-fit">
                            {getUserFacingPublicText(ev.date, "Data não informada")}
                          </span>
                            <h5 className="font-bold text-sm text-white">{getUserFacingPublicText(ev.event, "Evento de desbloqueio")}</h5>
                        </div>
                        <div className="text-right">
                          <span className="text-xs text-primary font-black uppercase tracking-wider bg-primary/10 px-2.5 py-1 rounded-xl border border-primary/25">
                            {formatPublicPercent(ev.percent)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                    <div className="text-xs text-warning bg-warning/5 p-4 rounded-xl border border-warning/20 font-semibold text-center leading-relaxed">
                      O cronograma de desbloqueio não está disponível nas fontes consultadas. Não é possível confirmar datas ou volumes futuros com os dados atuais.
                    </div>
                )}
              </div>
            </div>
          ) : ico.institutionalData?.isSimulated ? (
            <div className="glass-premium p-10 rounded-3xl border border-warning/30 bg-warning/5 text-center text-warning">
              <p className="font-semibold">Dados ilustrativos ocultos</p>
              <p className="mt-2 text-sm text-muted-foreground">A distribuição e o cronograma exibidos por uma simulação não representam dados confirmados deste projeto.</p>
            </div>
          ) : (
            <div className="glass-premium p-10 rounded-3xl border border-border/30 text-center text-muted-foreground">
              Sem dados tokenômicos catalogados para esta pré-venda.
            </div>
          )}
        </TabsContent>

        {/* Tab 4: Atividade pública */}
        <TabsContent value="hype" className="space-y-6">
          {ico.institutionalData && !ico.institutionalData.isSimulated ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Heatmap Metrics */}
              <div className="lg:col-span-2 glass-premium p-6 rounded-3xl border border-border/30 space-y-6">
                <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Flame size={18} className="text-primary" /> Atividade pública
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 bg-[#0a0a1a]/60 rounded-2xl border border-border/40 space-y-2">
                    <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest block">Menções em 24 horas</span>
                    <div className="flex items-baseline gap-1">
                      <span className="text-sm font-black text-white">{Number.isFinite(ico.institutionalData.socialHeatmap.twitterVolume) ? ico.institutionalData.socialHeatmap.twitterVolume?.toLocaleString() : "Não disponível"}</span>
                    </div>
                  </div>

                  <div className="p-4 bg-[#0a0a1a]/60 rounded-2xl border border-border/40 space-y-2">
                    <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest block">Sentimento Social</span>
                    <span className="text-sm font-black text-muted-foreground">
                      {{ Bullish: "Positivo", Bearish: "Negativo", Neutral: "Neutro", Unavailable: "Não disponível" }[ico.institutionalData.socialHeatmap.sentiment] || "Não disponível"}
                    </span>
                  </div>

                  <div className="p-4 bg-[#0a0a1a]/60 rounded-2xl border border-border/40 space-y-2">
                    <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest block">Contas automatizadas</span>
                    <span className="text-sm font-black text-muted-foreground">
                      {{ Normal: "Sem alerta identificado", "High (Suspicious)": "Sinais de atividade automatizada", Unavailable: "Não verificado" }[ico.institutionalData.socialHeatmap.botActivity] || "Não verificado"}
                    </span>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">Não há métricas sociais verificáveis disponíveis para esta consulta. Ausência de dados não indica atividade normal ou suspeita.</p>
              </div>

              {/* Explicação de Fraudes de Engajamento */}
              <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-4 flex flex-col justify-between">
                <div>
                  <h4 className="text-xs font-black uppercase tracking-widest text-[#9CA3D4] mb-2">Leitura de comunidade</h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Volume de menções e sentimento variam por fonte e não comprovam legitimidade, adoção ou valor futuro.
                  </p>
                </div>
                
                <div className="p-4 rounded-2xl bg-[#0a0a1a]/70 border border-border/40 text-xs text-muted-foreground flex gap-2">
                  <AlertCircle size={20} className="shrink-0 text-[#00D1FF]" />
                  <p>
                    <strong className="text-white">Importante:</strong> confira métricas sociais na fonte original e considere-as junto com os dados do contrato e da liquidez.
                  </p>
                </div>
              </div>
            </div>
          ) : ico.institutionalData?.isSimulated ? (
            <div className="glass-premium p-10 rounded-3xl border border-warning/30 bg-warning/5 text-center text-warning">
              <p className="font-semibold">Métricas ilustrativas ocultas</p>
              <p className="mt-2 text-sm text-muted-foreground">Esta consulta não contém dados sociais confirmados para o projeto.</p>
            </div>
          ) : (
            <div className="glass-premium p-10 rounded-3xl border border-border/30 text-center text-muted-foreground">
              Não há métricas sociais verificáveis disponíveis para esta consulta.
            </div>
          )}
        </TabsContent>

        {/* Tab 5: Documentação & Links */}
        <TabsContent value="links" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Links Grid */}
            <div className="lg:col-span-2 glass-premium p-6 rounded-3xl border border-border/30 space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-border/30 pb-3 mb-4">
                <Files size={18} className="text-primary" /> Links do projeto e fontes
              </h3>
              
              <div className="space-y-3">
                {renderLink(t("website") || "Website Oficial", ico.links.website)}
                {renderLink("Whitepaper / Docs", ico.links.whitepaper)}
                {renderLink("Twitter (X) Oficial", ico.links.twitter)}
                {renderLink("Telegram da Comunidade", ico.links.telegram)}
                {renderLink(getAggregatorLabel(ico.links.cryptototem), ico.links.cryptototem, false)}
              </div>

              {evidence.length > 0 && (
                <div className="pt-4 mt-4 border-t border-border/30 space-y-2">
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Evidências do dossiê</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {evidence.map((item) => (
                      <div key={item.key} className={`rounded-xl border p-3 text-xs ${getEvidenceTone(item.status)}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black uppercase tracking-wider">{getUserFacingPublicText(item.label, "Verificação")}</span>
                          <span className="text-[10px]">{evidenceStatusLabel(item.status)}</span>
                        </div>
                        <div className="text-[10px] opacity-80 mt-1">
                          {evidenceStatusLabel(item.status)} · {item.source === "system" ? "Verificação automática" : getUserFacingPublicText(item.source, "Fonte consultada")}
                        </div>
                        {item.risk && <div className="text-[10px] mt-1 font-semibold">{getUserFacingPublicText(item.risk, "Consulte a fonte original para detalhes.")}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Missing Links risk explanation */}
            <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-4">
              <h4 className="text-xs font-black uppercase tracking-widest text-[#9CA3D4]">Importância da Transparência</h4>
              
              <div className="space-y-4 text-xs text-muted-foreground leading-relaxed">
                <p>
                  Canais oficiais ajudam a consultar as informações divulgadas pelo próprio projeto, mas sua existência não confirma a legitimidade do ativo.
                </p>
                
                {ico.missingLinks.length > 0 ? (
                  <div className="p-4 bg-destructive/5 border border-destructive/20 text-destructive rounded-2xl flex gap-2">
                    <ShieldAlert size={26} className="shrink-0 mt-0.5" />
                    <div>
                      <strong className="block mb-1 font-bold">Faltam canais oficiais</strong>
                      A ausência de links oficiais é um sinal de alerta, mas não prova fraude por si só. Verifique a equipe, o contrato e as condições de liquidez antes de considerar o projeto.
                    </div>
                  </div>
                ) : (
                  <div className="p-4 bg-success/5 border border-success/20 text-success rounded-2xl flex gap-2">
                    <ShieldCheck size={20} className="shrink-0" />
                    <div>
                      <strong className="block mb-0.5 font-bold">Canais oficiais disponíveis</strong>
                      Os links declarados podem ser verificados. Isso não substitui a análise do contrato, da equipe e da liquidez.
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </TabsContent>
      </Tabs>

      {/* ISENÇÃO DE RESPONSABILIDADE */}
      <div className="p-5 rounded-2xl bg-secondary/15 border border-border/40 text-center">
        <p className="text-[10px] text-muted-foreground max-w-3xl mx-auto leading-relaxed">
          <strong className="block mb-1 text-foreground/70 uppercase tracking-widest text-[9px] font-black">{t("disclaimer_title")}:</strong>
          {t("disclaimer_text")}
        </p>
      </div>
    </div>
  );
}
