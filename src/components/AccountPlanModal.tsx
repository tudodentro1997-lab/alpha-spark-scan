import { useEffect, useState, type ReactNode } from "react";
import { Bell, CalendarDays, Crown, History, Loader2, Sparkles, WalletCards, X, Zap } from "lucide-react";
import { authApi } from "@/lib/auth-api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

type WalletTransaction = {
  id: string;
  type: "monthly_grant" | "daily_grant" | "purchase" | "usage" | "adjustment";
  amount: number;
  featureUsed?: string | null;
  createdAt: string;
};

type WalletData = {
  isAdmin: boolean;
  plan: string;
  planLimits: {
    monthlyCredits: number;
    dailyCredits: number;
    maxCoins: number;
    historyLimit: number;
  };
  balance: {
    monthlyCredits: number;
    purchasedCredits: number;
    total: number;
  };
  featureCosts: Record<string, number>;
  transactions: WalletTransaction[];
};

type WhatsappAlertSettings = {
  enabled: boolean;
  phone: string;
  minStage: "ENTRY" | "EXECUTABLE";
  minScore: number;
  cooldownMinutes: number;
  autoScan: {
    enabled: boolean;
    intervalMinutes: number;
    market: "spot" | "futures";
    mode: "safe" | "aggressive";
    lastRunAt?: string | null;
    nextRunAt?: string | null;
  };
  configured?: boolean;
  providerEnabled?: boolean;
};

const FEATURE_LABELS: Record<string, string> = {
  analise_simples: "Analise grafica manual",
  analise_fundamental: "Analise fundamentalista",
  sinal_print: "Sinal por print",
  scan_simples: "Varredura grafica global",
  scan_fundamental: "Varredura de hold",
  scan_icos: "Scanner de ICO",
  backtest_basico: "Backtest basico",
  backtest_avancado: "Backtest avancado",
  relatorio_premium: "Relatorio premium",
};

const TYPE_LABELS: Record<string, string> = {
  monthly_grant: "Credito concedido",
  daily_grant: "Creditos diarios",
  purchase: "Compra de creditos",
  usage: "Recurso utilizado",
  adjustment: "Ajuste de saldo",
};

export function AccountPlanModal({
  open,
  onClose,
  onOpenPricing,
}: {
  open: boolean;
  onClose: () => void;
  onOpenPricing: () => void;
}) {
  const { user, isAdmin, refreshProfile } = useAuth();
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [whatsapp, setWhatsapp] = useState<WhatsappAlertSettings | null>(null);
  const [whatsappDraft, setWhatsappDraft] = useState<WhatsappAlertSettings>({
    enabled: false,
    phone: "",
    minStage: "ENTRY",
    minScore: 70,
    cooldownMinutes: 60,
    autoScan: {
      enabled: false,
      intervalMinutes: 30,
      market: "spot",
      mode: "safe",
    },
  });
  const [savingWhatsapp, setSavingWhatsapp] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError("");
    Promise.all([
      authApi.getWallet(40),
      authApi.getWhatsappAlerts().catch(() => null)
    ])
      .then(([walletData, whatsappData]) => {
        setWallet(walletData);
        if (whatsappData) {
          setWhatsapp(whatsappData);
          setWhatsappDraft({
            enabled: Boolean(whatsappData.enabled),
            phone: whatsappData.phone || "",
            minStage: whatsappData.minStage || "ENTRY",
            minScore: Number(whatsappData.minScore || 70),
            cooldownMinutes: Number(whatsappData.cooldownMinutes || 60),
            autoScan: {
              enabled: Boolean(whatsappData.autoScan?.enabled),
              intervalMinutes: Number(whatsappData.autoScan?.intervalMinutes || 30),
              market: whatsappData.autoScan?.market === "futures" ? "futures" : "spot",
              mode: whatsappData.autoScan?.mode === "aggressive" ? "aggressive" : "safe",
              lastRunAt: whatsappData.autoScan?.lastRunAt || null,
              nextRunAt: whatsappData.autoScan?.nextRunAt || null,
            },
            configured: Boolean(whatsappData.configured),
            providerEnabled: Boolean(whatsappData.providerEnabled),
          });
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Falha ao carregar sua conta."))
      .finally(() => setLoading(false));
    void refreshProfile();
  }, [open]);

  const saveWhatsappAlerts = async () => {
    setSavingWhatsapp(true);
    try {
      const saved = await authApi.updateWhatsappAlerts(whatsappDraft);
      setWhatsapp(saved);
      setWhatsappDraft({
        enabled: Boolean(saved.enabled),
        phone: saved.phone || "",
        minStage: saved.minStage || "ENTRY",
        minScore: Number(saved.minScore || 70),
        cooldownMinutes: Number(saved.cooldownMinutes || 60),
        autoScan: {
          enabled: Boolean(saved.autoScan?.enabled),
          intervalMinutes: Number(saved.autoScan?.intervalMinutes || 30),
          market: saved.autoScan?.market === "futures" ? "futures" : "spot",
          mode: saved.autoScan?.mode === "aggressive" ? "aggressive" : "safe",
          lastRunAt: saved.autoScan?.lastRunAt || null,
          nextRunAt: saved.autoScan?.nextRunAt || null,
        },
        configured: Boolean(saved.configured),
        providerEnabled: Boolean(saved.providerEnabled),
      });
      toast.success(saved.enabled ? "Alertas de WhatsApp ativados." : "Alertas de WhatsApp desativados.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao salvar alertas de WhatsApp.");
    } finally {
      setSavingWhatsapp(false);
    }
  };

  if (!open) return null;

  const plan = String(wallet?.plan || user?.plano || "free").toUpperCase().replace("PREMIUM", "ULTRA");
  const balance = wallet?.balance.total ?? user?.creditBalance ?? 0;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#4F46E5]/30 bg-[#090919] shadow-[0_30px_100px_rgba(0,0,0,0.55)]">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#090919]/95 px-5 py-4 backdrop-blur-md">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-[#00D1FF]">Conta Alpha Spark</p>
            <h2 className="mt-1 text-xl font-black text-white">Meu Plano e Spark Credits</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-white/50 hover:bg-white/5 hover:text-white" aria-label="Fechar">
            <X size={18} />
          </button>
        </header>

        <div className="space-y-5 p-4 md:p-6">
          {loading ? (
            <div className="flex min-h-64 items-center justify-center gap-3 text-sm font-bold text-white/60">
              <Loader2 size={20} className="animate-spin text-[#00D1FF]" /> Carregando sua conta
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-400/25 bg-red-400/10 p-4 text-sm text-red-200">{error}</div>
          ) : (
            <>
              <div className="grid gap-3 md:grid-cols-3">
                <SummaryCard icon={<Crown size={17} />} label="Plano atual" value={plan} detail={isAdmin ? "Acesso administrativo" : "Assinatura ativa"} />
                <SummaryCard icon={<Zap size={17} />} label="Saldo disponivel" value={isAdmin ? "Incluido" : String(balance)} detail={isAdmin ? "Sem consumo para admin" : "Spark Credits"} />
                <SummaryCard icon={<CalendarDays size={17} />} label="Creditos diarios" value={isAdmin ? "Incluido" : `+${wallet?.planLimits.dailyCredits || 0}`} detail="Acumulados diariamente" />
              </div>

              {!isAdmin && (
                <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-center rounded-xl border border-[#4F46E5]/20 bg-[#4F46E5]/8 p-4">
                  <div>
                    <p className="text-xs font-black uppercase tracking-widest text-white">Detalhes do saldo</p>
                    <p className="mt-1 text-xs text-white/55">
                      Plano e creditos diarios: {wallet?.balance.monthlyCredits || 0}. Comprados: {wallet?.balance.purchasedCredits || 0}.
                    </p>
                  </div>
                  <Button onClick={() => { onClose(); onOpenPricing(); }} className="bg-gradient-to-r from-[#4F46E5] to-[#00D1FF] font-black">
                    Comprar ou melhorar plano
                  </Button>
                </div>
              )}

              <section className="rounded-xl border border-emerald-400/15 bg-emerald-400/5 p-4">
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2">
                    <Bell size={16} className="mt-0.5 text-emerald-300" />
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-[0.2em] text-white">Alertas por WhatsApp</h3>
                      <p className="mt-1 text-[11px] leading-relaxed text-white/50">
                        Receba mensagem quando a varredura automatica encontrar entrada valida com ativo, entrada, stop e alvos.
                      </p>
                    </div>
                  </div>
                  <span className={`rounded-md border px-2 py-1 text-[9px] font-black uppercase tracking-widest ${whatsappDraft.enabled ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-200" : "border-white/10 bg-white/5 text-white/45"}`}>
                    {whatsappDraft.enabled ? "Ligado" : "Desligado"}
                  </span>
                </div>

                {whatsapp?.providerEnabled === false && (
                  <div className="mb-3 rounded-lg border border-amber-300/20 bg-amber-300/10 p-3 text-[11px] leading-relaxed text-amber-100/80">
                    Provedor WhatsApp ainda nao configurado no servidor. Cadastre o usuario agora; o envio real libera ao configurar Twilio no .env.
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-[1.3fr_0.7fr_0.7fr]">
                  <label className="space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-widest text-white/45">WhatsApp</span>
                    <Input
                      value={whatsappDraft.phone}
                      onChange={(event) => setWhatsappDraft((current) => ({ ...current, phone: event.target.value }))}
                      placeholder="+55 11 99999-9999"
                      className="h-11 rounded-xl border-white/10 bg-black/25 text-sm text-white placeholder:text-white/25"
                    />
                  </label>
                  <label className="space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-widest text-white/45">Sinal minimo</span>
                    <select
                      value={whatsappDraft.minStage}
                      onChange={(event) => setWhatsappDraft((current) => ({ ...current, minStage: event.target.value as "ENTRY" | "EXECUTABLE" }))}
                      className="h-11 w-full rounded-xl border border-white/10 bg-black/25 px-3 text-sm font-bold text-white outline-none"
                    >
                      <option value="ENTRY">ENTRY</option>
                      <option value="EXECUTABLE">EXECUTABLE</option>
                    </select>
                  </label>
                  <label className="space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-widest text-white/45">Score minimo</span>
                    <Input
                      type="number"
                      min={50}
                      max={95}
                      value={whatsappDraft.minScore}
                      onChange={(event) => setWhatsappDraft((current) => ({ ...current, minScore: Number(event.target.value) }))}
                      className="h-11 rounded-xl border-white/10 bg-black/25 text-sm text-white"
                    />
                  </label>
                </div>

                <div className="mt-3 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <label className="flex items-center gap-2 text-xs font-bold text-white/65">
                    <input
                      type="checkbox"
                      checked={whatsappDraft.enabled}
                      onChange={(event) => setWhatsappDraft((current) => ({ ...current, enabled: event.target.checked }))}
                      className="h-4 w-4 accent-emerald-400"
                    />
                    Ativar alertas de entrada valida
                  </label>
                  <Button onClick={saveWhatsappAlerts} disabled={savingWhatsapp} className="bg-gradient-to-r from-emerald-400 to-cyan-400 font-black text-black">
                    {savingWhatsapp ? "Salvando..." : "Salvar WhatsApp"}
                  </Button>
                </div>

                <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-widest text-white/60">Autoscan para WhatsApp</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-white/45">
                        O feed da aba Sinais atualiza a cada 15 minutos para todos. Esta opção controla apenas a frequência dos alertas enviados ao seu WhatsApp.
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-xs font-bold text-white/65">
                      <input
                        type="checkbox"
                        checked={whatsappDraft.autoScan.enabled}
                        onChange={(event) => setWhatsappDraft((current) => ({
                          ...current,
                          autoScan: { ...current.autoScan, enabled: event.target.checked }
                        }))}
                        className="h-4 w-4 accent-cyan-400"
                      />
                      Enviar automaticamente
                    </label>
                  </div>

                  <div className="mt-3 grid gap-3 md:grid-cols-3">
                    <label className="space-y-1.5">
                      <span className="text-[10px] font-black uppercase tracking-widest text-white/45">Intervalo</span>
                      <select
                        value={whatsappDraft.autoScan.intervalMinutes}
                        onChange={(event) => setWhatsappDraft((current) => ({
                          ...current,
                          autoScan: { ...current.autoScan, intervalMinutes: Number(event.target.value) }
                        }))}
                        className="h-11 w-full rounded-xl border border-white/10 bg-black/25 px-3 text-sm font-bold text-white outline-none"
                      >
                        <option value={30}>30 minutos</option>
                        <option value={60}>60 minutos</option>
                        <option value={120}>120 minutos</option>
                      </select>
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-[10px] font-black uppercase tracking-widest text-white/45">Mercado</span>
                      <select
                        value={whatsappDraft.autoScan.market}
                        onChange={(event) => setWhatsappDraft((current) => ({
                          ...current,
                          autoScan: { ...current.autoScan, market: event.target.value as "spot" | "futures" }
                        }))}
                        className="h-11 w-full rounded-xl border border-white/10 bg-black/25 px-3 text-sm font-bold text-white outline-none"
                      >
                        <option value="spot">Spot</option>
                        <option value="futures">Futuros</option>
                      </select>
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-[10px] font-black uppercase tracking-widest text-white/45">Modo</span>
                      <select
                        value={whatsappDraft.autoScan.mode}
                        onChange={(event) => setWhatsappDraft((current) => ({
                          ...current,
                          autoScan: { ...current.autoScan, mode: event.target.value as "safe" | "aggressive" }
                        }))}
                        className="h-11 w-full rounded-xl border border-white/10 bg-black/25 px-3 text-sm font-bold text-white outline-none"
                      >
                        <option value="safe">Seguro</option>
                        <option value="aggressive">Agressivo</option>
                      </select>
                    </label>
                  </div>

                  {whatsappDraft.autoScan.nextRunAt && (
                    <p className="mt-3 text-[10px] font-bold text-cyan-100/60">
                      Próximo alerta/scan do WhatsApp: {new Date(whatsappDraft.autoScan.nextRunAt).toLocaleString("pt-BR")}
                    </p>
                  )}
                </div>
              </section>

              <section>
                <div className="mb-3 flex items-center gap-2">
                  <WalletCards size={16} className="text-[#00D1FF]" />
                  <h3 className="text-xs font-black uppercase tracking-[0.2em] text-white">Custo por recurso</h3>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {Object.entries(wallet?.featureCosts || {}).filter(([key]) => FEATURE_LABELS[key]).map(([key, cost]) => (
                    <div key={key} className="flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.025] px-3 py-2.5">
                      <span className="text-xs font-semibold text-white/65">{FEATURE_LABELS[key]}</span>
                      <span className="text-xs font-black text-amber-300">{isAdmin ? "Incluido" : `${cost} cr.`}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <div className="mb-3 flex items-center gap-2">
                  <History size={16} className="text-[#00D1FF]" />
                  <h3 className="text-xs font-black uppercase tracking-[0.2em] text-white">Historico recente</h3>
                </div>
                {wallet?.transactions.length ? (
                  <div className="overflow-hidden rounded-xl border border-white/10">
                    {wallet.transactions.map((transaction) => (
                      <div key={transaction.id} className="grid grid-cols-[1fr_auto] gap-3 border-b border-white/8 bg-white/[0.02] px-3 py-3 last:border-b-0 md:grid-cols-[1fr_160px_90px]">
                        <div>
                          <p className="text-xs font-bold text-white">{FEATURE_LABELS[transaction.featureUsed || ""] || TYPE_LABELS[transaction.type] || transaction.type}</p>
                          <p className="mt-0.5 text-[10px] text-white/40">{TYPE_LABELS[transaction.type] || transaction.type}</p>
                        </div>
                        <span className="hidden self-center text-[11px] text-white/45 md:block">{new Date(transaction.createdAt).toLocaleString("pt-BR")}</span>
                        <span className={`self-center text-right text-sm font-black ${transaction.amount >= 0 ? "text-emerald-300" : "text-amber-300"}`}>
                          {transaction.amount >= 0 ? "+" : ""}{transaction.amount}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-white/40">
                    Nenhuma movimentacao de creditos registrada ainda.
                  </div>
                )}
              </section>

              <div className="flex items-start gap-2 rounded-xl border border-cyan-400/15 bg-cyan-400/5 p-3 text-[11px] leading-relaxed text-white/50">
                <Sparkles size={14} className="mt-0.5 shrink-0 text-cyan-300" />
                O custo aparece antes de cada recurso. A execucao automatica publica permanece em breve e nao faz parte do consumo atual.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function SummaryCard({ icon, label, value, detail }: { icon: ReactNode; label: string; value: string; detail: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-gradient-to-br from-white/[0.04] to-[#4F46E5]/5 p-4">
      <div className="flex items-center gap-2 text-[#00D1FF]">{icon}<span className="text-[10px] font-black uppercase tracking-widest text-white/45">{label}</span></div>
      <p className="mt-3 text-2xl font-black text-white">{value}</p>
      <p className="mt-1 text-[11px] text-white/40">{detail}</p>
    </div>
  );
}
