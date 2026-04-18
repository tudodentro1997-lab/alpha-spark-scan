import { ArrowLeft, ShieldAlert, ShieldCheck, CheckCircle2, XCircle, AlertTriangle, ExternalLink, Activity, Lock, Files, Users, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ICOAnalysisResult } from "@/lib/ico-analyzer";

interface ICODetailViewProps {
  ico: ICOAnalysisResult;
  onBack: () => void;
}

export function ICODetailView({ ico, onBack }: ICODetailViewProps) {
  // Helpers
  const renderLink = (label: string, url: string | null, isRequired: boolean = true) => {
    if (!url) {
      return (
        <div className="flex items-center justify-between p-3 bg-card/40 rounded-lg border border-border/50">
          <span className="text-sm font-medium text-foreground">{label}</span>
          <span className="flex items-center gap-1.5 text-xs font-bold text-destructive bg-destructive/10 px-2 py-1 rounded">
            <XCircle size={14} /> AUSENTE {isRequired && "(OBRIGATÓRIO)"}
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
          <CheckCircle2 size={14} /> VERIFICADO <ExternalLink size={12} className="ml-1 opacity-50" />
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
            <h3 className="text-sm font-bold uppercase tracking-widest opacity-80 mb-2">VEREDITO FINAL DA ANÁLISE</h3>
            <div className="text-4xl md:text-5xl font-black mb-4 drop-shadow-md tracking-tight">
              {ico.verdict === "DESCARTADO AUTOMATICAMENTE" ? "SCAM / DESCARTADO" : ico.verdict}
            </div>
            <div className="flex items-center justify-center gap-6">
              <div className="text-center">
                <span className="block text-xs uppercase font-bold opacity-70 mb-1">Score do Sistema</span>
                <span className="text-3xl font-black number-mono">{ico.score.toFixed(1)}<span className="text-lg opacity-50">/10</span></span>
              </div>
            </div>
          </div>

          {/* AVISOS DE SEGURANÇA E RISCOS */}
          {(ico.risks.length > 0 || ico.missingLinks.length > 0) && (
            <div className="glass-card p-6 border-l-4 border-l-destructive bg-destructive/5">
              <h3 className="text-lg font-bold text-destructive flex items-center gap-2 mb-4">
                <AlertTriangle size={20} />
                ALERTAS CRÍTICOS & RED FLAGS
              </h3>
              <ul className="space-y-3">
                {ico.missingLinks.length > 0 && (
                  <li className="flex items-start gap-2 text-sm text-destructive font-medium">
                    <XCircle size={16} className="shrink-0 mt-0.5" />
                    Falta de Transparência: {ico.missingLinks.join(", ")} ausentes. A grande maioria dos projetos sem links oficiais válidos são golpes (scams).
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
            <h3 className="text-lg font-semibold text-foreground mb-4">Análise Completa</h3>
            <p className="text-muted-foreground text-sm leading-relaxed mb-6">
              {ico.description}
            </p>
            
            <div className="space-y-4">
              <h4 className="text-sm font-bold uppercase tracking-wider text-foreground/50 border-b border-border/50 pb-2 mb-4">Métricas Ponderadas</h4>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-muted-foreground flex items-center gap-1.5"><Lock size={14}/> Segurança & Auditoria (Peso 3)</span>
                    <span className={ico.metrics.securityAndAudit >= 7 ? "text-success" : "text-warning"}>{ico.metrics.securityAndAudit}/10</span>
                  </div>
                  <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                    <div className={`h-full ${ico.metrics.securityAndAudit >= 7 ? "bg-success" : "bg-warning"}`} style={{ width: `${ico.metrics.securityAndAudit * 10}%` }} />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-muted-foreground flex items-center gap-1.5"><Activity size={14}/> Fundamentos (Peso 2)</span>
                    <span className="text-primary">{ico.metrics.fundamentals}/10</span>
                  </div>
                  <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                    <div className="h-full bg-primary" style={{ width: `${ico.metrics.fundamentals * 10}%` }} />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-muted-foreground flex items-center gap-1.5"><TrendingUp size={14}/> Tokenomics (Peso 2)</span>
                    <span className="text-primary">{ico.metrics.tokenomics}/10</span>
                  </div>
                  <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                    <div className="h-full bg-primary" style={{ width: `${ico.metrics.tokenomics * 10}%` }} />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-muted-foreground flex items-center gap-1.5"><Users size={14}/> Equipe (Peso 2)</span>
                    <span className={ico.metrics.team >= 7 ? "text-primary" : "text-destructive"}>{ico.metrics.team}/10</span>
                  </div>
                  <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                    <div className={`h-full ${ico.metrics.team >= 7 ? "bg-primary" : "bg-destructive"}`} style={{ width: `${ico.metrics.team * 10}%` }} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Coluna Lateral */}
        <div className="space-y-6">
          {/* LINKS OBRIGATÓRIOS */}
          <div className="glass-card p-6 border-t-4 border-t-primary">
            <h3 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
              <Files size={18} /> Links Obrigatórios
            </h3>
            <div className="space-y-2">
              {renderLink("Website Oficial", ico.links.website)}
              {renderLink("Whitepaper", ico.links.whitepaper)}
              {renderLink("Twitter (X)", ico.links.twitter)}
              {renderLink("Telegram", ico.links.telegram)}
              {renderLink("CryptoTotem / Listing", ico.links.cryptototem, false)}
            </div>
            
            {ico.missingLinks.length > 0 && (
               <div className="mt-4 text-xs text-destructive bg-destructive/10 p-3 rounded leading-relaxed">
                 <strong className="block mb-1">REGRA CRÍTICA:</strong>
                 Projetos com links ausentes são 95% mais propensos a serem golpes. O sistema marcou como ALTO RISCO.
               </div>
            )}
          </div>

          {/* SEGURANÇA E CONTRATO */}
          <div className="glass-card p-6">
            <h3 className="text-lg font-semibold text-foreground mb-4 flex items-center gap-2">
              <ShieldCheck size={18} /> Auditoria & Contrato
            </h3>
            
            <div className="space-y-4">
              <div>
                <span className="text-xs text-muted-foreground uppercase font-bold block mb-1">Status de Auditoria</span>
                {ico.security.audited ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm text-success bg-success/10 px-3 py-2 rounded font-medium">
                      <CheckCircle2 size={16} /> Verificado: {ico.security.auditorList.join(", ")}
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
                          VER LAUDO {auditor}
                        </span>
                        <ExternalLink size={12} />
                      </a>
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 px-3 py-2 rounded font-bold">
                    <ShieldAlert size={16} /> NÃO AUDITADO (RED FLAG)
                  </div>
                )}
              </div>

              <div>
                <span className="text-xs text-muted-foreground uppercase font-bold block mb-1">Risco de Rug Pull</span>
                <div className={`text-sm px-3 py-2 rounded font-bold flex items-center gap-2 ${
                  ico.security.rugPullRisk === "ALTO" ? "bg-destructive/20 text-destructive" :
                  ico.security.rugPullRisk === "MÉDIO" ? "bg-warning/20 text-warning" :
                  "bg-success/20 text-success"
                }`}>
                  {ico.security.rugPullRisk === "ALTO" && <AlertTriangle size={16}/>}
                  RISCO {ico.security.rugPullRisk}
                </div>
              </div>

              {ico.security.anomaliesFound.length > 0 && (
                <div>
                  <span className="text-xs text-muted-foreground uppercase font-bold block mb-1">Anomalias no Contrato</span>
                  <ul className="text-xs text-warning bg-warning/10 p-3 rounded space-y-1 border border-warning/20">
                    {ico.security.anomaliesFound.map((anomaly, idx) => (
                      <li key={idx}>• {anomaly}</li>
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
          <strong className="block mb-1 text-foreground/70">Aviso de Isenção de Responsabilidade (Disclaimer):</strong>
          As análises, classificações e pontuações fornecidas por este sistema baseiam-se em algoritmos técnicos automatizados e checagens manuais e não constituem aconselhamento financeiro, recomendação de investimento ou indicação de compra/venda. O mercado de criptomoedas, em especial ICOs e pré-vendas, é extremamente volátil e apresenta riscos altíssimos de perda total de capital e golpes (scams). Sempre faça sua própria pesquisa (DYOR) e consulte um profissional financeiro certificado antes de tomar qualquer decisão de investimento. O Alpha Spark Scan não se responsabiliza por perdas financeiras resultantes do uso desta ferramenta.
        </p>
      </div>
    </div>
  );
}
