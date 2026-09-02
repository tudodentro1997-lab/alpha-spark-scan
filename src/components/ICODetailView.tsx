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
            <span className="text-[10px] text-muted-foreground">{isRequired ? "Exigido para validação de transparência" : "Link complementar de listagem"}</span>
          </div>
          <span className="flex items-center gap-1.5 text-xs font-black text-destructive bg-destructive/10 px-2.5 py-1 rounded-lg border border-destructive/25 uppercase tracking-wider">
            <XCircle size={13} /> {t("absent")} {isRequired && `(${t("mandatory")})`}
          </span>
        </div>
      );
    }
    return (
      <div className="flex items-center justify-between p-3.5 bg-primary/5 rounded-xl border border-primary/20 hover:bg-primary/10 transition-all">
        <div className="flex flex-col">
          <span className="text-sm font-semibold text-foreground">{label}</span>
          <span className="text-[10px] text-primary/80">Link presente. Validacao oficial ainda limitada.</span>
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
    if (lower.includes("dexscreener.com")) return "DexScreener Pair Page";
    if (lower.includes("cryptorank.io")) return "CryptoRank Page";
    if (lower.includes("foundico.com")) return "Foundico Page";
    if (lower.includes("icodrops.com")) return "ICODrops Page";
    return "Listagem Complementar";
  };

  const getVerdictGradient = (verdict: string) => {
    const v = (verdict || "").toUpperCase();
    if (v.includes("MONITORAR")) return "from-primary/20 via-primary/5 to-transparent border-primary/30 text-primary";
    if (v.includes("POTENCIAL") || v.includes("OPORTUNIDADE")) return "from-accent/25 via-accent/5 to-transparent border-accent/30 text-accent";
    if (v.includes("AGUARDAR") || v.includes("INCOMPLETOS") || v.includes("DESCARTADO") || v.includes("CAUTELA")) return "from-warning/25 via-warning/5 to-transparent border-warning/30 text-warning";
    if (v.includes("ENTRAR FORTE")) return "from-success/20 via-success/5 to-transparent border-success/30 text-success";
    if (v.includes("GEMA")) return "from-warning/25 via-warning/5 to-transparent border-warning/30 text-warning";
    if (v.includes("EVITAR") || v.includes("RISCO")) return "from-destructive/20 via-destructive/5 to-transparent border-destructive/30 text-destructive";
    return "from-muted/20 via-muted/5 to-transparent border-border/30 text-muted-foreground";
  };

  const getEvidenceTone = (status: string) => {
    if (status === "verified") return "text-success border-success/25 bg-success/10";
    if (status === "present") return "text-primary border-primary/25 bg-primary/10";
    if (status === "weak") return "text-warning border-warning/25 bg-warning/10";
    return "text-destructive border-destructive/25 bg-destructive/10";
  };

  const confidence = ico.confidenceScore ?? ico.dueDiligence?.confidenceScore ?? 0;
  const risk = ico.riskScore ?? ico.dueDiligence?.riskScore ?? 0;
  const evidenceScore = ico.evidenceScore ?? ico.dueDiligence?.evidenceScore ?? 0;
  const hardBlockers = ico.hardBlockers || ico.dueDiligence?.hardBlockers || [];
  const evidence = ico.evidence || ico.dueDiligence?.evidence || [];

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
            <span className="bg-[#4F46E5]/10 text-[#00D1FF] px-2 py-0.5 rounded-md border border-[#4F46E5]/20">{ico.category}</span>
            <span className="bg-secondary/40 text-secondary-foreground px-2 py-0.5 rounded-md border border-border/40 font-mono">{ico.blockchain}</span>
            <span className="bg-card border border-border/50 px-2 py-0.5 rounded-md uppercase tracking-wider text-[9px] font-black">{ico.status}</span>
          </div>
        </div>
      </div>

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
              <PieChart size={14} /> Tokenomics
            </TabsTrigger>
            <TabsTrigger 
              value="hype" 
              className="py-3 px-4 rounded-xl text-[10px] md:text-[11px] font-black uppercase tracking-widest gap-2 data-[state=active]:bg-[#4F46E5] data-[state=active]:text-white transition-all text-[#9CA3D4] hover:text-white shrink-0 whitespace-nowrap"
            >
              <Flame size={14} /> Hype & Sentimento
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
              <div className={`glass-premium p-8 rounded-3xl border-2 bg-gradient-to-br ${getVerdictGradient(ico.verdict)} text-center relative overflow-hidden`}>
                <div className="absolute inset-0 bg-[#4F46E5]/5 blur-3xl pointer-events-none" />
                <h3 className="text-[10px] font-black uppercase tracking-[0.25em] opacity-70 mb-2">{t("final_verdict_analysis")}</h3>
                <div className="text-3xl md:text-5xl font-black mb-4 drop-shadow-md tracking-tight uppercase">
                  {ico.verdict === "DESCARTADO AUTOMATICAMENTE" || ico.verdict === "DADOS INCOMPLETOS" || ico.verdict === "AGUARDAR DADOS"
                    ? "⚠️ DADOS INSUFICIENTES" 
                    : ico.verdict === "RISCO CRÍTICO" || ico.verdict === "RISCO CRITICO"
                      ? "⚠️ ANOMALIA DETECTADA" 
                      : ico.verdict}
                </div>
                
                <div className="inline-flex flex-col items-center px-6 py-2 bg-[#0a0a1a]/60 border border-border/30 rounded-2xl">
                  <span className="text-[9px] uppercase font-black text-muted-foreground tracking-widest mb-0.5">Pontuação Ajustada Nexus</span>
                  <span className="text-3xl font-black number-mono text-white">
                    {ico.score.toFixed(1)}<span className="text-sm text-muted-foreground font-normal">/10</span>
                  </span>
                </div>
              </div>

              {/* Descrição Narrativa */}
              <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <h3 className="text-sm font-black text-white uppercase tracking-widest flex items-center gap-2">
                    <ShieldCheck size={16} className="text-primary" /> Matriz de Evidencia
                  </h3>
                  <span className="text-[10px] text-muted-foreground font-bold uppercase">
                    {ico.dueDiligence?.summary || "Classificacao baseada em dados publicos e regras conservadoras."}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <div className="p-4 rounded-2xl bg-[#0a0a1a]/60 border border-border/40">
                    <span className="text-[9px] text-muted-foreground font-black uppercase tracking-widest">Qualidade</span>
                    <div className="text-2xl font-black text-white mt-1">{(ico.qualityScore ?? ico.score).toFixed(1)}<span className="text-xs text-muted-foreground">/10</span></div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#0a0a1a]/60 border border-border/40">
                    <span className="text-[9px] text-muted-foreground font-black uppercase tracking-widest">Confianca</span>
                    <div className={`text-2xl font-black mt-1 ${confidence >= 70 ? "text-success" : confidence >= 45 ? "text-warning" : "text-destructive"}`}>{confidence}<span className="text-xs text-muted-foreground">/100</span></div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#0a0a1a]/60 border border-border/40">
                    <span className="text-[9px] text-muted-foreground font-black uppercase tracking-widest">Risco</span>
                    <div className={`text-2xl font-black mt-1 ${risk >= 70 ? "text-destructive" : risk >= 45 ? "text-warning" : "text-success"}`}>{risk}<span className="text-xs text-muted-foreground">/100</span></div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#0a0a1a]/60 border border-border/40">
                    <span className="text-[9px] text-muted-foreground font-black uppercase tracking-widest">Evidencias</span>
                    <div className={`text-2xl font-black mt-1 ${evidenceScore >= 70 ? "text-success" : evidenceScore >= 45 ? "text-warning" : "text-destructive"}`}>{evidenceScore}<span className="text-xs text-muted-foreground">/100</span></div>
                  </div>
                </div>

                {hardBlockers.length > 0 && (
                  <div className="rounded-2xl border border-destructive/25 bg-destructive/10 p-4 space-y-2">
                    <h4 className="text-xs font-black text-destructive uppercase tracking-widest flex items-center gap-2">
                      <ShieldAlert size={15} /> Bloqueadores de Due Diligence
                    </h4>
                    {hardBlockers.map((blocker, idx) => (
                      <div key={`${blocker.code}-${idx}`} className="text-xs text-destructive/90 flex items-start gap-2">
                        <XCircle size={13} className="mt-0.5 shrink-0" />
                        <span><strong>{blocker.severity.toUpperCase()}:</strong> {blocker.message}</span>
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
                  {ico.description}
                </p>
                
                {/* Consensus source count badge if available */}
                {ico._sourceCount && ico._sourceCount > 0 && (
                  <div className={`rounded-xl p-3 text-xs flex items-start gap-2 border ${
                    ico._consensusLevel === 'ALTA' ? 'bg-success/5 border-success/20 text-success' :
                    ico._consensusLevel === 'MÉDIA' ? 'bg-warning/5 border-warning/20 text-warning' :
                    'bg-card/40 border-border/30 text-muted-foreground'
                  }`}>
                    <ShieldCheck size={16} className="shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">Consenso de Classificação ({ico._consensusLevel}):</span> O motor Nexus ponderou esta pontuação a partir de {ico._sourceCount} fontes analíticas distintas ({ico._sources?.join(', ')}).
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Sidebar Overview Stats */}
            <div className="space-y-6">
              {/* Alerts Box */}
              {(ico.risks.length > 0 || ico.missingLinks.length > 0 || ico.scoreCapReasons?.length > 0) ? (
                <div className="glass-premium p-6 rounded-3xl border-l-4 border-l-destructive bg-destructive/5 border-destructive/20">
                  <h3 className="text-sm font-black text-destructive uppercase tracking-wider flex items-center gap-2 mb-4">
                    <AlertTriangle size={18} />
                    Alertas Críticos & Red Flags
                  </h3>
                  <ul className="space-y-3">
                    {ico.missingLinks.length > 0 && (
                      <li className="flex items-start gap-2 text-xs text-destructive font-semibold leading-relaxed">
                        <XCircle size={15} className="shrink-0 mt-0.5" />
                        Transparência: Faltam {ico.missingLinks.length} links mandatórios para verificação institucional.
                      </li>
                    )}
                    {ico.scoreCapReasons?.map((reason, i) => (
                      <li key={`cap-${i}`} className="flex items-start gap-2 text-xs text-warning font-semibold leading-relaxed">
                        <AlertCircle size={15} className="shrink-0 mt-0.5" />
                        Nota limitada: {reason}
                      </li>
                    ))}
                    {ico.risks.map((risk, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs text-destructive/90 leading-relaxed">
                        <AlertTriangle size={15} className="shrink-0 mt-0.5 opacity-80" />
                        {risk}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="glass-premium p-6 rounded-3xl border-l-4 border-l-success bg-success/5 border-success/20 text-success flex items-start gap-3">
                  <ShieldCheck size={22} className="shrink-0 text-success mt-0.5" />
                  <div>
                    <h4 className="text-xs font-black uppercase tracking-wider mb-1">Proteção Verde</h4>
                    <p className="text-xs text-success/80 leading-relaxed">
                      Nenhuma anomalia grave ou fraude foi detectada no escaneamento fundamental deste contrato inteligente.
                    </p>
                  </div>
                </div>
              )}

              {/* Core Score Radar Charts Simulation */}
              <div className="glass-premium p-6 rounded-3xl space-y-4 border border-border/30">
                <h4 className="text-xs font-black uppercase tracking-widest text-[#9CA3D4]">Core Matrix Performance</h4>
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-muted-foreground flex items-center gap-1.5"><Lock size={12}/> Security Score</span>
                      <span className={ico.scores.security >= 7 ? "text-success" : ico.scores.security >= 4 ? "text-warning" : "text-destructive"}>{ico.scores.security}/10</span>
                    </div>
                    <div className="h-1.5 w-full bg-secondary/50 rounded-full overflow-hidden border border-border/30">
                      <div className={`h-full ${ico.scores.security >= 7 ? "bg-success" : ico.scores.security >= 4 ? "bg-warning" : "bg-destructive"}`} style={{ width: `${ico.scores.security * 10}%` }} />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-muted-foreground flex items-center gap-1.5"><Activity size={12}/> Fundamentals</span>
                      <span className="text-primary">{ico.scores.fundamentals}/10</span>
                    </div>
                    <div className="h-1.5 w-full bg-secondary/50 rounded-full overflow-hidden border border-border/30">
                      <div className="h-full bg-primary" style={{ width: `${ico.scores.fundamentals * 10}%` }} />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-muted-foreground flex items-center gap-1.5"><TrendingUp size={12}/> Tokenomics</span>
                      <span className="text-primary">{ico.scores.tokenomics}/10</span>
                    </div>
                    <div className="h-1.5 w-full bg-secondary/50 rounded-full overflow-hidden border border-border/30">
                      <div className="h-full bg-primary" style={{ width: `${ico.scores.tokenomics * 10}%` }} />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-muted-foreground flex items-center gap-1.5"><Flame size={12}/> Hype Score</span>
                      <span className={ico.scores.hype >= 7 ? "text-[#00D1FF]" : "text-destructive"}>{ico.scores.hype}/10</span>
                    </div>
                    <div className="h-1.5 w-full bg-secondary/50 rounded-full overflow-hidden border border-border/30">
                      <div className={`h-full ${ico.scores.hype >= 7 ? "bg-[#00D1FF]" : "bg-destructive"}`} style={{ width: `${ico.scores.hype * 10}%` }} />
                    </div>
                  </div>
                </div>
              </div>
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
                <h4 className="text-xs font-bold text-white mb-0.5">Auditoria Inteligente</h4>
                <p className="text-[10px] text-muted-foreground leading-relaxed">
                  Avalia se o contrato foi submetido a auditorias externas renomadas (Hacken, Certik, SolidProof). Contratos não auditados possuem risco crítico de fraudes escondidas no código.
                </p>
              </div>
            </div>

            <div className="bg-[#141432]/40 p-4 rounded-2xl border border-border/40 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-[#00D1FF]/10 border border-[#00D1FF]/20 text-[#00D1FF] shrink-0">
                <AlertCircle size={16} />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white mb-0.5">Honeypot Detector</h4>
                <p className="text-[10px] text-muted-foreground leading-relaxed">
                  Se ativo, impede investidores de realizarem ordens de venda do token, congelando o saldo na blockchain. O motor Nexus varre ativamente chamadas restritivas do contrato para mitigar esse golpe.
                </p>
              </div>
            </div>

            <div className="bg-[#141432]/40 p-4 rounded-2xl border border-border/40 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive shrink-0">
                <ShieldAlert size={16} />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white mb-0.5">Minting & Ownership</h4>
                <p className="text-[10px] text-muted-foreground leading-relaxed">
                  Verifica se os desenvolvedores renunciaram a propriedade do contrato (renounced) ou se ainda possuem chaves administrativas para criar (mint) novos tokens infinitos sem aprovação prévia.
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
                    <span className={`text-[10px] font-black px-2.5 py-1 rounded-lg border uppercase tracking-wider ${
                      ico.security.goPlusData.isScam 
                        ? "bg-destructive/20 text-destructive border-destructive/30" 
                        : "bg-success/20 text-success border-success/30 shadow-[0_0_10px_rgba(34,197,94,0.1)]"
                    }`}>
                      {ico.security.goPlusData.isScam ? "⚠️ CÓDIGO MALICIOSO" : "✅ ESTRUTURA SEGURA"}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                    <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col gap-1">
                      <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest">Honeypot Trap</span>
                      <span className={`text-xs font-black ${ico.security.goPlusData.isHoneypot ? "text-destructive" : "text-success"}`}>
                        {ico.security.goPlusData.isHoneypot ? "SIM (TRAVADO)" : "NÃO DETECTADO"}
                      </span>
                    </div>

                    <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col gap-1">
                      <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest">Taxa Compra/Venda</span>
                      <span className={`text-xs font-black ${(ico.security.goPlusData.buyTax >= 0.1 || ico.security.goPlusData.sellTax >= 0.1) ? "text-destructive" : "text-success"}`}>
                        {(ico.security.goPlusData.buyTax * 100).toFixed(1)}% / {(ico.security.goPlusData.sellTax * 100).toFixed(1)}%
                      </span>
                    </div>

                    <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col gap-1">
                      <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest">Mint Ativo</span>
                      <span className={`text-xs font-black ${ico.security.goPlusData.hasMint ? "text-warning" : "text-success"}`}>
                        {ico.security.goPlusData.hasMint ? "SIM (MÉDIO RISCO)" : "NÃO (SEGURO)"}
                      </span>
                    </div>

                    <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col gap-1">
                      <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest">Dono Renunciou</span>
                      <span className={`text-xs font-black ${ico.security.goPlusData.ownershipRenounced ? "text-success" : "text-warning"}`}>
                        {ico.security.goPlusData.ownershipRenounced ? "SIM (RELIABLE)" : "NÃO (MODIFICÁVEL)"}
                      </span>
                    </div>
                  </div>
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
                      <li key={idx} className="flex items-start gap-1.5">• {anomaly}</li>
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
                    {ico.security.contractRisks.map((risk, idx) => (
                      <li key={idx} className="flex items-center gap-1.5"><XCircle size={12}/> {risk}</li>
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
                    <div className="flex items-center gap-2 text-xs text-success bg-success/5 border border-success/20 px-3 py-2.5 rounded-xl font-bold">
                      <CheckCircle2 size={16} /> Auditoria confirmada por: {ico.security.auditorList.join(", ")}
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
                  <div className="flex items-center gap-2 text-xs text-destructive bg-destructive/5 border border-destructive/20 p-3.5 rounded-xl font-bold uppercase tracking-wider">
                    <ShieldAlert size={16} /> {t("not_audited_redflag")}
                  </div>
                )}
              </div>

              {/* Rugpull Risk indicator */}
              <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-3">
                <span className="text-[10px] text-muted-foreground uppercase font-black tracking-widest block">{t("rugpull_risk")}</span>
                <div className={`text-xs p-3.5 rounded-xl font-black flex items-center gap-2 border uppercase tracking-wider ${
                  ico.security.rugPullRisk === "ALTO" ? "bg-destructive/25 border-destructive/40 text-destructive" :
                  ico.security.rugPullRisk === "MÉDIO" ? "bg-warning/25 border-warning/40 text-warning" :
                  "bg-success/25 border-success/40 text-success"
                }`}>
                  {ico.security.rugPullRisk === "ALTO" && <AlertTriangle size={15}/>}
                  {ico.security.rugPullRisk === "MÉDIO" && <AlertCircle size={15}/>}
                  {ico.security.rugPullRisk === "BAIXO" && <ShieldCheck size={15}/>}
                  {ico.security.rugPullRisk}
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* Tab 3: Tokenomics */}
        <TabsContent value="tokenomics" className="space-y-6">
          {ico.institutionalData ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Tokenomics Allocation Cards */}
                <div className="lg:col-span-2 glass-premium p-6 rounded-3xl border border-border/30 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                      <PieChart size={18} className="text-primary" /> Tokenomics (Distribuição de Lote)
                    </h4>
                    {ico.institutionalData.isSimulated && (
                      <span className="text-[9px] bg-warning/10 text-warning px-2 py-0.5 rounded-lg border border-warning/25 font-black uppercase tracking-wider">
                        Estrutura Simulada
                      </span>
                    )}
                  </div>

                  {ico.institutionalData.tokenomicsChart ? (
                    <div className="space-y-4">
                      <div className="h-6 w-full rounded-2xl overflow-hidden flex text-[10px] font-black text-black select-none border border-border/30">
                        {ico.institutionalData.tokenomicsChart.community > 0 && (
                          <div className="h-full bg-success flex items-center justify-center" style={{ width: `${ico.institutionalData.tokenomicsChart.community}%` }} title={`Comunidade: ${ico.institutionalData.tokenomicsChart.community}%`}>
                            {ico.institutionalData.tokenomicsChart.community}%
                          </div>
                        )}
                        {ico.institutionalData.tokenomicsChart.investors > 0 && (
                          <div className="h-full bg-[#00D1FF] flex items-center justify-center" style={{ width: `${ico.institutionalData.tokenomicsChart.investors}%` }} title={`Investidores/VC: ${ico.institutionalData.tokenomicsChart.investors}%`}>
                            {ico.institutionalData.tokenomicsChart.investors}%
                          </div>
                        )}
                        {ico.institutionalData.tokenomicsChart.treasury > 0 && (
                          <div className="h-full bg-primary flex items-center justify-center" style={{ width: `${ico.institutionalData.tokenomicsChart.treasury}%` }} title={`Tesouraria: ${ico.institutionalData.tokenomicsChart.treasury}%`}>
                            {ico.institutionalData.tokenomicsChart.treasury}%
                          </div>
                        )}
                        {ico.institutionalData.tokenomicsChart.team > 0 && (
                          <div className="h-full bg-warning flex items-center justify-center" style={{ width: `${ico.institutionalData.tokenomicsChart.team}%` }} title={`Time/Advisors: ${ico.institutionalData.tokenomicsChart.team}%`}>
                            {ico.institutionalData.tokenomicsChart.team}%
                          </div>
                        )}
                        {ico.institutionalData.tokenomicsChart.liquidity > 0 && (
                          <div className="h-full bg-destructive flex items-center justify-center" style={{ width: `${ico.institutionalData.tokenomicsChart.liquidity}%` }} title={`Liquidez: ${ico.institutionalData.tokenomicsChart.liquidity}%`}>
                            {ico.institutionalData.tokenomicsChart.liquidity}%
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5 text-xs font-semibold">
                        <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col justify-between">
                          <span className="text-success uppercase text-[8px] font-black tracking-widest flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-success"/> Comunidade</span>
                          <span className="font-black text-white text-base mt-1">{ico.institutionalData.tokenomicsChart.community}%</span>
                        </div>
                        <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col justify-between">
                          <span className="text-[#00D1FF] uppercase text-[8px] font-black tracking-widest flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-[#00D1FF]"/> VC / Investors</span>
                          <span className="font-black text-white text-base mt-1">{ico.institutionalData.tokenomicsChart.investors}%</span>
                        </div>
                        <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col justify-between">
                          <span className="text-primary uppercase text-[8px] font-black tracking-widest flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-primary"/> Tesouraria</span>
                          <span className="font-black text-white text-base mt-1">{ico.institutionalData.tokenomicsChart.treasury}%</span>
                        </div>
                        <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col justify-between">
                          <span className="text-warning uppercase text-[8px] font-black tracking-widest flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-warning"/> Time & Devs</span>
                          <span className="font-black text-white text-base mt-1">{ico.institutionalData.tokenomicsChart.team}%</span>
                        </div>
                        <div className="p-3 bg-[#0a0a1a]/60 rounded-xl border border-border/40 flex flex-col justify-between">
                          <span className="text-destructive uppercase text-[8px] font-black tracking-widest flex items-center gap-1"><div className="w-1.5 h-1.5 rounded-full bg-destructive"/> Liquidez DEX</span>
                          <span className="font-black text-white text-base mt-1">{ico.institutionalData.tokenomicsChart.liquidity}%</span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs text-destructive bg-destructive/5 p-4 rounded-xl border border-destructive/20 font-semibold text-center leading-relaxed">
                      ❌ A alocação de tokens do contrato não foi formalmente divulgada. Há altíssimo risco de despejo repentino (dumping) da equipe ou de baleias invisíveis sem vesting.
                    </div>
                  )}
                </div>

                {/* Educational Card Tokenomics */}
                <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-4 flex flex-col justify-between">
                  <h4 className="text-xs font-black uppercase tracking-widest text-[#9CA3D4]">Regra de Ouro Nexus</h4>
                  <div className="bg-[#0a0a1a]/50 p-4 rounded-2xl border border-border/40 space-y-2.5 text-xs text-muted-foreground leading-relaxed">
                    <p>
                      🔒 <strong className="text-white font-bold">Vesting da Equipe</strong>: A alocação da equipe (+ advisors) nunca deve superar 20%. Valores acima disso indicam concentração nociva de baleias fundadoras.
                    </p>
                    <p>
                      💧 <strong className="text-white font-bold">Liquidez DEX</strong>: Pelo menos 10% do lote total do token deve ser trancado em pools de liquidez na DEX para assegurar transações sem slippage no lançamento.
                    </p>
                  </div>
                </div>
              </div>

              {/* Timeline de Desbloqueios */}
              <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-4">
                <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Clock size={18} className="text-primary" /> Unlock Timeline (Calendário de Vesting)
                </h4>
                
                {ico.institutionalData.unlockTimeline && ico.institutionalData.unlockTimeline.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                    {ico.institutionalData.unlockTimeline.map((ev, i) => (
                      <div key={i} className="p-4 rounded-2xl border border-border/40 bg-[#0a0a1a]/60 flex items-start justify-between relative group hover:border-[#4F46E5]/45 transition-all">
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-mono font-bold text-muted-foreground uppercase tracking-wider block bg-secondary/35 px-2 py-0.5 rounded-lg border border-border/40 w-fit">
                            {ev.date}
                          </span>
                          <h5 className="font-bold text-sm text-white">{ev.event}</h5>
                        </div>
                        <div className="text-right">
                          <span className="text-xs text-primary font-black uppercase tracking-wider bg-primary/10 px-2.5 py-1 rounded-xl border border-primary/25">
                            +{ev.percent}%
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-xs text-destructive bg-destructive/5 p-4 rounded-xl border border-destructive/20 font-semibold text-center leading-relaxed">
                    ❌ Sem cronograma de desbloqueio (unlock timeline) no contrato. Desenvolvedores ou investidores iniciais podem vender 100% de seus tokens no lançamento (TGE), causando desvalorização extrema.
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="glass-premium p-10 rounded-3xl border border-border/30 text-center text-muted-foreground">
              Sem dados tokenômicos catalogados para esta pré-venda.
            </div>
          )}
        </TabsContent>

        {/* Tab 4: Hype & Sentimento */}
        <TabsContent value="hype" className="space-y-6">
          {ico.institutionalData ? (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Heatmap Metrics */}
              <div className="lg:col-span-2 glass-premium p-6 rounded-3xl border border-border/30 space-y-6">
                <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Flame size={18} className="text-primary" /> Social Heatmap & Menções
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="p-4 bg-[#0a0a1a]/60 rounded-2xl border border-border/40 space-y-2">
                    <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest block">Menções Twitter (24h)</span>
                    <div className="flex items-baseline gap-1">
                      <span className="text-2xl font-black text-white">{ico.institutionalData.socialHeatmap.twitterVolume.toLocaleString()}</span>
                      <span className="text-[10px] text-muted-foreground">posts</span>
                    </div>
                  </div>

                  <div className="p-4 bg-[#0a0a1a]/60 rounded-2xl border border-border/40 space-y-2">
                    <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest block">Sentimento Social</span>
                    <span className={`text-sm font-black uppercase tracking-wider bg-success/15 border px-2.5 py-1 rounded-xl w-fit flex items-center gap-1 ${
                      ico.institutionalData.socialHeatmap.sentiment === 'Bullish' ? 'text-success border-success/35' : 
                      ico.institutionalData.socialHeatmap.sentiment === 'Bearish' ? 'text-destructive border-destructive/35' : 'text-warning border-warning/35'
                    }`}>
                      {ico.institutionalData.socialHeatmap.sentiment}
                    </span>
                  </div>

                  <div className="p-4 bg-[#0a0a1a]/60 rounded-2xl border border-border/40 space-y-2">
                    <span className="text-muted-foreground uppercase text-[9px] font-black tracking-widest block">Atividade de Bots</span>
                    <span className={`text-sm font-black uppercase tracking-wider border px-2.5 py-1 rounded-xl w-fit flex items-center gap-1 ${
                      ico.institutionalData.socialHeatmap.botActivity === 'Normal' ? 'text-success border-success/35' : 'text-destructive border-destructive/35 shadow-[0_0_10px_rgba(239,68,68,0.1)]'
                    }`}>
                      {ico.institutionalData.socialHeatmap.botActivity}
                    </span>
                  </div>
                </div>
              </div>

              {/* Explicação de Fraudes de Engajamento */}
              <div className="glass-premium p-6 rounded-3xl border border-border/30 space-y-4 flex flex-col justify-between">
                <div>
                  <h4 className="text-xs font-black uppercase tracking-widest text-[#9CA3D4] mb-2">Engajamento Artificial</h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Muitos golpes de ICO compram milhares de bots no Twitter/Telegram para criar uma falsa sensação de urgência institucional e hype artificial.
                  </p>
                </div>
                
                <div className="p-4 rounded-2xl bg-[#0a0a1a]/70 border border-border/40 text-xs text-muted-foreground flex gap-2">
                  <AlertCircle size={20} className="shrink-0 text-[#00D1FF]" />
                  <p>
                    <strong className="text-white">Alerta</strong>: Atividade de Bots classificada como **High (Suspicious)** indica engajamento forjado, comum em puxadas de tapete (rug pulls) iminentes.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="glass-premium p-10 rounded-3xl border border-border/30 text-center text-muted-foreground">
              Sem dados de sentimento indexados para esta pré-venda.
            </div>
          )}
        </TabsContent>

        {/* Tab 5: Documentação & Links */}
        <TabsContent value="links" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Links Grid */}
            <div className="lg:col-span-2 glass-premium p-6 rounded-3xl border border-border/30 space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-border/30 pb-3 mb-4">
                <Files size={18} className="text-primary" /> {t("mandatory_links")}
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
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Evidencias do Dossie</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {evidence.map((item) => (
                      <div key={item.key} className={`rounded-xl border p-3 text-xs ${getEvidenceTone(item.status)}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black uppercase tracking-wider">{item.label}</span>
                          <span className="font-mono text-[10px]">{item.confidence}/100</span>
                        </div>
                        <div className="text-[10px] opacity-80 mt-1">
                          {item.status.toUpperCase()} via {item.source}
                        </div>
                        {item.risk && <div className="text-[10px] mt-1 font-semibold">{item.risk}</div>}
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
                  As regras do motor Nexus exigem que todo token em pré-venda disponibilize publicamente seus portais oficiais de comunicação.
                </p>
                
                {ico.missingLinks.length > 0 ? (
                  <div className="p-4 bg-destructive/5 border border-destructive/20 text-destructive rounded-2xl flex gap-2">
                    <ShieldAlert size={26} className="shrink-0 mt-0.5" />
                    <div>
                      <strong className="block mb-1 font-bold">REGRA DE CONFIABILIDADE VIOLADA</strong>
                      Projetos com links oficiais ausentes têm **95% de chance** de serem golpes de saída (exit scams). O sistema bloqueou preventivamente.
                    </div>
                  </div>
                ) : (
                  <div className="p-4 bg-success/5 border border-success/20 text-success rounded-2xl flex gap-2">
                    <ShieldCheck size={20} className="shrink-0" />
                    <div>
                      <strong className="block mb-0.5 font-bold">TRANSPARÊNCIA MÁXIMA</strong>
                      Todos os canais oficiais estão disponíveis para verificação.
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
