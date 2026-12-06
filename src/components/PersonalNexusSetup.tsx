import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Bot, CheckCircle2, History, KeyRound, Loader2, LockKeyhole, PlugZap, ShieldCheck, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { getUserFacingErrorMessage } from "@/lib/public-messages";
import {
  armPersonalSpotExecution,
  disarmPersonalSpotExecution,
  fetchPersonalNexusDashboard,
  fetchPersonalNexusTrades,
  removePersonalBinanceConnection,
  savePersonalBinanceCredentials,
  testPersonalBinanceConnection,
  updatePersonalNexusSettings
} from "@/lib/personal-nexus-api";

const DEFAULT_RISK = {
  riskPerTradePct: 0.5,
  maxDailyLossPct: 2,
  maxWeeklyLossPct: 5,
  maxConcurrentTrades: 1,
  maxTradesPerDay: 5,
  allowScout: false
};

const READINESS_LABELS: Record<string, string> = {
  "NEXUS_PERSONAL_SPOT_AUTO_EXECUTION_ENABLED=true": "A execução Spot controlada não está habilitada no momento.",
  "Conta nao autorizada como dona da execucao pessoal": "Esta conta não está autorizada para a execução pessoal.",
  "Conta Binance Spot conectada com permissoes verificadas": "Conecte e valide uma conta Binance Spot com permissão de negociação."
};

const tradeStatusLabel = (status: string) => ({
  OPEN: "Aberta",
  CLOSED: "Encerrada",
  ERROR: "Precisa de revisão",
  PENDING: "Aguardando execução"
}[String(status || "").toUpperCase()] || "Em acompanhamento");

const tradeDirectionLabel = (direction: string) => ({
  LONG: "Compra",
  SHORT: "Venda",
  BUY: "Compra",
  SELL: "Venda"
}[String(direction || "").toUpperCase()] || "Não informada");

const formatUsdt = (value: unknown) => {
  if (value === null || value === undefined || value === "") return "Indisponível";
  const amount = Number(value);
  return Number.isFinite(amount)
    ? `US$ ${amount.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : "Indisponível";
};

function StatusBadge({ connected, label }: { connected: boolean; label: string }) {
  return (
    <span className={cn(
      "inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] font-semibold",
      connected ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300" : "border-white/10 bg-white/[0.03] text-white/55"
    )}>
      {connected ? <CheckCircle2 size={11} /> : <PlugZap size={11} />}{label}
    </span>
  );
}

export function PersonalNexusSetup() {
  const [dashboard, setDashboard] = useState<import('@/lib/personal-nexus-api').PersonalNexusDashboard>(null);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [risk, setRisk] = useState(DEFAULT_RISK);
  const [profile, setProfile] = useState("MODERATE");
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(true);
  const [confirmedRealRisk, setConfirmedRealRisk] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const result = await fetchPersonalNexusDashboard();
      setDashboard(result);
      setRisk({ ...DEFAULT_RISK, ...(result.settings?.riskConfig || {}), maxConcurrentTrades: 1, allowScout: false });
      setProfile(result.settings?.tradingProfile || "MODERATE");
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Não foi possível carregar Meu Nexus agora. Tente novamente."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const account = dashboard?.account;
  const readiness = dashboard?.executionReadiness;
  const rollout = readiness?.rollout;
  const realArmed = dashboard?.settings?.realExecutionEnabled === true && dashboard?.settings?.mode === "AUTO";
  const readyForKeys = dashboard?.credentialStorageReady === true;
  const accountConnected = account?.connectionStatus === "CONNECTED" && account?.permissionsVerified === true;
  const rawOrderCap = rollout?.maxOrderUsdt;
  const orderCap = rawOrderCap !== null && rawOrderCap !== undefined && rawOrderCap !== "" && Number.isFinite(Number(rawOrderCap)) && Number(rawOrderCap) > 0
    ? Number(rawOrderCap)
    : null;
  const rawAllocationPct = rollout?.maxAllocationPct;
  const allocationPct = rawAllocationPct !== null && rawAllocationPct !== undefined && rawAllocationPct !== "" && Number.isFinite(Number(rawAllocationPct)) && Number(rawAllocationPct) > 0
    ? Number(rawAllocationPct)
    : null;
  const riskConfirmation = orderCap !== null
    ? `Confirmo o teste com dinheiro real, com teto de ${formatUsdt(orderCap)} por compra${allocationPct !== null ? ` e uso de até ${allocationPct.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% do saldo disponível` : ""}, com saída por stop ou alvo.`
    : allocationPct !== null
      ? `Confirmo o teste com dinheiro real, com uso de até ${allocationPct.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}% do saldo disponível por compra e saída por stop ou alvo.`
      : null;
  const canSaveKeys = readyForKeys && apiKey.trim().length >= 10 && apiSecret.trim().length >= 10;
  const missingReadiness = Array.isArray(readiness?.missing) ? readiness.missing.map((item: string) =>
    READINESS_LABELS[item] || getUserFacingErrorMessage(item, "Um requisito de segurança ainda precisa ser atendido.")
  ) : [];

  const run = async (name: string, action: () => Promise<unknown>, success: string) => {
    setBusy(name);
    try {
      await action();
      toast.success(success);
      setApiKey("");
      setApiSecret("");
      setConfirmedRealRisk(false);
      await load();
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "A operação não foi concluída. Confira os dados e tente novamente."));
      await load();
    } finally {
      setBusy("");
    }
  };

  const saveRisk = () => run("risk", () => updatePersonalNexusSettings({
    tradingProfile: profile,
    riskConfig: { ...risk, maxConcurrentTrades: 1, allowScout: false }
  }), "Limites pessoais salvos.");

  if (loading) {
    return <div className="flex min-h-[280px] items-center justify-center rounded-lg border border-white/10 bg-[#0b1016]"><Loader2 className="h-5 w-5 animate-spin text-emerald-300" /></div>;
  }

  return (
    <section className="overflow-hidden rounded-lg border border-white/10 bg-[#090e14] text-white">
      <header className="flex flex-col gap-4 border-b border-white/8 px-5 py-5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-md bg-emerald-400/10 text-emerald-300"><Bot size={20} /></div>
          <div><h2 className="text-base font-semibold">Meu Nexus Spot</h2><p className="mt-1 max-w-xl text-xs leading-5 text-white/55">Acompanhamento separado da sua conta, com limite de posições e proteção de saída antes de qualquer operação.</p></div>
        </div>
        <StatusBadge connected={realArmed || accountConnected} label={realArmed ? "OPERAÇÃO REAL ATIVA" : accountConnected ? "SPOT CONECTADA" : "NÃO CONECTADA"} />
      </header>

      <div className="grid lg:grid-cols-[1.08fr_0.92fr]">
        <div className="border-b border-white/8 p-5 lg:border-b-0 lg:border-r">
          <div className="mb-5 flex items-center justify-between gap-3"><div className="flex items-center gap-2"><KeyRound size={16} className="text-emerald-300" /><h3 className="text-sm font-medium">Conta Binance Spot</h3></div><StatusBadge connected={accountConnected} label={accountConnected ? "VALIDADA" : "AGUARDANDO"} /></div>

          <div className="mb-5 rounded-md border border-white/8 bg-white/[0.025] p-3">
            <p className="text-sm font-medium">Permissao de negociacao Spot</p>
            <p className="mt-1 text-xs leading-5 text-white/50">{accountConnected ? "Acesso Spot validado para negociação." : account?.hasCredentials ? "A chave está cadastrada; teste a conexão para confirmar as permissões." : "Use uma chave Spot sem permissão de saque."}</p>
            {account?.balance && <div className="mt-3 grid grid-cols-2 gap-4 border-t border-white/5 pt-3"><div><p className="text-[9px] font-bold uppercase text-white/40">Saldo total</p><p className="text-xs font-black text-cyan-300">{formatUsdt(account.balance.total)}</p></div><div><p className="text-[9px] font-bold uppercase text-white/40">Disponível</p><p className="text-xs font-black text-emerald-300">{formatUsdt(account.balance.free)}</p></div></div>}
          </div>

          {!readyForKeys && <div className="mb-4 flex gap-2 rounded-md border border-amber-400/25 bg-amber-400/[0.06] p-3 text-xs text-amber-100/90"><LockKeyhole size={15} className="mt-0.5 shrink-0" />A proteção necessária para armazenar credenciais ainda não está disponível. A conexão não pode ser habilitada.</div>}

          <div className="grid gap-3">
            <div><Label htmlFor="nexus-api-key" className="mb-2 block text-xs text-white/65">Chave de API</Label><Input id="nexus-api-key" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={account?.hasCredentials ? "Nova chave para substituir a atual" : "Chave de acesso Binance"} type="password" disabled={!readyForKeys || realArmed} className="h-10 border-white/10 bg-black/25" /></div>
            <div><Label htmlFor="nexus-api-secret" className="mb-2 block text-xs text-white/65">Segredo da chave</Label><Input id="nexus-api-secret" value={apiSecret} onChange={(event) => setApiSecret(event.target.value)} placeholder="Segredo da chave Binance" type="password" disabled={!readyForKeys || realArmed} className="h-10 border-white/10 bg-black/25" /></div>
          </div>

          {account?.lastError && <p className="mt-3 flex items-center gap-2 text-xs text-rose-300"><AlertTriangle size={13} />Não foi possível validar a conexão. Revise a chave e as permissões da conta.</p>}

          <div className="mt-5 flex flex-wrap gap-2">
            <Button size="sm" onClick={() => run("save", () => savePersonalBinanceCredentials(apiKey, apiSecret), "Conta salva. Agora teste o acesso Spot.")} disabled={!canSaveKeys || busy !== "" || realArmed} className="bg-emerald-500 text-black hover:bg-emerald-400">{busy === "save" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}Salvar conexão</Button>
            {account?.hasCredentials && <><Button size="sm" variant="outline" onClick={() => run("test", testPersonalBinanceConnection, "Acesso Spot e permissões de negociação confirmados.")} disabled={busy !== "" || realArmed} className="border-white/15 bg-transparent">{busy === "test" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlugZap className="mr-2 h-4 w-4" />}Testar acesso</Button><Button size="icon" variant="ghost" onClick={() => run("remove", removePersonalBinanceConnection, "Conta Binance desconectada.")} disabled={busy !== "" || realArmed} title="Desconectar conta" className="text-white/50 hover:text-rose-300"><Trash2 size={16} /></Button></>}
          </div>
        </div>

        <div className="p-5">
          <h3 className="text-sm font-medium">Operação Spot controlada</h3>
          <p className="mt-1 text-xs leading-5 text-white/50">Disponível apenas para compras Spot de BTC, ETH e SOL. A observação inicial não libera uma compra real.</p>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <label className="col-span-2 text-xs text-white/60">Perfil<select value={profile} onChange={(event) => setProfile(event.target.value)} disabled={realArmed} className="mt-2 h-10 w-full rounded-md border border-white/10 bg-[#101720] px-3 text-sm text-white"><option value="CONSERVATIVE">Cauteloso</option><option value="MODERATE">Equilibrado</option><option value="OPPORTUNITY">Mais oportunidades</option></select></label>
            <RiskInput label="Risco por trade (%)" value={risk.riskPerTradePct} step="0.1" disabled={realArmed} onChange={(value) => setRisk({ ...risk, riskPerTradePct: value })} />
            <RiskInput label="Perda diária máxima (%)" value={risk.maxDailyLossPct} step="0.1" disabled={realArmed} onChange={(value) => setRisk({ ...risk, maxDailyLossPct: value })} />
            <RiskInput label="Operações simultâneas" value={1} step="1" disabled onChange={() => undefined} />
            <RiskInput label="Trades por dia" value={risk.maxTradesPerDay} step="1" disabled={realArmed} onChange={(value) => setRisk({ ...risk, maxTradesPerDay: value })} />
          </div>

          <Button size="sm" variant="outline" onClick={saveRisk} disabled={busy !== "" || realArmed} className="mt-5 w-full border-white/15 bg-transparent">{busy === "risk" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar limites pessoais</Button>

          <div className="mt-5 rounded-md border border-amber-400/20 bg-amber-400/[0.06] p-3 text-xs leading-5 text-amber-100/85">Use uma chave sem permissão de saque. O Nexus não garante lucro; uma saída por stop pode resultar em prejuízo.</div>

          {!realArmed ? <div className="mt-4 space-y-3">
            {riskConfirmation ? <label className="flex items-start gap-3 text-xs leading-5 text-white/70"><input type="checkbox" checked={confirmedRealRisk} onChange={(event) => setConfirmedRealRisk(event.target.checked)} className="mt-1" />{riskConfirmation}</label> : <p className="text-xs leading-5 text-amber-200/80">O limite de exposição não está disponível. A ativação permanece bloqueada até que o servidor informe esse valor.</p>}
            <Button onClick={() => run("arm", armPersonalSpotExecution, "Operação Spot controlada ativada.")} disabled={busy !== "" || !confirmedRealRisk || riskConfirmation === null || readiness?.canExecuteRealOrders !== true} className="w-full bg-emerald-500 font-bold text-black hover:bg-emerald-400">{busy === "arm" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}Ativar operação controlada</Button>
            {missingReadiness.length > 0 && <p className="text-[11px] leading-5 text-white/45">Para habilitar: {missingReadiness.join("; ")}</p>}
          </div> : <Button onClick={() => run("disarm", disarmPersonalSpotExecution, "Novas compras automáticas foram pausadas.")} disabled={busy !== ""} variant="outline" className="mt-4 w-full border-rose-400/30 text-rose-200">{busy === "disarm" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Square className="mr-2 h-4 w-4" />}Pausar novas compras</Button>}
        </div>
      </div>
    </section>
  );
}

function RiskInput({ label, value, step, onChange, disabled = false }) {
  return <label className="text-xs text-white/60">{label}<Input type="number" step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} disabled={disabled} className="mt-2 h-10 border-white/10 bg-black/25" /></label>;
}

export function PersonalNexusHistory() {
  const [trades, setTrades] = useState<import('@/lib/personal-nexus-api').PersonalNexusTrade[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { fetchPersonalNexusTrades().then(setTrades).catch((error) => toast.error(getUserFacingErrorMessage(error, "Não foi possível carregar o histórico agora."))).finally(() => setLoading(false)); }, []);
  const title = useMemo(() => trades.length === 1 ? "1 operação pessoal" : `${trades.length} operações pessoais`, [trades.length]);

  return (
    <section className="rounded-lg border border-white/10 bg-[#090e14] p-5 text-white">
      <header className="mb-5 flex items-center gap-2"><History size={17} className="text-emerald-300" /><h2 className="text-sm font-medium">Histórico do Meu Nexus</h2><span className="ml-auto text-xs text-white/45">{loading ? "Carregando..." : title}</span></header>
      {!loading && trades.length === 0 ? <div className="rounded-md border border-dashed border-white/10 px-4 py-10 text-center text-sm text-white/45">Nenhuma operação pessoal registrada.</div> : <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-left text-xs"><thead className="text-white/45"><tr className="border-b border-white/10"><th className="pb-3">Ativo</th><th className="pb-3">Direção</th><th className="pb-3">Situação</th><th className="pb-3">Modalidade</th><th className="pb-3 text-right">Resultado (USDT)</th></tr></thead><tbody>{trades.map((trade) => { const pnl = Number(trade.pnl); const pnlKnown = trade.pnl !== null && trade.pnl !== undefined && trade.pnl !== "" && Number.isFinite(pnl) && trade.pnlReliable !== false; return <tr key={trade._id} className="border-b border-white/5"><td className="py-3 font-medium">{trade.symbol}</td><td className="py-3">{tradeDirectionLabel(trade.type)}</td><td className="py-3">{tradeStatusLabel(trade.status)}</td><td className="py-3">{trade.mode === "REAL" ? "Real" : trade.mode === "PAPER" ? "Simulada" : "Indisponível"}</td><td className={cn("py-3 text-right", !pnlKnown ? "text-amber-200" : pnl >= 0 ? "text-emerald-300" : "text-rose-300")}>{pnlKnown ? pnl.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "Em conferência"}</td></tr>; })}</tbody></table></div>}
    </section>
  );
}
