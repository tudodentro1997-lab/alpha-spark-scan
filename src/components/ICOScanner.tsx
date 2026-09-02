// @ts-nocheck
import { useState, useCallback } from "react";
import { Search, ShieldAlert, ShieldCheck, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { scanICOs, ICOAnalysisResult } from "@/lib/ico-analyzer";
import { ICODetailView } from "./ICODetailView";
import { useI18n } from "@/lib/i18n";
import { FeatureCostBadge } from "./FeatureCostBadge";
import { useAuth } from "@/context/AuthContext";
import { DisclaimerBanner } from "./DisclaimerBanner";

export function ICOScanner() {
  const [isScanning, setIsScanning] = useState(false);
  const [results, setResults] = useState<ICOAnalysisResult[] | null>(null);
  const [selectedICO, setSelectedICO] = useState<ICOAnalysisResult | null>(null);
  const [scanError, setScanError] = useState<{ message: string; code?: string } | null>(null);
  const { t } = useI18n();
  const { refreshProfile } = useAuth();

  const handleScan = useCallback(async () => {
    setIsScanning(true);
    setResults(null);
    setSelectedICO(null);
    setScanError(null);
    try {
      const resp = await scanICOs();
      void refreshProfile();
      setResults(resp);

      toast.success(t("signals_found", { count: resp.length.toString() }));
    } catch (error: any) {
      const msg = error.message || "Error scanning ICOs.";
      const code = error.code || (msg.includes("crédito") || msg.includes("credit") ? "NO_CREDITS" : "API_ERROR");
      setScanError({ message: msg, code });
      toast.error(msg);
    } finally {
      setIsScanning(false);
    }
  }, [t, refreshProfile]);

  if (selectedICO) {
    return <ICODetailView ico={selectedICO} onBack={() => setSelectedICO(null)} />;
  }

  return (
    <div className="space-y-6">
      <DisclaimerBanner isRigid={true} />
      <div className="glass-card p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold text-foreground flex items-center gap-2 flex-wrap">
            <ShieldCheck size={20} className="text-primary" />
            {t("ico_scanner_title")}
            <span className="text-[8px] md:text-[9px] bg-primary/15 text-primary px-1.5 py-0.5 rounded-sm font-black uppercase whitespace-nowrap">
              Dados publicos
            </span>
          </h3>
          <p className="text-sm text-muted-foreground mt-1 max-w-xl">
            {t("ico_scanner_desc")}
          </p>
        </div>
        <Button
          onClick={handleScan}
          disabled={isScanning}
          className="w-full md:w-auto bg-primary text-primary-foreground font-semibold hover:bg-primary/90 shrink-0"
          size="lg"
        >
          {isScanning ? (
            <span className="flex items-center gap-2">
              <div className="w-4 h-4 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin" />
              {t("scanning")}
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <Search size={18} />
              {t("find_icos")}
              <FeatureCostBadge feature="icoScan" className="bg-black/20 text-white" />
            </span>
          )}
        </Button>
      </div>

      {results && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-base font-semibold text-foreground flex items-center gap-2">
              {t("analysis_results")}
              <span className="text-xs font-normal text-muted-foreground bg-secondary/50 px-2 py-0.5 rounded-full">
                {t("processed", { count: results.length.toString() })}
              </span>
            </h4>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {results.map((ico) => (
              <div 
                key={ico.id}                 className={`glass-card p-5 cursor-pointer border-2 transition-all hover:bg-white/5 ${
                  ico.verdict.includes("AGUARDAR") || ico.verdict.includes("INCOMPLETOS") || ico.verdict.includes("DESCARTADO") ? "border-warning/30 hover:border-warning/60" :
                  ico.verdict.includes("MONITORAR") ? "border-primary/30 hover:border-primary/60" :
                  ico.verdict.includes("OPORTUNIDADE") || ico.verdict.includes("POTENCIAL") ? "border-accent/40 hover:border-accent/70" :
                  ico.verdict.includes("GEMA") ? "border-yellow-500/50 bg-yellow-500/5 shadow-[0_0_15px_rgba(234,179,8,0.2)]" :
                  ico.verdict.includes("MEMECOIN") || ico.verdict.includes("DEFI") || ico.verdict.includes("GAMEFI") || ico.verdict.includes("IA") || ico.verdict.includes("TOKEN") || ico.verdict.includes("RISCO") || ico.verdict.includes("EVITAR") ? "border-destructive/30 hover:border-destructive/60" :
                  "border-success/30 hover:border-success/60"
                }`}
                onClick={() => setSelectedICO(ico)}
              >
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <h5 className="font-bold text-lg text-foreground leading-tight">
                      {ico.name}
                    </h5>
                    <span className="text-xs text-muted-foreground">{ico.symbol} • {ico.blockchain}</span>
                  </div>
                  <div className={`px-2 py-1 rounded text-[10px] font-bold uppercase ${
                    ico.verdict.includes("MONITORAR") ? "bg-primary/15 text-primary" :
                    ico.verdict.includes("POTENCIAL") || ico.verdict.includes("OPORTUNIDADE") ? "bg-accent/20 text-accent" :
                    ico.verdict.includes("CAUTELA") || ico.verdict.includes("AGUARDAR") || ico.verdict.includes("DESCARTADO") || ico.verdict.includes("INCOMPLETOS") ? "bg-warning/20 text-warning" :
                    "bg-destructive/20 text-destructive"
                  }`}>
                    {ico.verdict === "DESCARTADO AUTOMATICAMENTE" ? t("scam_discarded") : ico.verdict}
                  </div>
                </div>

                <div className="space-y-2 mb-4">
                  <div className="flex justify-between items-center bg-background/50 p-2 rounded-lg border border-border/50">
                    <span className="text-muted-foreground text-[11px] uppercase font-bold tracking-wider">{t("adjusted_score")}</span>
                    <span className="font-black text-foreground text-sm">{ico.score.toFixed(1)}<span className="text-[10px] text-muted-foreground font-normal">/10</span></span>
                  </div>

                  {ico.scoreCapReasons?.length > 0 && (
                    <div className="rounded-lg border border-warning/25 bg-warning/10 p-2 text-[11px] text-warning">
                      <span className="font-bold uppercase">Nota travada:</span> {ico.scoreCapReasons[0]}
                    </div>
                  )}
                  
                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div className="bg-background/30 p-2 rounded-lg border border-border/30 flex flex-col justify-between">
                      <span className="text-muted-foreground uppercase font-bold mb-1">Sec / Hype</span>
                      <span className="font-bold text-xs">
                        <span className={ico.scores?.security >= 7 ? "text-success" : ico.scores?.security >= 4 ? "text-warning" : "text-destructive"}>{ico.scores?.security}</span>
                        <span className="text-muted-foreground font-normal mx-1">/</span>
                        <span className="text-primary">{ico.scores?.hype}</span>
                      </span>
                    </div>
                    
                    <div className={`p-2 rounded-lg border flex flex-col justify-between ${
                      ico.security.rugPullRisk === "BAIXO" ? "bg-success/10 border-success/30 text-success" :
                      ico.security.rugPullRisk === "MÉDIO" ? "bg-warning/10 border-warning/30 text-warning" :
                      "bg-destructive/10 border-destructive/30 text-destructive"
                    }`}>
                      <span className="uppercase font-bold mb-1 opacity-80">Risco Contrato</span>
                      <span className="font-bold flex items-center gap-1 text-[11px]">
                        {ico.security.rugPullRisk === "BAIXO" && <ShieldCheck size={12} />}
                        {ico.security.rugPullRisk === "MÉDIO" && <AlertTriangle size={12} />}
                        {(ico.security.rugPullRisk === "ALTO" || ico.security.rugPullRisk === "CRÍTICO") && <ShieldAlert size={12} />}
                        {ico.security.rugPullRisk}
                      </span>
                    </div>
                  </div>
                </div>

                {ico.missingLinks.length > 0 && (
                  <div className="bg-destructive/10 border border-destructive/20 rounded p-2 text-xs text-destructive flex items-start gap-1.5 mt-2">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    <p>{t("missing_links", { count: ico.missingLinks.length.toString() })}</p>
                  </div>
                )}
                
                {ico.missingLinks.length === 0 && !ico.isScamSuspicion && !ico.scoreCapReasons?.length && (
                  <div className="bg-success/10 border border-success/20 rounded p-2 text-xs text-success flex items-start gap-1.5 mt-2">
                    <ShieldCheck size={14} className="shrink-0 mt-0.5" />
                    <p>{t("security_checks_passed")}</p>
                  </div>
                )}

                {ico._sourceCount && ico._sourceCount > 0 && (
                  <div className={`rounded p-2 text-xs flex items-start gap-1.5 mt-2 ${
                    ico._consensusLevel === 'ALTA' ? 'bg-success/10 border border-success/20 text-success' :
                    ico._consensusLevel === 'MÉDIA' ? 'bg-warning/10 border border-warning/20 text-warning' :
                    'bg-muted/30 border border-border/50 text-muted-foreground'
                  }`}>
                    <ShieldCheck size={14} className="shrink-0 mt-0.5" />
                    <p>{t("consensus_level", { level: ico._consensusLevel })} — {t("sources_count", { count: ico._sourceCount.toString() })}: {ico._sources?.join(', ')}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {scanError && (
        <div className="rounded-xl border border-destructive/20 bg-destructive/[0.03] p-5 text-center relative overflow-hidden">
          <div className="absolute -top-12 -left-12 w-24 h-24 bg-destructive/10 rounded-full blur-xl pointer-events-none" />
          <ShieldAlert className="text-destructive mx-auto mb-2 w-8 h-8" />
          <h4 className="text-sm font-black text-white uppercase tracking-widest">
            {scanError.code === "NO_CREDITS" ? "Créditos Insuficientes" : "Falha na Varredura de ICOs"}
          </h4>
          <p className="text-xs text-[#9CA3D4] mt-1.5 max-w-md mx-auto leading-relaxed">
            {scanError.message}
          </p>
          <Button 
            onClick={handleScan}
            className="mt-4 bg-white/10 hover:bg-white/15 text-white border border-white/10"
            size="sm"
          >
            Tentar Novamente
          </Button>
        </div>
      )}

      {!results && !isScanning && !scanError && (
        <div className="text-center py-12 border border-dashed border-border/50 rounded-xl bg-card/20 text-muted-foreground">
          <ShieldAlert size={36} className="mx-auto mb-3 opacity-20" />
          <p className="text-sm">{t("ico_scanner_desc")}</p>
        </div>
      )}
    </div>
  );
}
