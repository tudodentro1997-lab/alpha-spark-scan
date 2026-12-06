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
import { getUserFacingErrorMessage, getUserFacingIcoVerdict } from "@/lib/public-messages";

const getIcoRiskLabel = (risk: string) => ({
  BAIXO: "Sem alerta elevado identificado",
  "MÉDIO": "Moderado na triagem",
  ALTO: "Elevado na triagem",
  "CRÍTICO": "Elevado na triagem",
  DESCONHECIDO: "Não confirmado",
}[risk] || "Não confirmado");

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
    } catch (error: unknown) {
      const detail = error && typeof error === 'object' ? error as { message?: unknown; code?: string } : null;
      const rawMessage = String(detail?.message || "");
      const msg = getUserFacingErrorMessage(error, "Não foi possível concluir a busca por projetos agora. Tente novamente.");
      const code = detail?.code || (rawMessage.includes("crédito") || rawMessage.includes("credit") ? "NO_CREDITS" : "API_ERROR");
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
              Dados públicos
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
                  ico.verdict.includes("RISCO") || ico.verdict.includes("EVITAR") ? "border-destructive/30 hover:border-destructive/60" :
                  ico.verdict.includes("AGUARDAR") || ico.verdict.includes("INCOMPLETOS") || ico.verdict.includes("CAUTELA") || ico.verdict.includes("DESCARTADO") ? "border-warning/30 hover:border-warning/60" :
                  "border-primary/25 hover:border-primary/50"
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
                    ico.verdict.includes("RISCO") || ico.verdict.includes("EVITAR") ? "bg-destructive/20 text-destructive" :
                    ico.verdict.includes("CAUTELA") || ico.verdict.includes("AGUARDAR") || ico.verdict.includes("INCOMPLETOS") ? "bg-warning/20 text-warning" :
                    "bg-primary/15 text-primary"
                  }`}>
                    {getUserFacingIcoVerdict(ico.verdict)}
                  </div>
                </div>

                <div className="space-y-2 mb-4">
                  <div className="grid grid-cols-2 gap-2 text-[10px]">
                    <div className="bg-background/30 p-2 rounded-lg border border-border/30">
                      <span className="text-muted-foreground uppercase font-bold">Classificação da triagem</span>
                      <p className="m-0 mt-1 font-bold text-foreground">{getIcoRiskLabel(ico.security?.rugPullRisk)}</p>
                    </div>
                    <div className="bg-background/30 p-2 rounded-lg border border-border/30">
                      <span className="text-muted-foreground uppercase font-bold">Links pendentes</span>
                      <p className="m-0 mt-1 font-bold text-foreground">{ico.missingLinks.length ? ico.missingLinks.length : "Nenhuma pendência listada"}</p>
                    </div>
                  </div>
                  <p className="m-0 rounded-lg border border-warning/20 bg-warning/5 p-2 text-[10px] leading-relaxed text-warning/80">
                    Triagem automatizada: ausência de alertas não comprova segurança nem prevê retorno.
                  </p>
                </div>

                {ico.missingLinks.length > 0 && (
                  <div className="bg-destructive/10 border border-destructive/20 rounded p-2 text-xs text-destructive flex items-start gap-1.5 mt-2">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    <p>{t("missing_links", { count: ico.missingLinks.length.toString() })}</p>
                  </div>
                )}
                
                {ico._sourceCount && ico._sourceCount > 0 && (
                  <div className="rounded p-2 text-xs flex items-start gap-1.5 mt-2 bg-muted/30 border border-border/50 text-muted-foreground">
                    <ShieldCheck size={14} className="shrink-0 mt-0.5" />
                    <p>Fontes consultadas ({ico._sourceCount}): {ico._sources?.join(', ') || "não identificadas"}. A quantidade de fontes não confirma, por si só, a veracidade das informações.</p>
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
            {getUserFacingErrorMessage(scanError.message, "Não foi possível concluir a varredura agora. Tente novamente mais tarde.")}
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
