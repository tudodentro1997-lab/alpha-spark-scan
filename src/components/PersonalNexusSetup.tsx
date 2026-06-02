// @ts-nocheck
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  History,
  KeyRound,
  Loader2,
  LockKeyhole,
  PlugZap,
  ShieldCheck,
  Trash2
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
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
  maxConcurrentTrades: 2,
  maxTradesPerDay: 5,
  allowScout: true
};

function StatusBadge({ status }: { status?: string }) {
  const connected = status === "CONNECTED";
  const pending = status === "PENDING";
  const label = connected ? "CONECTADA" : pending ? "AGUARDANDO TESTE" : status === "ERROR" ? "ERRO" : "NAO CONECTADA";
  return (
    <span className={cn(
      "inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] font-semibold",
      connected && "border-emerald-400/35 bg-emerald-400/10 text-emerald-300",
      pending && "border-amber-400/35 bg-amber-400/10 text-amber-300",
      !connected && !pending && "border-white/10 bg-white/[0.03] text-white/55"
    )}>
      {connected ? <CheckCircle2 size={11} /> : <PlugZap size={11} />}
      {label}
    </span>
  );
}

export function PersonalNexusSetup() {
  return (
    <section className="rounded-lg border border-white/10 bg-[#090e14] p-6 text-white">
      <div className="mx-auto max-w-xl py-10 text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-300/20 bg-emerald-300/10">
          <ShieldCheck size={26} className="text-emerald-300" />
        </div>
        <h2 className="text-lg font-black uppercase tracking-widest">Conexao por API em breve</h2>
        <p className="mt-3 text-sm leading-6 text-white/55">
          O app publico usa o Nexus para radar, sinais, entrada sugerida, stop e alvos.
          Compra e venda real por API ainda nao esta disponivel para usuarios publicos.
        </p>
        <div className="mt-5 rounded-md border border-white/10 bg-white/[0.03] px-4 py-3 text-[10px] font-black uppercase tracking-widest text-white/45">
          Nenhuma chave de exchange pode ser cadastrada nesta fase
        </div>
      </div>
    </section>
  );

  const [dashboard, setDashboard] = useState<any>(null);
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [risk, setRisk] = useState(DEFAULT_RISK);
  const [profile, setProfile] = useState("MODERATE");
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const result = await fetchPersonalNexusDashboard();
      setDashboard(result);
      setRisk(result.settings?.riskConfig || DEFAULT_RISK);
      setProfile(result.settings?.tradingProfile || "MODERATE");
    } catch (error) {
      toast.error(error.message || "Nao foi possivel carregar Meu Nexus.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const account = dashboard?.account;
  const enabled = dashboard?.settings?.enabled === true;
  const readyForKeys = dashboard?.credentialStorageReady === true;
  const paperLabel = enabled ? "PREPARADO PARA SIMULACAO" : "NAO CONFIGURADO";
  const canSaveKeys = readyForKeys && apiKey.trim().length >= 10 && apiSecret.trim().length >= 10;

  const saveKeys = async () => {
    setBusy("save-keys");
    try {
      await savePersonalBinanceCredentials(apiKey, apiSecret);
      setApiKey("");
      setApiSecret("");
      toast.success("Conta salva. Agora teste a conexao.");
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy("");
    }
  };

  const testConnection = async () => {
    setBusy("test");
    try {
      await testPersonalBinanceConnection();
      toast.success("Acesso de leitura Spot na Binance validado.");
      await load();
    } catch (error) {
      toast.error(error.message);
      await load();
    } finally {
      setBusy("");
    }
  };

  const removeAccount = async () => {
    setBusy("remove");
    try {
      await removePersonalBinanceConnection();
      toast.success("Conta Binance desconectada.");
      await load();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy("");
    }
  };

  const togglePaper = async (next: boolean) => {
    setBusy("toggle");
    try {
      const result = await updatePersonalNexusSettings({ enabled: next });
      setDashboard(result);
      toast.success(next ? "Configuracao de simulacao habilitada." : "Configuracao de simulacao pausada.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy("");
    }
  };

  const saveRisk = async () => {
    setBusy("risk");
    try {
      const result = await updatePersonalNexusSettings({ tradingProfile: profile, riskConfig: risk });
      setDashboard(result);
      toast.success("Limites pessoais salvos.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy("");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[280px] items-center justify-center rounded-lg border border-white/10 bg-[#0b1016]">
        <Loader2 className="h-5 w-5 animate-spin text-emerald-300" />
      </div>
    );
  }

  return (
    <section className="overflow-hidden rounded-lg border border-white/10 bg-[#090e14] text-white shadow-[0_18px_45px_rgba(0,0,0,0.24)]">
      <header className="flex flex-col gap-4 border-b border-white/8 px-5 py-5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 items-center justify-center rounded-md bg-emerald-400/10 text-emerald-300">
            <Bot size={20} />
          </div>
          <div>
            <h2 className="text-base font-semibold">Meu Nexus</h2>
              <p className="mt-1 max-w-xl text-xs leading-5 text-white/55">
              Sua conexao Spot e seus limites ficam separados dos demais usuarios. Compras e vendas reais ainda estao bloqueadas nesta etapa segura.
            </p>
          </div>
        </div>
        <span className={cn(
          "inline-flex w-fit items-center rounded border px-2.5 py-1.5 text-[11px] font-semibold",
          enabled ? "border-emerald-400/35 bg-emerald-400/10 text-emerald-300" : "border-white/10 bg-white/[0.03] text-white/55"
        )}>
          {paperLabel}
        </span>
      </header>

      <div className="grid gap-0 lg:grid-cols-[1.08fr_0.92fr]">
        <div className="border-b border-white/8 p-5 lg:border-b-0 lg:border-r">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <KeyRound size={16} className="text-emerald-300" />
              <h3 className="text-sm font-medium">Conta de negociacao</h3>
            </div>
            <StatusBadge status={account?.connectionStatus} />
          </div>

          <div className="mb-5 rounded-md border border-white/8 bg-white/[0.025] p-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium">Binance Spot</p>
                <p className="mt-1 text-xs text-white/50">
                  {account?.verificationMessage || "Conecte apenas uma chave sem saque habilitado."}
                </p>
              </div>
              <ShieldCheck size={18} className={account?.permissionsVerified ? "text-emerald-300" : "text-white/25"} />
            </div>
            {account?.balance && (
              <div className="mt-3 flex items-center gap-6 border-t border-white/5 pt-2.5">
                <div>
                  <span className="text-[9px] font-bold text-white/45 uppercase tracking-wider block">Saldo Total</span>
                  <span className="text-xs font-black text-[#00D1FF]">${Number(account.balance.total).toFixed(2)} USDT</span>
                </div>
                <div>
                  <span className="text-[9px] font-bold text-white/45 uppercase tracking-wider block">Saldo Disponível</span>
                  <span className="text-xs font-black text-emerald-400">${Number(account.balance.free).toFixed(2)} USDT</span>
                </div>
              </div>
            )}
          </div>

          {!readyForKeys && (
            <div className="mb-4 flex gap-2 rounded-md border border-amber-400/25 bg-amber-400/[0.06] px-3 py-3 text-xs leading-5 text-amber-100/90">
              <LockKeyhole size={15} className="mt-0.5 shrink-0 text-amber-300" />
              Conexao de contas aguardando ativacao segura no servidor. Nenhuma chave pode ser salva sem protecao.
            </div>
          )}

          <div className="grid gap-3">
            <div>
              <Label htmlFor="nexus-api-key" className="mb-2 block text-xs text-white/65">API Key</Label>
              <Input id="nexus-api-key" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={account?.hasCredentials ? "Nova chave para substituir a atual" : "Binance API Key"} type="password" className="h-10 border-white/10 bg-black/25 text-sm" disabled={!readyForKeys} />
            </div>
            <div>
              <Label htmlFor="nexus-api-secret" className="mb-2 block text-xs text-white/65">API Secret</Label>
              <Input id="nexus-api-secret" value={apiSecret} onChange={(event) => setApiSecret(event.target.value)} placeholder="Binance API Secret" type="password" className="h-10 border-white/10 bg-black/25 text-sm" disabled={!readyForKeys} />
            </div>
          </div>

          {account?.lastError && (
            <p className="mt-3 flex items-center gap-2 text-xs text-rose-300">
              <AlertTriangle size={13} /> {account.lastError}
            </p>
          )}

          <div className="mt-5 flex flex-wrap gap-2">
            <Button size="sm" onClick={saveKeys} disabled={!canSaveKeys || busy !== ""} className="bg-emerald-500 text-black hover:bg-emerald-400">
              {busy === "save-keys" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
              Salvar conexao
            </Button>
            {account?.hasCredentials && (
              <>
                <Button size="sm" variant="outline" onClick={testConnection} disabled={busy !== ""} className="border-white/15 bg-transparent">
                  {busy === "test" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <PlugZap className="mr-2 h-4 w-4" />}
                  Testar acesso
                </Button>
                <Button size="icon" variant="ghost" onClick={removeAccount} disabled={busy !== ""} title="Desconectar conta" className="text-white/50 hover:text-rose-300">
                  <Trash2 size={16} />
                </Button>
              </>
            )}
          </div>
        </div>

        <div className="p-5">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-medium">Configuracao pessoal</h3>
              <p className="mt-1 text-xs text-white/50">Preparacao segura; nenhuma ordem real sera enviada.</p>
            </div>
            <Switch checked={enabled} onCheckedChange={togglePaper} disabled={busy !== ""} aria-label="Preparar configuracao de simulacao" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2 text-xs text-white/60">
              Perfil
              <select value={profile} onChange={(event) => setProfile(event.target.value)} className="mt-2 h-10 w-full rounded-md border border-white/10 bg-[#101720] px-3 text-sm text-white">
                <option value="CONSERVATIVE">Cauteloso</option>
                <option value="MODERATE">Equilibrado</option>
                <option value="OPPORTUNITY">Mais oportunidades</option>
              </select>
            </label>
            <RiskInput label="Risco por trade (%)" value={risk.riskPerTradePct} step="0.1" onChange={(value) => setRisk({ ...risk, riskPerTradePct: value })} />
            <RiskInput label="Perda diaria max. (%)" value={risk.maxDailyLossPct} step="0.1" onChange={(value) => setRisk({ ...risk, maxDailyLossPct: value })} />
            <RiskInput label="Trades simultaneos" value={risk.maxConcurrentTrades} step="1" onChange={(value) => setRisk({ ...risk, maxConcurrentTrades: value })} />
            <RiskInput label="Trades por dia" value={risk.maxTradesPerDay} step="1" onChange={(value) => setRisk({ ...risk, maxTradesPerDay: value })} />
          </div>

          <label className="mt-4 flex items-center justify-between rounded-md border border-white/8 bg-white/[0.025] px-3 py-3 text-xs text-white/70">
            Permitir entradas pequenas de observacao
            <Switch checked={risk.allowScout} onCheckedChange={(value) => setRisk({ ...risk, allowScout: value })} />
          </label>

          <Button size="sm" variant="outline" onClick={saveRisk} disabled={busy !== ""} className="mt-5 w-full border-white/15 bg-transparent">
            {busy === "risk" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Salvar limites pessoais
          </Button>
        </div>
      </div>
    </section>
  );
}

function RiskInput({ label, value, step, onChange }) {
  return (
    <label className="text-xs text-white/60">
      {label}
      <Input type="number" step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="mt-2 h-10 border-white/10 bg-black/25 text-sm" />
    </label>
  );
}

export function PersonalNexusHistory() {
  const [trades, setTrades] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchPersonalNexusTrades()
      .then(setTrades)
      .catch((error) => toast.error(error.message))
      .finally(() => setLoading(false));
  }, []);

  const title = useMemo(() => trades.length === 1 ? "1 operacao pessoal" : `${trades.length} operacoes pessoais`, [trades.length]);

  return (
    <section className="rounded-lg border border-white/10 bg-[#090e14] p-5 text-white">
      <header className="mb-5 flex items-center gap-2">
        <History size={17} className="text-emerald-300" />
        <h2 className="text-sm font-medium">Historico do Meu Nexus</h2>
        <span className="ml-auto text-xs text-white/45">{loading ? "Carregando..." : title}</span>
      </header>
      {!loading && trades.length === 0 ? (
        <div className="rounded-md border border-dashed border-white/10 px-4 py-10 text-center text-sm text-white/45">
          Nenhuma operacao pessoal registrada. Operacoes globais nao aparecem aqui.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-xs">
            <thead className="text-white/45">
              <tr className="border-b border-white/10">
                <th className="pb-3 font-medium">Ativo</th>
                <th className="pb-3 font-medium">Direcao</th>
                <th className="pb-3 font-medium">Status</th>
                <th className="pb-3 font-medium">Modo</th>
                <th className="pb-3 text-right font-medium">Resultado</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((trade) => (
                <tr key={trade._id} className="border-b border-white/5">
                  <td className="py-3 font-medium">{trade.symbol}</td>
                  <td className="py-3">{trade.type}</td>
                  <td className="py-3">{trade.status}</td>
                  <td className="py-3">{trade.mode === "REAL" ? "Real" : "Simulacao"}</td>
                  <td className={cn("py-3 text-right", Number(trade.pnl) >= 0 ? "text-emerald-300" : "text-rose-300")}>{Number(trade.pnl || 0).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
