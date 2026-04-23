import { useState, useCallback } from "react";
import { Search, ShieldAlert, ShieldCheck, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { scanICOs, ICOAnalysisResult } from "@/lib/ico-analyzer";
import { ICODetailView } from "./ICODetailView";

export function ICOScanner() {
  const [isScanning, setIsScanning] = useState(false);
  const [results, setResults] = useState<ICOAnalysisResult[] | null>(null);
  const [selectedICO, setSelectedICO] = useState<ICOAnalysisResult | null>(null);

  const handleScan = useCallback(async () => {
    setIsScanning(true);
    setResults(null);
    setSelectedICO(null);
    try {
      const resp = await scanICOs();
      setResults(resp);
      toast.success(`${resp.length} ICOs analisados rigorosamente!`);
    } catch (error) {
      toast.error("Erro ao scanear ICOs.");
    } finally {
      setIsScanning(false);
    }
  }, []);

  if (selectedICO) {
    return <ICODetailView ico={selectedICO} onBack={() => setSelectedICO(null)} />;
  }

  return (
    <div className="space-y-6">
      <div className="glass-card p-6 flex flex-col md:flex-row items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <ShieldCheck size={20} className="text-primary" />
            Scanner Rigoroso de ICO / Pré-Venda
          </h3>
          <p className="text-sm text-muted-foreground mt-1 max-w-xl">
            Sistema anti-scam com regras rígidas. Exige links oficiais, presença de auditoria e avalia contrato.
            Qualquer item faltante rebaixa ou descarta automaticamente o projeto.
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
              Analisando...
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <Search size={18} />
              Encontrar ICOs (Rigoroso)
            </span>
          )}
        </Button>
      </div>

      {results && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-base font-semibold text-foreground flex items-center gap-2">
              Resultados da Análise
              <span className="text-xs font-normal text-muted-foreground bg-secondary/50 px-2 py-0.5 rounded-full">
                {results.length} processados
              </span>
            </h4>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {results.map((ico) => (
              <div 
                key={ico.id} 
                className={`glass-card p-5 cursor-pointer border-2 transition-all hover:bg-white/5 ${
                  ico.verdict === "DESCARTADO AUTOMATICAMENTE" ? "border-destructive/30 hover:border-destructive/60" :
                  ico.verdict === "EVITAR" ? "border-destructive/30 hover:border-destructive/60" :
                  ico.verdict === "CAUTELA" ? "border-warning/30 hover:border-warning/60" :
                  ico.verdict === "OPORTUNIDADE" ? "border-accent/40 hover:border-accent/70" :
                  ico.verdict === "GEMA DETECTADA" ? "border-yellow-500/50 bg-yellow-500/5 shadow-[0_0_15px_rgba(234,179,8,0.2)]" :
                  "border-success/30 hover:border-success/60"
                }`}
                onClick={() => setSelectedICO(ico)}
              >
                <div className="flex justify-between items-start mb-3">
                  <div>
                    <h5 className="font-bold text-lg text-foreground leading-tight">
                      {ico.name}
                      {ico.verdict === "GEMA DETECTADA" && " 💎"}
                    </h5>
                    <span className="text-xs text-muted-foreground">{ico.symbol} • {ico.blockchain}</span>
                  </div>
                  <div className={`px-2 py-1 rounded text-[10px] font-bold uppercase ${
                    ico.verdict === "ENTRAR FORTE" ? "bg-success/20 text-success" :
                    ico.verdict === "GEMA DETECTADA" ? "bg-yellow-500/20 text-yellow-500" :
                    ico.verdict === "OPORTUNIDADE" ? "bg-accent/20 text-accent" :
                    ico.verdict === "CAUTELA" ? "bg-warning/20 text-warning" :
                    "bg-destructive/20 text-destructive"
                  }`}>
                    {ico.verdict === "DESCARTADO AUTOMATICAMENTE" ? "🚩 SCAM / DESCARTADO" : ico.verdict}
                  </div>
                </div>

                <div className="space-y-2 mb-4">
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground text-xs">Score Ajustado:</span>
                    <span className="font-bold text-foreground">{ico.score.toFixed(1)}/10</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-muted-foreground text-xs">Auditoria:</span>
                    {ico.security.audited ? (
                      <span className="text-success text-xs font-medium flex items-center gap-1">
                        <ShieldCheck size={12} /> OK ({ico.security.auditorList.join(", ")})
                      </span>
                    ) : (
                      <span className="text-destructive text-xs font-medium flex items-center gap-1">
                        <ShieldAlert size={12} /> AUSENTE
                      </span>
                    )}
                  </div>
                </div>

                {ico.missingLinks.length > 0 && (
                  <div className="bg-destructive/10 border border-destructive/20 rounded p-2 text-xs text-destructive flex items-start gap-1.5 mt-2">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    <p>Faltam {ico.missingLinks.length} links obrigatórios.</p>
                  </div>
                )}
                
                {ico.missingLinks.length === 0 && !ico.isScamSuspicion && (
                  <div className="bg-success/10 border border-success/20 rounded p-2 text-xs text-success flex items-start gap-1.5 mt-2">
                    <ShieldCheck size={14} className="shrink-0 mt-0.5" />
                    <p>Verificações básicas de segurança aprovadas.</p>
                  </div>
                )}

                {ico._sourceCount && ico._sourceCount > 0 && (
                  <div className={`rounded p-2 text-xs flex items-start gap-1.5 mt-2 ${
                    ico._consensusLevel === 'ALTA' ? 'bg-success/10 border border-success/20 text-success' :
                    ico._consensusLevel === 'MÉDIA' ? 'bg-warning/10 border border-warning/20 text-warning' :
                    'bg-muted/30 border border-border/50 text-muted-foreground'
                  }`}>
                    <ShieldCheck size={14} className="shrink-0 mt-0.5" />
                    <p>Consenso {ico._consensusLevel} — {ico._sourceCount} fonte{ico._sourceCount > 1 ? 's' : ''}: {ico._sources?.join(', ')}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {!results && !isScanning && (
        <div className="text-center py-12 border border-dashed border-border/50 rounded-xl bg-card/20 text-muted-foreground">
          <ShieldAlert size={36} className="mx-auto mb-3 opacity-20" />
          <p className="text-sm">Clique em encontrar ICOs para rodar o filtro anti-scam nas pré-vendas listadas.</p>
        </div>
      )}
    </div>
  );
}
