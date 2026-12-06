import { useEffect, useState, type ReactNode } from "react";
import { CalendarDays, Crown, History, Loader2, LogOut, Sparkles, WalletCards, X, Zap } from "lucide-react";
import { authApi } from "@/lib/auth-api";
import { useAuth } from "@/context/AuthContext";
import { Button } from "@/components/ui/button";
import { PersonalNexusHistory, PersonalNexusSetup } from "@/components/PersonalNexusSetup";
import { getUserFacingErrorMessage } from "@/lib/public-messages";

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
    dailyCredits: number;
    monthlyCredits: number;
    purchasedCredits: number;
    total: number;
  };
  featureCosts: Record<string, number>;
  transactions: WalletTransaction[];
};

const FEATURE_LABELS: Record<string, string> = {
  analise_simples: "Análise gráfica manual",
  analise_fundamental: "Análise fundamentalista",
  sinal_print: "Sinal por print",
  scan_simples: "Varredura gráfica global",
  scan_fundamental: "Varredura de hold",
  scan_icos: "Scanner de ICO",
  backtest_basico: "Backtest básico",
  backtest_avancado: "Backtest avançado",
  relatorio_premium: "Relatório premium",
};

const TYPE_LABELS: Record<string, string> = {
  monthly_grant: "Crédito concedido",
  daily_grant: "Créditos diários",
  daily_reset: "Reset do Bônus Diário",
  purchase: "Compra de créditos",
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
  const { user, isAdmin, isAuthenticated, refreshProfile, logout } = useAuth();
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    onClose();
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError("");
    authApi.getWallet(40)
      .then(setWallet)
      .catch((err) => setError(getUserFacingErrorMessage(err, "Não foi possível carregar sua conta agora. Tente novamente.")))
      .finally(() => setLoading(false));
    void refreshProfile();
  }, [open]);

  if (!open) return null;

  const plan = String(wallet?.plan || user?.plano || "free").toUpperCase().replace("PREMIUM", "ULTRA");
  const balance = wallet?.balance.total ?? user?.creditBalance ?? 0;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#4F46E5]/30 bg-[#090919] shadow-[0_30px_100px_rgba(0,0,0,0.55)]">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#090919]/95 px-5 py-4 backdrop-blur-md">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-[#00D1FF]">Conta Nexus</p>
            <h2 className="mt-1 text-xl font-black text-white">Meu Plano e Nexus Credits</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-2 text-white/50 hover:bg-white/5 hover:text-white" aria-label="Fechar">
            <X size={18} />
          </button>
        </header>

        <div className="space-y-5 p-4 md:p-6">
          {isAuthenticated && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => { void handleLogout(); }}
                disabled={loggingOut}
                aria-label="Sair da conta"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#ef6272]/25 bg-[#ef6272]/[0.06] px-4 text-sm font-semibold text-[#f3a0a7] transition-colors hover:bg-[#ef6272]/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ef6272]/60 disabled:cursor-wait disabled:opacity-60"
              >
                {loggingOut ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <LogOut size={16} aria-hidden="true" />}
                {loggingOut ? "Saindo…" : "Sair da conta"}
              </button>
            </div>
          )}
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
                <SummaryCard icon={<Zap size={17} />} label="Saldo disponível" value={isAdmin ? "Incluído" : String(balance)} detail={isAdmin ? "Sem consumo para admin" : "Nexus Credits"} />
                <SummaryCard icon={<CalendarDays size={17} />} label="Bônus diário" value={isAdmin ? "Incluído" : String(wallet?.balance.dailyCredits ?? 0)} detail="Renova todos os dias, não acumula" />
              </div>

              {!isAdmin && (
                <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-center rounded-xl border border-[#4F46E5]/20 bg-[#4F46E5]/8 p-4">
                  <div className="space-y-2">
                    <p className="text-xs font-black uppercase tracking-widest text-white">Saldo disponível: <span className="text-[#00D1FF]">{balance} créditos</span></p>
                    <div className="grid grid-cols-3 gap-4 text-xs text-white/75 bg-black/30 p-3 rounded-lg border border-white/5">
                      <div>
                        <p className="text-[10px] font-bold text-white/40 uppercase">Bônus diário</p>
                        <p className="text-sm font-black text-[#00D1FF]">{wallet?.balance.dailyCredits ?? 0}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-bold text-white/40 uppercase">Plano mensal</p>
                        <p className="text-sm font-black text-white">{wallet?.balance.monthlyCredits ?? 0}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-bold text-white/40 uppercase">Comprados</p>
                        <p className="text-sm font-black text-emerald-400">{wallet?.balance.purchasedCredits ?? 0}</p>
                      </div>
                    </div>
                    <p className="text-[10px] text-white/45">
                      O bônus diário renova todos os dias e não acumula. Créditos comprados não expiram.
                    </p>
                  </div>
                  <Button onClick={() => { onClose(); onOpenPricing(); }} className="bg-gradient-to-r from-[#4F46E5] to-[#00D1FF] font-black">
                    Comprar ou melhorar plano
                  </Button>
                </div>
              )}

              <section>
                <div className="mb-3 flex items-center gap-2">
                  <WalletCards size={16} className="text-[#00D1FF]" />
                  <h3 className="text-xs font-black uppercase tracking-[0.2em] text-white">Custo por recurso</h3>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {Object.entries(wallet?.featureCosts || {}).filter(([key]) => FEATURE_LABELS[key]).map(([key, cost]) => (
                    <div key={key} className="flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.025] px-3 py-2.5">
                      <span className="text-xs font-semibold text-white/65">{FEATURE_LABELS[key]}</span>
                      <span className="text-xs font-black text-amber-300">{isAdmin ? "Incluído" : `${cost} cr.`}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section>
                <div className="mb-3 flex items-center gap-2">
                  <History size={16} className="text-[#00D1FF]" />
                  <h3 className="text-xs font-black uppercase tracking-[0.2em] text-white">Histórico recente</h3>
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
                    Nenhuma movimentação de créditos registrada ainda.
                  </div>
                )}
              </section>

              {isAdmin && (
                <section className="space-y-4">
                  <PersonalNexusSetup />
                  <PersonalNexusHistory />
                </section>
              )}

              <div className="flex items-start gap-2 rounded-xl border border-cyan-400/15 bg-cyan-400/5 p-3 text-[11px] leading-relaxed text-white/50">
                <Sparkles size={14} className="mt-0.5 shrink-0 text-cyan-300" />
                O custo aparece antes de cada recurso. A execução automática pública permanece em breve e não faz parte do consumo atual.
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
