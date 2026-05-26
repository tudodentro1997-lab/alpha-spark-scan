import { ArrowLeft, ShieldAlert, ShieldCheck, CheckCircle2, XCircle, AlertTriangle, ExternalLink, Activity, Lock, Files, Users, TrendingUp, PieChart, Flame, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ICOAnalysisResult } from "@/lib/ico-analyzer";
import { useI18n } from "@/lib/i18n";

interface ICODetailViewProps {
  ico: ICOAnalysisResult;
  onBack: () => void;
}

export function ICODetailView({ ico, onBack }: ICODetailViewProps) {
  const { t } = useI18n();

  // Helpers
  const renderLink = (label: string, url: string | null, isRequired: boolean = true) => {
    if (!url) {
      return (
        <div className="flex items-center justify-between p-3 bg-card/40 rounded-lg border border-border/50">
          <span className="text-sm font-medium text-foreground">{label}</span>
          <span className="flex items-center gap-1.5 text-xs font-bold text-destructive bg-destructive/10 px-2 py-1 rounded">
            <XCircle size={14} /> {t("absent")} {isRequired && `(${t("mandatory")})`}
          </span>
        </div>
      );
    }
    return (
      <div className="flex items-center justify-between p-3 bg-success/5 rounded-lg border border-success/20">
        <span className="text-sm font-medium text-foreground">{label}</span>
        <a 
          href={url} 
          target="_blank" 
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 text-xs font-bold text-success hover:underline"
        >
          <CheckCircle2 size={14} /> {t("verified")} <ExternalLink size={12} className="ml-1 opacity-50" />
        </a>
      </div>
    );
  };

  const getVerdictGradient = (verdict: string) => {
    switch (verdict) {
      case "ENTRAR FORTE": return "from-success/20 to-success/5 border-success/30 text-success";
      case "CAUTELA": return "from-warning/20 to-warning/5 border-warning/30 text-warning";
      case "EVITAR": 
      case "DESCARTADO AUTOMATICAMENTE": return "from-destructive/20 to-destructive/5 border-destructive/30 text-destructive";
      default: return "from-gray-500/20 to-gray-500/5 border-gray-500/30 text-gray-500";
    }
  };

  return (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-6">
      {/* Header Bar */}
      <div className="flex items-center gap-4">
        <Button 
          variant="ghost" 
          size="icon"
          onClick={onBack}
          className="rounded-full hover:bg-secondary"
        >
          <ArrowLeft size={20} />
        </Button>
        <div>
          <h2 className="text-2xl font-bold text-foreground flex items-center gap-2">
            {ico.name} <span className="text-muted-foreground font-normal text-lg">({ico.symbol})</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <span className="text-xs bg-secondary/80 px-2 py-0.5 rounded text-secondary-foreground font-medium">{ico.category}</span>
            <span className="text-xs bg-primary/20 text-primary px-2 py-0.5 rounded font-medium">{ico.blockchain}</span>
            <span className="text-xs bg-card border border-border px-2 py-0.5 rounded font-medium text-muted-foreground">{ico.status}</span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Coluna Principal */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* VEREDITO GIGANTE */}
          <div className={`glass-card p-8 border-2 bg-gradient-to-br ${getVerdictGradient(ico.verdict)} text-center`}>
            <h3 className="text-sm font-bold uppercase tracking-widest opacity-80 mb-2">{t("final_verdict_analysis")}</h3>
            <div className="text-4xl md:text-5xl font-black mb-4 drop-shadow-md tracking-tight">
              {ico.verdict === "DESCARTADO AUTOMATICAMENTE" ? t("scam_discarded") : ico.verdict}
            </div>
            <div className="flex items-center justify-center gap-6">
              <div className="text-center">
                <span className="block text-xs uppercase font-bold opacity-70 mb-1">{t("system_score")}</span>
                <span className="text-3xl font-black number-mono">{ico.score.toFixed(1)}<span className="text-lg opacity-50">/10</span></span>
              </div>
            </div>
          </div>

          {/* AVISOS DE SEGURANÇA E RISCOS */}
          {(ico.risks.length > 0 || ico.missingLinks.length > 0) && (
            <div className="glass-card p-6 border-l-4 border-l-destructive bg-destructive/5">
              <h3 className="text-lg font-bold text-destructive flex items-center gap-2 mb-4">
                <AlertTriangle size={20} />
                {t("critical_alerts_redflags")}
              </h3>
              <ul className="space-y-3">
                {ico.missingLinks.length > 0 && (
                  <li className="flex items-start gap-2 text-sm text-destructive font-medium">
                    <XCircle size={16} className="shrink-0 mt-0.5" />
                    {t("transparency_risk_desc", { count: ico.missingLinks.length.toString() })}
                  </li>
                )}
                {ico.risks.map((risk, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm text-destructive/90">
                    <AlertTriangle size={16} className="shrink-0 mt-0.5 opacity-80" />
                    {risk}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* DESCRIÇÃO E ANÁLISE PONDERADA */}
          <div className="glass-card p-6">
            <h3 className="text-lg font-semibold text-foreground mb-4">{t("full_analysis")}</h3>
            <p className="text-muted-foreground text-sm leading-relaxed mb-6">
              {ico.description}
            </p>

            {/* DADOS DA GOPLUS ON-CHAIN NO TOPO */}
            {/* @ts-ignore */}
            {ico.security.goPlusData && (
              <div className="mb-6 p-4 rounded-xl border border-border/50 bg-card/60 backdrop-blur shadow-sm">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-sm font-bold flex items-center gap-2">
                    <ShieldCheck size={16} className="text-primary" /> Auditoria On-Chain (GoPlus)
                  </span>
                  {/* @ts-ignore */}
                  <span className={`text-xs font-black px-2 py-1 rounded ${ico.security.goPlusData.isScam ? "bg-destructive/20 text-destructive border border-destructive/30" : "bg-success/20 text-success border border-success/30"}`}>
                    {/* @ts-ignore */}
                    {ico.security.goPlusData.isScam ? "⚠️ CÓDIGO MALICIOSO" : "✅ SEGURO"}
                  </span>
                </div>
                
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-medium">
                  <div className="p-2.5 bg-background/50 rounded-lg border border-border/50 flex flex-col gap-1">
                    <span className="text-muted-foreground uppercase text-[9px] font-bold">Honeypot</span>
                    {/* @ts-ignore */}
                    <span className={ico.security.goPlusData.isHoneypot ? "text-destructive font-black" : "text-success"}>
                      {/* @ts-ignore */}
                      {ico.security.goPlusData.isHoneypot ? "SIM (TRAVADO)" : "NÃO"}
                    </span>
                  </div>
                  <div className="p-2.5 bg-background/50 rounded-lg border border-border/50 flex flex-col gap-1">
                    <span className="text-muted-foreground uppercase text-[9px] font-bold">Taxa Compra/Venda</span>
                    {/* @ts-ignore */}
                    <span className={(ico.security.goPlusData.buyTax >= 0.1 || ico.security.goPlusData.sellTax >= 0.1) ? "text-destructive font-black" : "text-success"}>
                      {/* @ts-ignore */}
                      {(ico.security.goPlusData.buyTax * 100).toFixed(1)}% / {(ico.security.goPlusData.sellTax * 100).toFixed(1)}%
                    </span>
                  </div>
                  <div className="p-2.5 bg-background/50 rounded-lg border border-border/50 flex flex-col gap-1">
                    <span className="text-muted-foreground uppercase text-[9px] font-bold">Mint Ativo</span>
                    {/* @ts-ignore */}
                    <span className={ico.security.goPlusData.hasMint ? "text-warning font-black" : "text-success"}>
                      {/* @ts-ignore */}
                      {ico.security.goPlusData.hasMint ? "SIM" : "NÃO"}
                    </span>
                  </div>
                  <div className="p-2.5 bg-background/50 rounded-lg border border-border/50 flex flex-col gap-1">
                    <span className="text-muted-foreground uppercase text-[9px] font-bold">Dono Renunciou</span>
                    {/* @ts-ignore */}
                    <span className={ico.security.goPlusData.ownershipRenounced ? "text-success" : "text-warning font-black"}>
                      {/* @ts-ignore */}
                      {ico.security.goPlusData.ownershipRenounced ? "SIM" : "NÃO"}
                    </span>
                  </div>
                </div>
              </div>
            )}
            
            <div className="space-y-4">
              <h4 className="text-sm font-bold uppercase tracking-wider text-foreground/50 border-b border-border/50 pb-2 mb-4">Core Scores</h4>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-muted-foreground flex items-center gap-1.5"><Lock size={14}/> Security Score</span>
                    <span className={ico.scores.security >= 7 ? "text-success" : ico.scores.security >= 4 ? "text-warning" : "text-destructive"}>{ico.scores.security}/10</span>
                  </div>
                  <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                    <div className={`h-full ${ico.scores.security >= 7 ? "bg-success" : ico.scores.security >= 4 ? "bg-warning" : "bg-destructive"}`} style={{ width: `${ico.scores.security * 10}%` }} />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-muted-foreground flex items-center gap-1.5"><Activity size={14}/> Fundamentals</span>
                    <span className="text-primary">{ico.scores.fundamentals}/10</span>
                  </div>
                  <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                    <div className="h-full bg-primary" style={{ width: `${ico.scores.fundamentals * 10}%` }} />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-muted-foreground flex items-center gap-1.5"><TrendingUp size={14}/> Tokenomics</span>
                    <span className="text-primary">{ico.scores.tokenomics}/10</span>
                  </div>
                  <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                    <div className="h-full bg-primary" style={{ width: `${ico.scores.tokenomics * 10}%` }} />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-muted-foreground flex items-center gap-1.5"><Flame size={14}/> Hype Score</span>
                    <span className={ico.scores.hype >= 7 ? "text-primary" : "text-destructive"}>{ico.scores.hype}/10</span>
                  </div>
                  <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                    <div className={`h-full ${ico.scores.hype >= 7 ? "bg-primary" : "bg-destructive"}`} style={{ width: `${ico.scores.hype * 10}%` }} />
                  </div>
                </div>
              </div>
            </div>

            {/* PAINEL INSTITUCIONAL V2 */}
            {ico.institutionalData && (
              <div className="mt-8 space-y-6 border-t border-border/50 pt-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
                    <PieChart size={18} /> Inteligência Institucional
                  </h3>
                  {ico.institutionalData.isSimulated && (
                    <span className="text-[10px] bg-warning/20 text-warning px-2 py-1 rounded border border-warning/30 font-bold uppercase tracking-wider">
                      Dados Simulados
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Tokenomics Breakdown */}
                  <div className="bg-card/40 border border-border/50 rounded-lg p-4">
                    <h4 className="text-xs uppercase font-bold text-muted-foreground mb-3 flex items-center gap-1.5">
                      <PieChart size={14}/> Tokenomics (Alocação)
                    </h4>
                    {ico.institutionalData.tokenomicsChart ? (
                      <div className="space-y-2 text-sm">
                        <div className="flex justify-between"><span className="text-muted-foreground">Team & Advisors:</span> <span className="font-medium">{ico.institutionalData.tokenomicsChart.team}%</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Investors / VC:</span> <span className="font-medium">{ico.institutionalData.tokenomicsChart.investors}%</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Community & Ecosystem:</span> <span className="font-medium">{ico.institutionalData.tokenomicsChart.community}%</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Treasury:</span> <span className="font-medium">{ico.institutionalData.tokenomicsChart.treasury}%</span></div>
                        <div className="flex justify-between"><span className="text-muted-foreground">Liquidity:</span> <span className="font-medium">{ico.institutionalData.tokenomicsChart.liquidity}%</span></div>
                      </div>
                    ) : (
                      <div className="text-xs text-destructive bg-destructive/10 p-3 rounded font-medium text-center">
                        Os responsáveis não divulgaram a alocação do contrato na blockchain. Risco crítico de despejo invisível.
                      </div>
                    )}
                  </div>

                  {/* Social Heatmap */}
                  <div className="bg-card/40 border border-border/50 rounded-lg p-4">
                    <h4 className="text-xs uppercase font-bold text-muted-foreground mb-3 flex items-center gap-1.5">
                      <Flame size={14}/> Social Heatmap
                    </h4>
                    <div className="space-y-3">
                      <div>
                        <span className="text-xs text-muted-foreground block">Twitter/X Volume 24h</span>
                        <span className="text-lg font-bold">{ico.institutionalData.socialHeatmap.twitterVolume.toLocaleString()} mentions</span>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground block">Sentiment</span>
                        <span className={`text-sm font-bold ${
                          ico.institutionalData.socialHeatmap.sentiment === 'Bullish' ? 'text-success' : 
                          ico.institutionalData.socialHeatmap.sentiment === 'Bearish' ? 'text-destructive' : 'text-warning'
                        }`}>{ico.institutionalData.socialHeatmap.sentiment}</span>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground block">Bot Activity</span>
                        <span className={`text-sm font-bold ${
                          ico.institutionalData.socialHeatmap.botActivity === 'Normal' ? 'text-success' : 'text-destructive'
                        }`}>{ico.institutionalData.socialHeatmap.botActivity}</span>
                      </div>
                    </div>
                  </div>
                  
                  {/* Unlock Timeline */}
                  <div className="md:col-span-2 bg-card/40 border border-border/50 rounded-lg p-4">
                     <h4 className="text-xs uppercase font-bold text-muted-foreground mb-3 flex items-center gap-1.5">
                      <Clock size={14}/> Unlock Timeline Estimada
                    </h4>
                    {ico.institutionalData.unlockTimeline && ico.institutionalData.unlockTimeline.length > 0 ? (
                      <div className="flex flex-col space-y-3 relative before:absolute before:inset-0 before:ml-[5px] before:-translate-x-px md:before:mx-auto md:before:translate-x-0 before:h-full before:w-0.5 before:bg-gradient-to-b before:from-transparent before:via-border before:to-transparent">
                        {ico.institutionalData.unlockTimeline.map((ev, i) => (
                          <div key={i} className="relative flex items-center justify-between md:justify-normal md:odd:flex-row-reverse group is-active">
                             <div className="flex items-center justify-center w-3 h-3 rounded-full border-2 border-primary bg-background shrink-0 md:order-1 md:group-odd:-translate-x-1/2 md:group-even:translate-x-1/2 shadow" />
                             <div className="w-[calc(100%-1.5rem)] md:w-[calc(50%-1.5rem)] p-3 rounded border border-border bg-card/50 shadow-sm">
                               <div className="flex items-center justify-between mb-1">
                                 <div className="font-bold text-sm text-foreground">{ev.event}</div>
                                 <time className="font-mono text-xs text-muted-foreground">{ev.date}</time>
                               </div>
                               <div className="text-xs text-primary font-medium">Unlock: {ev.percent}%</div>
                             </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-destructive bg-destructive/10 p-3 rounded font-medium text-center">
                        Sem cronograma de Unlock verificável no contrato inteligente. Equipe pode despejar tokens a qualquer momento.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Coluna Lateral */}
        <div className="space-y-6">
          {/* LINKS OBRIGATÓRIOS */}
          <div className="glass-card p-6 border-t-4 border-t-primary">
            <h3 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
              <Files size={18} /> {t("mandatory_links")}
            </h3>
            <div className="space-y-2">
              {renderLink(t("website") || "Website Oficial", ico.links.website)}
              {renderLink("Whitepaper", ico.links.whitepaper)}
              {renderLink("Twitter (X)", ico.links.twitter)}
              {renderLink("Telegram", ico.links.telegram)}
              {renderLink("CryptoTotem / Listing", ico.links.cryptototem, false)}
            </div>
            
            {ico.missingLinks.length > 0 && (
               <div className="mt-4 text-xs text-destructive bg-destructive/10 p-3 rounded leading-relaxed">
                 <strong className="block mb-1">{t("critical_rule")}:</strong>
                 {t("missing_links_risk_desc")}
               </div>
            )}
          </div>

          {/* SEGURANÇA E CONTRATO */}
          <div className="glass-card p-6">
            <h3 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
              <ShieldCheck size={18} /> {t("audit_contract")}
            </h3>
            
            <div className="space-y-4">
              <div>
                <span className="text-xs text-muted-foreground uppercase font-bold block mb-1">{t("audit_status")}</span>
                {ico.security.audited ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm text-success bg-success/10 px-3 py-2 rounded font-medium">
                      <CheckCircle2 size={16} /> {t("verified")}: {ico.security.auditorList.join(", ")}
                    </div>
                    
                    {/* Direct Audit Links */}
                    {ico.security.auditLinks && Object.entries(ico.security.auditLinks).map(([auditor, url]) => (
                      <a 
                        key={auditor}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 text-[11px] font-black uppercase tracking-widest bg-success/20 hover:bg-success/30 text-success border border-success/30 px-3 py-2.5 rounded-lg transition-all group"
                      >
                        <span className="flex items-center gap-2">
                          <CheckCircle2 size={14} className="group-hover:scale-110 transition-transform" />
                          {t("view_report")} {auditor}
                        </span>
                        <ExternalLink size={12} />
                      </a>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 px-3 py-2 rounded font-bold">
                    <ShieldAlert size={16} /> {t("not_audited_redflag")}
                  </div>
                )}
              </div>

              <div>
                <span className="text-xs text-muted-foreground uppercase font-bold block mb-1">{t("rugpull_risk")}</span>
                <div className={`text-sm px-3 py-2 rounded font-bold flex items-center gap-2 ${
                  ico.security.rugPullRisk === "ALTO" ? "bg-destructive/20 text-destructive" :
                  ico.security.rugPullRisk === "MÉDIO" ? "bg-warning/20 text-warning" :
                  "bg-success/20 text-success"
                }`}>
                  {ico.security.rugPullRisk === "ALTO" && <AlertTriangle size={16}/>}
                  {t("risk_level").toUpperCase()} {ico.security.rugPullRisk}
                </div>
              </div>

              {ico.security.anomaliesFound.length > 0 && (
                <div>
                  <span className="text-xs text-muted-foreground uppercase font-bold block mb-1">{t("contract_anomalies")}</span>
                  <ul className="text-xs text-warning bg-warning/10 p-3 rounded space-y-1 border border-warning/20">
                    {ico.security.anomaliesFound.map((anomaly, idx) => (
                      <li key={idx}>• {anomaly}</li>
                    ))}
                  </ul>
                </div>
              )}
              
              {/* DADOS DA GOPLUS MOVIDOS PARA O TOPO */}
              {ico.security.contractRisks && ico.security.contractRisks.length > 0 && (
                <div>
                  <span className="text-xs text-muted-foreground uppercase font-bold block mb-1">Contract Risks (General)</span>
                  <ul className="text-xs text-destructive bg-destructive/10 p-3 rounded space-y-1 border border-destructive/20 font-medium">
                    {ico.security.contractRisks.map((risk, idx) => (
                      <li key={idx} className="flex items-center gap-1.5"><XCircle size={12}/> {risk}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      {/* ISENÇÃO DE RESPONSABILIDADE */}
      <div className="mt-8 p-4 rounded-lg bg-secondary/20 border border-border/40 text-center">
        <p className="text-[10px] text-muted-foreground max-w-3xl mx-auto leading-relaxed">
          <strong className="block mb-1 text-foreground/70">{t("disclaimer_title")}:</strong>
          {t("disclaimer_text")}
        </p>
      </div>
    </div>
  );
}
