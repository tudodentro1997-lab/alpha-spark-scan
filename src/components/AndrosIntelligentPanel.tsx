// @ts-nocheck
import React, { useCallback, useEffect, useState } from "react";
import { Activity, Brain, Database, Loader2, MessageSquare, Play, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authFetch } from "@/lib/exchange-hub-api";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

async function androsRequest(path: string, init: RequestInit = {}) {
  const response = await authFetch(`/api/admin/andros-intelligent${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init.headers || {})
    }
  });
  const json = await response.json();
  if (!response.ok || json.success === false) {
    throw new Error(json.message || json.error || "Falha no Andros IA Inteligente.");
  }
  return json.data ?? json;
}

export function AndrosIntelligentPanel() {
  const [dashboard, setDashboard] = useState<any | null>(null);
  const [observations, setObservations] = useState<any[]>([]);
  const [patterns, setPatterns] = useState<any[]>([]);
  const [timelines, setTimelines] = useState<any[]>([]);
  const [learningStats, setLearningStats] = useState<any[]>([]);
  const [assetHistories, setAssetHistories] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<any | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [dashboardData, observationData, patternData, timelineData, learningStatData, assetHistoryData] = await Promise.all([
        androsRequest("/dashboard"),
        androsRequest("/observations?limit=8"),
        androsRequest("/patterns?limit=8"),
        androsRequest("/timelines?limit=6"),
        androsRequest("/learning-stats?limit=12"),
        androsRequest("/assets/history?limit=60")
      ]);
      setDashboard(dashboardData);
      setObservations(Array.isArray(observationData) ? observationData : []);
      setPatterns(Array.isArray(patternData) ? patternData : []);
      setTimelines(Array.isArray(timelineData) ? timelineData : []);
      setLearningStats(Array.isArray(learningStatData) ? learningStatData : []);
      setAssetHistories(Array.isArray(assetHistoryData) ? assetHistoryData : []);
    } catch (error) {
      console.error("Erro ao carregar Andros IA Inteligente:", error);
      toast.error(error instanceof Error ? error.message : "Nao foi possivel carregar o Andros IA Inteligente.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(interval);
  }, [load]);

  const runAction = async (action: string, fn: () => Promise<any>, success: string) => {
    setRunningAction(action);
    try {
      await fn();
      toast.success(success);
      await load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Acao do Andros falhou.");
    } finally {
      setRunningAction(null);
    }
  };

  const ask = async () => {
    if (!question.trim()) return;
    await runAction("chat", async () => {
      const result = await androsRequest("/chat", {
        method: "POST",
        body: JSON.stringify({ question })
      });
      setAnswer(result);
    }, "Resposta gerada pelo cerebro privado.");
  };

  const status = dashboard?.status;
  const enabled = Boolean(status?.enabled);
  const running = Boolean(status?.running);

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl border border-cyan-400/20 bg-gradient-to-br from-[#06131f] via-[#0D1117] to-[#050816] p-6 shadow-[0_0_40px_rgba(0,209,255,0.08)]">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-cyan-300/30 bg-cyan-400/10">
              <Brain className={cn("text-cyan-300", running && "animate-pulse")} size={28} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.32em] text-cyan-300">Admin privado</p>
              <h2 className="mt-1 text-2xl font-black uppercase tracking-tight text-white">Andros IA Inteligente</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-white/55">
                Cerebro separado de observacao. Estuda candles, indicadores, padroes, rejeicoes, continuacoes e outcomes posteriores. Nao envia sinal, nao opera e nao altera o motor principal.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button onClick={() => runAction(enabled ? "disable" : "enable", () => androsRequest("/enabled", { method: "POST", body: JSON.stringify({ enabled: !enabled }) }), enabled ? "Andros IA desligado." : "Andros IA ligado e agendado.")} disabled={Boolean(runningAction)} variant="outline" className={cn("rounded-xl border-white/10 bg-white/5 text-white hover:bg-white/10", enabled ? "border-red-400/20 text-red-100" : "border-emerald-400/20 text-emerald-100")}>
              {runningAction === "disable" || runningAction === "enable" ? <Loader2 size={15} className="animate-spin" /> : <Brain size={15} />}
              {enabled ? "Desligar" : "Ligar Andros IA"}
            </Button>
            <Button onClick={() => runAction("seed", () => androsRequest("/assets/seed", { method: "POST", body: "{}" }), "Ativos fixos semeados.")} disabled={Boolean(runningAction)} className="rounded-xl bg-cyan-400/15 text-cyan-100 hover:bg-cyan-400/25">
              {runningAction === "seed" ? <Loader2 size={15} className="animate-spin" /> : <Database size={15} />}
              Semear ativos
            </Button>
            <Button onClick={() => runAction("cycle", () => androsRequest("/cycle", { method: "POST", body: JSON.stringify({ maxAssets: 8 }) }), "Ciclo observacional concluido.")} disabled={Boolean(runningAction) || running} className="rounded-xl bg-primary text-black hover:bg-primary/90">
              {runningAction === "cycle" || running ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
              Rodar ciclo agora
            </Button>
            <Button onClick={() => runAction("report", () => androsRequest("/reports/daily", { method: "POST", body: "{}" }), "Relatorio diario gerado.")} disabled={Boolean(runningAction)} variant="outline" className="rounded-xl border-white/10 bg-white/5 text-white hover:bg-white/10">
              {runningAction === "report" ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              Gerar relatorio
            </Button>
          </div>
        </div>

        <div className="mt-6 grid gap-3 md:grid-cols-5">
          <MetricCard label="Status" value={enabled ? (running ? "Rodando" : "Ativo") : "Desligado"} tone={enabled ? "green" : "amber"} />
          <MetricCard label="Ativos monitorados" value={dashboard?.assets ?? "-"} />
          <MetricCard label="Observacoes hoje" value={dashboard?.observationsToday ?? "-"} />
          <MetricCard label="Abertas para outcome" value={dashboard?.observationsOpen ?? "-"} />
          <MetricCard label="Timelines hoje" value={dashboard?.timelinesToday ?? "-"} />
        </div>

        {!enabled && (
          <div className="mt-5 rounded-2xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm text-amber-100">
            Andros IA desligado por controle admin. Ele voltara a observar continuamente quando voce clicar em Ligar Andros IA.
          </div>
        )}
      </div>

      <Section title="Ativos monitorados e historico" icon={<Database size={18} />}>
        {assetHistories.length === 0 ? <EmptyState text="Ainda nao ha ativos semeados ou o Mongo nao retornou historico. Use Semear ativos e aguarde os ciclos." /> : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {assetHistories.map((asset) => (
              <div key={`${asset.market}:${asset.symbol}`} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <strong className="text-sm text-white">{asset.symbol}</strong>
                    <div className="mt-2 flex flex-wrap gap-1">
                      <span className="rounded-full bg-cyan-400/10 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-cyan-200">{asset.market}</span>
                      {(asset.tags || []).slice(0, 2).map((tag: string) => (
                        <span key={tag} className="rounded-full bg-white/5 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-white/35">{tag}</span>
                      ))}
                    </div>
                  </div>
                  <span className="rounded-full bg-white/5 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-white/40">
                    {asset.fixed ? "fixo" : "extra"}
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2">
                  <MiniMetric label="Obs." value={asset.observations?.total ?? 0} />
                  <MiniMetric label="Mov." value={asset.timelines?.total ?? 0} />
                  <MiniMetric label="Conf." value={formatRate(asset.timelines?.confirmationRate)} />
                </div>

                <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Historico de movimentos</p>
                  {(asset.topEvents || []).length === 0 ? (
                    <p className="mt-2 text-xs leading-5 text-white/45">Sem movimento historico suficiente ainda.</p>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {asset.topEvents.map((event: any) => (
                        <span key={event.eventType} className="rounded-full bg-cyan-400/10 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-cyan-100">
                          {event.eventType}: {event.count}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-3 rounded-xl border border-white/10 bg-black/20 p-3">
                  <p className="text-[9px] font-black uppercase tracking-widest text-white/35">Ultimo movimento resolvido</p>
                  {asset.lastMovement ? (
                    <>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-black uppercase tracking-widest text-white/70">{asset.lastMovement.eventType}</span>
                        <span className={cn("rounded-full px-2 py-1 text-[9px] font-black uppercase tracking-widest", asset.lastMovement.confirmed ? "bg-emerald-400/10 text-emerald-200" : asset.lastMovement.failed ? "bg-red-400/10 text-red-200" : "bg-amber-400/10 text-amber-200")}>
                          {formatPct(asset.lastMovement.movePct)}
                        </span>
                      </div>
                      <p className="mt-2 line-clamp-3 text-xs leading-5 text-white/50">{asset.lastMovement.summary}</p>
                      {asset.lastMovement.candleIndicatorRead?.learning && (
                        <p className="mt-2 line-clamp-4 text-xs leading-5 text-cyan-100/60">
                          {asset.lastMovement.candleIndicatorRead.learning}
                        </p>
                      )}
                      <p className="mt-2 text-[9px] font-bold uppercase tracking-widest text-white/35">
                        Anteciparam: {asset.lastMovement.anticipated?.length ? asset.lastMovement.anticipated.join(", ") : "nenhum"}
                      </p>
                    </>
                  ) : (
                    <p className="mt-2 text-xs leading-5 text-white/45">Ainda sem outcome resolvido para este ativo.</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="Timeline de movimentos" icon={<RefreshCw size={18} />}>
          {timelines.length === 0 ? <EmptyState text="Ainda nao ha timeline antes/depois. Ela aparece quando uma observacao recebe outcome posterior." /> : (
            <div className="space-y-3">
              {timelines.map((timeline) => {
                const anticipated = (timeline.leadLag || []).filter((item: any) => item.status === "anticipated").map((item: any) => item.indicator);
                const confirmed = (timeline.leadLag || []).filter((item: any) => item.status === "confirmed").map((item: any) => item.indicator);
                const lagged = (timeline.leadLag || []).filter((item: any) => item.status === "lagged").map((item: any) => item.indicator);
                return (
                  <div key={timeline._id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <strong className="text-sm text-white">{timeline.symbol}</strong>
                        <p className="mt-1 text-[10px] font-black uppercase tracking-widest text-white/35">{timeline.eventType} / {timeline.primaryTimeframe}</p>
                      </div>
                      <span className={cn("rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-widest", timeline.confirmed ? "bg-emerald-400/10 text-emerald-200" : timeline.failed ? "bg-red-400/10 text-red-200" : "bg-amber-400/10 text-amber-200")}>
                        {timeline.outcomeLabel || "outcome"}
                      </span>
                    </div>
                    <p className="mt-3 text-xs leading-5 text-white/55">{timeline.summary}</p>
                    {timeline.candleIndicatorRead?.learning && (
                      <div className="mt-3 rounded-xl border border-cyan-400/10 bg-cyan-400/5 p-3">
                        <p className="text-[9px] font-black uppercase tracking-widest text-cyan-200">Candle vs indicadores</p>
                        <p className="mt-2 text-xs leading-5 text-cyan-100/65">{timeline.candleIndicatorRead.learning}</p>
                      </div>
                    )}
                    {timeline.candleIndicatorRead?.firstDirectionalCandle && (
                      <div className="mt-3 grid gap-2 md:grid-cols-4">
                        <MiniMetric label="Candle" value={timeline.candleIndicatorRead.firstDirectionalCandle.candleMove} />
                        <MiniMetric label="Corpo" value={formatPct(timeline.candleIndicatorRead.firstDirectionalCandle.bodyPct)} />
                        <MiniMetric label="Range" value={formatPct(timeline.candleIndicatorRead.firstDirectionalCandle.rangePct)} />
                        <MiniMetric label="Volume" value={formatRatio(timeline.candleIndicatorRead.firstDirectionalCandle.volumeRatio)} />
                      </div>
                    )}
                    <div className="mt-3 grid gap-2 md:grid-cols-3">
                      <MiniMetric label="Move" value={formatPct(timeline.movePct)} />
                      <MiniMetric label="MFE" value={formatPct(timeline.maxFavorableMovePct)} />
                      <MiniMetric label="MAE" value={formatPct(timeline.maxAdverseMovePct)} />
                    </div>
                    <div className="mt-3 space-y-1 text-[10px] font-bold uppercase tracking-widest text-white/40">
                      <p>Anteciparam: {anticipated.length ? anticipated.join(", ") : "nenhum"}</p>
                      <p>Confirmaram: {confirmed.length ? confirmed.join(", ") : "nenhum"}</p>
                      <p>Atrasaram: {lagged.length ? lagged.join(", ") : "nenhum"}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Section>

        <Section title="Observacoes recentes" icon={<Activity size={18} />}>
          {loading && observations.length === 0 ? <LoadingState /> : observations.length === 0 ? <EmptyState text="Ainda nao ha observacoes salvas. Rode um ciclo para iniciar a base." /> : (
            <div className="space-y-3">
              {observations.map((item) => (
                <div key={item._id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <strong className="text-sm text-white">{item.symbol}</strong>
                    <span className="rounded-full bg-cyan-400/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-cyan-200">{item.eventType}</span>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-white/55">{item.hypothesis}</p>
                  <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-bold uppercase tracking-widest text-white/35">
                    <span>{item.market}</span><span>{item.primaryTimeframe}</span><span>{item.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Section title="Estatisticas aprendidas" icon={<Brain size={18} />}>
          {learningStats.length === 0 ? <EmptyState text="Ainda nao ha estatistica consolidada. Ela nasce quando uma observacao vira timeline com outcome posterior." /> : (
            <div className="space-y-3">
              {learningStats.map((stat) => (
                <div key={`${stat.market}:${stat.symbol}:${stat.timeframe}:${stat.eventType}:${stat.indicator}:${stat.role}:${stat.regime}`} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <strong className="text-sm text-white">{stat.symbol}</strong>
                      <p className="mt-1 text-[10px] font-black uppercase tracking-widest text-white/35">{stat.eventType} / {stat.timeframe}</p>
                    </div>
                    <span className="rounded-full bg-cyan-400/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-cyan-200">{stat.sampleStage}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <MiniMetric label="Ocorr." value={stat.occurrences ?? 0} />
                    <MiniMetric label="Conf." value={formatRate(stat.confirmationRate)} />
                    <MiniMetric label="Falha" value={formatRate(stat.failureRate)} />
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <MiniMetric label="Indicador" value={stat.indicator || "-"} />
                    <MiniMetric label="Papel" value={stat.role || "-"} />
                    <MiniMetric label="Regime" value={stat.regime || "-"} />
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <MiniMetric label="Move medio" value={formatPct(stat.avgMovePct)} />
                    <MiniMetric label="MFE medio" value={formatPct(stat.avgMFEPct)} />
                    <MiniMetric label="MAE medio" value={formatPct(stat.avgMAEPct)} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>

        <Section title="Padroes aprendidos" icon={<ShieldCheck size={18} />}>
          {patterns.length === 0 ? <EmptyState text="Ainda nao existe amostra suficiente para padroes aprendidos." /> : (
            <div className="space-y-3">
              {patterns.map((pattern) => (
                <div key={pattern._id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <strong className="text-sm text-white">{pattern.symbolScope}</strong>
                    <span className="rounded-full bg-emerald-400/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-200">{pattern.confidence}</span>
                  </div>
                  <p className="mt-2 text-xs font-black uppercase tracking-widest text-white/70">{pattern.name}</p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <MiniMetric label="Ocorr." value={pattern.occurrences} />
                    <MiniMetric label="Conf." value={`${Math.round((pattern.confirmationRate || 0) * 100)}%`} />
                    <MiniMetric label="Falha" value={`${Math.round((pattern.failureRate || 0) * 100)}%`} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      <Section title="Chat admin do cerebro" icon={<MessageSquare size={18} />}>
        <div className="flex flex-col gap-3 md:flex-row">
          <Input value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ex: O que o BTC ensinou hoje?" className="h-12 rounded-xl border-white/10 bg-black/30 text-white" onKeyDown={(event) => { if (event.key === "Enter") void ask(); }} />
          <Button onClick={ask} disabled={runningAction === "chat" || !question.trim()} className="h-12 rounded-xl bg-cyan-400 text-black hover:bg-cyan-300">
            {runningAction === "chat" ? <Loader2 size={16} className="animate-spin" /> : <MessageSquare size={16} />}
            Perguntar
          </Button>
        </div>

        {answer?.answer && (
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {Object.entries(answer.answer).map(([key, value]) => (
              <div key={key} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                <p className="text-[10px] font-black uppercase tracking-[0.24em] text-cyan-300">{formatAnswerKey(key)}</p>
                <pre className="mt-2 whitespace-pre-wrap break-words text-xs leading-5 text-white/65">{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function MetricCard({ label, value, tone = "cyan" }: { label: string; value: any; tone?: "cyan" | "green" | "amber" }) {
  const tones = {
    cyan: "text-cyan-200 border-cyan-400/15 bg-cyan-400/5",
    green: "text-emerald-200 border-emerald-400/15 bg-emerald-400/5",
    amber: "text-amber-200 border-amber-400/15 bg-amber-400/5"
  };
  return <div className={cn("rounded-2xl border p-4", tones[tone])}><p className="text-[10px] font-black uppercase tracking-[0.24em] opacity-70">{label}</p><p className="mt-2 text-xl font-black text-white">{value}</p></div>;
}

function MiniMetric({ label, value }: { label: string; value: any }) {
  return <div className="rounded-xl border border-white/10 bg-black/20 p-2"><p className="text-[9px] font-black uppercase tracking-widest text-white/35">{label}</p><p className="text-sm font-black text-white">{value}</p></div>;
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return <div className="rounded-3xl border border-white/10 bg-[#0D1117]/80 p-5 shadow-[0_0_30px_rgba(0,0,0,0.18)]"><div className="mb-4 flex items-center gap-2 text-white"><span className="text-cyan-300">{icon}</span><h3 className="text-sm font-black uppercase tracking-[0.22em]">{title}</h3></div>{children}</div>;
}

function EmptyState({ text }: { text: string }) {
  return <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center text-sm text-white/45">{text}</div>;
}

function LoadingState() {
  return <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-sm text-white/45"><Loader2 size={16} className="animate-spin" /> Carregando cerebro privado...</div>;
}

function formatAnswerKey(key: string) {
  return key.replace(/([A-Z])/g, " $1").replace(/^./, (char) => char.toUpperCase());
}

function formatPct(value: any) {
  const n = Number(value);
  return Number.isFinite(n) ? `${n.toFixed(2)}%` : "-";
}

function formatRate(value: any) {
  const n = Number(value);
  return Number.isFinite(n) ? `${Math.round(n * 100)}%` : "-";
}

function formatRatio(value: any) {
  const n = Number(value);
  return Number.isFinite(n) ? `${n.toFixed(2)}x` : "-";
}
