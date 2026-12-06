import React, { useCallback, useEffect, useState } from "react";
import { Activity, Brain, Database, Layers, Loader2, MessageSquare, Play, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authFetch } from "@/lib/exchange-hub-api";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { getUserFacingErrorMessage } from "@/lib/public-messages";
import type {
  AssetHistory, DailyReport, IndicatorConfiguration, IndicatorRole, LearnedPattern,
  LearningSummary, Observation, ObserverAnswer, ObserverAudit, ObserverDashboard,
  ObserverSimilarity, StatRange, Timeline,
} from '@/lib/andros-intelligent-types';

async function androsRequest<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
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
  const [dashboard, setDashboard] = useState<ObserverDashboard | null>(null);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [patterns, setPatterns] = useState<LearnedPattern[]>([]);
  const [timelines, setTimelines] = useState<Timeline[]>([]);
  const [learningStats, setLearningStats] = useState<LearnedPattern[]>([]);
  const [indicatorLearning, setIndicatorLearning] = useState<LearnedPattern[]>([]);
  const [marketStatePatterns, setMarketStatePatterns] = useState<LearnedPattern[]>([]);
  const [patternAggregates, setPatternAggregates] = useState<LearnedPattern[]>([]);
  const [audit, setAudit] = useState<ObserverAudit | null>(null);
  const [learningSummary, setLearningSummary] = useState<LearningSummary | null>(null);
  const [assetHistories, setAssetHistories] = useState<AssetHistory[]>([]);
  const [similarity, setSimilarity] = useState<ObserverSimilarity | null>(null);
  const [latestReport, setLatestReport] = useState<DailyReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [runningAction, setRunningAction] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<ObserverAnswer | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [dashboardData, observationData, patternData, timelineData, learningStatData, indicatorLearningData, marketStatePatternData, patternAggregateData, auditData, learningSummaryData, assetHistoryData, similarityData] = await Promise.all([
        androsRequest<ObserverDashboard>("/dashboard"),
        androsRequest<Observation[]>("/observations?limit=8"),
        androsRequest<LearnedPattern[]>("/patterns?limit=8"),
        androsRequest<Timeline[]>("/timelines?limit=6"),
        androsRequest<LearnedPattern[]>("/learning-stats?limit=12"),
        androsRequest<LearnedPattern[]>("/indicator-learning?limit=18"),
        androsRequest<LearnedPattern[]>("/market-state-patterns?limit=10"),
        androsRequest<LearnedPattern[]>("/pattern-aggregates?limit=24"),
        androsRequest<ObserverAudit>("/audit"),
        androsRequest<LearningSummary>("/learning-summary?sinceMinutes=60&limit=12"),
        androsRequest<AssetHistory[]>("/assets/history?limit=60"),
        androsRequest<ObserverSimilarity>("/similarity?scope=event&limit=8&candidateLimit=800")
      ]);
      setDashboard(dashboardData);
      setObservations(Array.isArray(observationData) ? observationData : []);
      setPatterns(Array.isArray(patternData) ? patternData : []);
      setTimelines(Array.isArray(timelineData) ? timelineData : []);
      setLearningStats(Array.isArray(learningStatData) ? learningStatData : []);
      setIndicatorLearning(Array.isArray(indicatorLearningData) ? indicatorLearningData : []);
      setMarketStatePatterns(Array.isArray(marketStatePatternData) ? marketStatePatternData : []);
      setPatternAggregates(Array.isArray(patternAggregateData) ? patternAggregateData : []);
      setAudit(auditData || null);
      setLearningSummary(learningSummaryData || null);
      setAssetHistories(Array.isArray(assetHistoryData) ? assetHistoryData : []);
      setSimilarity(similarityData || null);
      setLatestReport(dashboardData?.latestReport || dashboardData?.recentReports?.[0] || null);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Não foi possível carregar o Andros IA agora. Tente novamente."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const interval = window.setInterval(() => void load(), 30_000);
    return () => window.clearInterval(interval);
  }, [load]);

  const runAction = async <T,>(action: string, fn: () => Promise<T>, success: string) => {
    setRunningAction(action);
    try {
      const result = await fn();
      toast.success(success);
      await load();
      return result;
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Não foi possível concluir esta ação agora. Tente novamente."));
    } finally {
      setRunningAction(null);
    }
  };

  const ask = async () => {
    if (!question.trim()) return;
    await runAction("chat", async () => {
      const result = await androsRequest<ObserverAnswer>("/chat", {
        method: "POST",
        body: JSON.stringify({ question })
      });
      setAnswer(result);
    }, "Resposta gerada pelo cerebro privado.");
  };

  const status = dashboard?.status;
  const enabled = Boolean(status?.enabled);
  const running = Boolean(status?.running);
  const aggregateRows = patternAggregates.length
    ? patternAggregates
    : Array.isArray(dashboard?.aggregatePatterns?.all)
      ? dashboard.aggregatePatterns.all
      : [];

  return (
    <div className="space-y-6">
      <div className="relative overflow-hidden rounded-3xl border border-white/[0.075] bg-[#020305]/96 p-6 shadow-andros-md">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.055]">
              <Brain className={cn("text-white/72", running && "animate-pulse")} size={28} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.32em] text-white/42">Admin privado</p>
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
            <Button onClick={() => runAction("seed", () => androsRequest("/assets/seed", { method: "POST", body: "{}" }), "Ativos fixos semeados.")} disabled={Boolean(runningAction)} variant="outline" className="rounded-xl border-white/10 bg-white/[0.045] text-white hover:bg-white/[0.075]">
              {runningAction === "seed" ? <Loader2 size={15} className="animate-spin" /> : <Database size={15} />}
              Semear ativos
            </Button>
            <Button onClick={() => runAction("cycle", () => androsRequest("/cycle", { method: "POST", body: JSON.stringify({ maxAssets: 60 }) }), "Ciclo observacional concluido.")} disabled={Boolean(runningAction) || running} className="rounded-xl bg-white text-black hover:bg-white/92">
              {runningAction === "cycle" || running ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
              Rodar ciclo agora
            </Button>
            <Button onClick={() => runAction("backfill", () => androsRequest("/pattern-aggregates/backfill", { method: "POST", body: JSON.stringify({ limit: 500 }) }), "Historico consolidado em agregados.")} disabled={Boolean(runningAction)} variant="outline" className="rounded-xl border-white/10 bg-white/5 text-white hover:bg-white/10">
              {runningAction === "backfill" ? <Loader2 size={15} className="animate-spin" /> : <Layers size={15} />}
              Consolidar historico
            </Button>
            <Button onClick={() => runAction("report", async () => {
              const report = await androsRequest<DailyReport>("/reports/daily", { method: "POST", body: "{}" });
              setLatestReport(report);
              return report;
            }, "Relatorio diario gerado.")} disabled={Boolean(runningAction)} variant="outline" className="rounded-xl border-white/10 bg-white/5 text-white hover:bg-white/10">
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

        {audit?.totals && (
          <div className="mt-4 grid gap-3 md:grid-cols-6">
            <MiniMetric label="Leituras 24h" value={audit.last24h?.snapshots24h ?? audit.totals.snapshots24h ?? 0} />
            <MiniMetric label="Outcomes 24h" value={audit.last24h?.outcomes24h ?? audit.totals.outcomes24h ?? 0} />
            <MiniMetric label="Timelines 24h" value={audit.last24h?.timelines24h ?? audit.totals.timelines24h ?? 0} />
            <MiniMetric label="Agregados" value={audit.aggregateDepth?.aggregatesTotal ?? audit.totals.aggregatesTotal ?? 0} />
            <MiniMetric label="1 ocorr." value={formatRate(audit.learningDepth?.percentSingleOccurrence ?? audit.fragmentation?.percentSingleOccurrence)} />
            <MiniMetric label="Inconcl." value={formatRate(audit.outcomeHealth?.inconclusiveRate ?? audit.detectionHealth?.inconclusiveRate24h)} />
          </div>
        )}

        {!enabled && (
          <div className="mt-5 rounded-2xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm text-amber-100">
            Andros IA desligado por controle admin. Ele voltara a observar continuamente quando voce clicar em Ligar Andros IA.
          </div>
        )}
      </div>

      <DailyReportSection report={latestReport} />

      <Section title="Prova de aprendizado real" icon={<ShieldCheck size={18} />}>
        {!audit ? <LoadingState /> : (
          <div className="space-y-4">
            <div className="grid gap-3 md:grid-cols-4">
              <MiniMetric label="Candles" value={audit.collectionHealth?.candlesTotal ?? 0} />
              <MiniMetric label="Snapshots" value={audit.collectionHealth?.snapshotsTotal ?? 0} />
              <MiniMetric label="Observacoes" value={audit.collectionHealth?.observationsTotal ?? 0} />
              <MiniMetric label="Outcomes" value={audit.collectionHealth?.outcomesTotal ?? 0} />
              <MiniMetric label="Timelines" value={audit.collectionHealth?.timelinesTotal ?? 0} />
              <MiniMetric label="Stats indicador" value={audit.collectionHealth?.learningStatsTotal ?? 0} />
              <MiniMetric label="Padroes simbolo" value={audit.collectionHealth?.symbolPatternsTotal ?? 0} />
              <MiniMetric label="Agregados" value={audit.collectionHealth?.patternAggregatesTotal ?? 0} />
            </div>

            <div className="grid gap-3 lg:grid-cols-3">
              <ProofCard
                title="Funil 24h"
                tone="cyan"
                rows={[
                  ["Snapshots", audit.observationFunnel?.snapshots24h],
                  ["Observacoes", audit.observationFunnel?.observations24h],
                  ["Outcomes", audit.last24h?.outcomes24h],
                  ["Timelines", audit.last24h?.timelines24h],
                  ["Taxa outcome", formatRate(audit.observationFunnel?.outcomeCreationRate)],
                  ["Taxa timeline", formatRate(audit.observationFunnel?.timelineCreationRate)]
                ]}
              />
              <ProofCard
                title="Outcomes"
                tone={audit.qualityFlags?.tooManyInconclusiveOutcomes ? "amber" : "green"}
                rows={[
                  ["Confirmados", audit.outcomeHealth?.confirmedTotal],
                  ["Falhas", audit.outcomeHealth?.failedTotal],
                  ["Inconclusivos", audit.outcomeHealth?.inconclusiveTotal],
                  ["Conf.", formatRate(audit.outcomeHealth?.confirmationRate)],
                  ["Falha", formatRate(audit.outcomeHealth?.failureRate)],
                  ["Inconc.", formatRate(audit.outcomeHealth?.inconclusiveRate)]
                ]}
              />
              <ProofCard
                title="Profundidade"
                tone={audit.qualityFlags?.insufficientSampleForLearning ? "amber" : "green"}
                rows={[
                  ["Padroes 1x", audit.learningDepth?.patternsWithOneOccurrence],
                  ["Padroes 3x", audit.learningDepth?.patternsWithAtLeast3],
                  ["Padroes 10x", audit.learningDepth?.patternsWithAtLeast10],
                  ["Agreg. 10x", audit.aggregateDepth?.aggregatesWithAtLeast10],
                  ["Agreg. 30x", audit.aggregateDepth?.aggregatesWithAtLeast30],
                  ["Agreg. 100x", audit.aggregateDepth?.aggregatesWithAtLeast100]
                ]}
              />
            </div>

            <div className="rounded-2xl border border-amber-400/15 bg-amber-400/[0.055] p-4">
              <p className="text-[10px] font-black uppercase tracking-[0.24em] text-amber-100">Leitura honesta</p>
              <p className="mt-2 text-sm leading-6 text-amber-50/75">
                {audit.qualityFlags?.insufficientSampleForLearning
                  ? "O Andros IA ainda esta em fase de observacao. A memoria existe, mas a amostra ainda nao deve ser usada para decisao operacional."
                  : "O Andros IA ja possui memoria estatistica em agregados. Mesmo assim, continua isolado do motor principal ate validacao com amostras maiores."}
              </p>
            </div>
          </div>
        )}
      </Section>

      <Section title="Similaridade historica" icon={<Layers size={18} />}>
        {!similarity?.available ? (
          <EmptyState text={similarity?.message || "Ainda nao ha snapshot/padrao historico suficiente para comparar o movimento atual com memorias parecidas."} />
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-cyan-400/10 bg-cyan-400/[0.035] p-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.24em] text-cyan-100">Similaridade historica privada</p>
                  <h3 className="mt-1 text-lg font-black text-white">{similarity.current?.symbol || similarity.base?.symbol} / {similarity.current?.timeframe || similarity.base?.timeframe}</h3>
                  <p className="mt-2 text-sm leading-6 text-white/55">{similarity.interpretation}</p>
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-white/60">
                  estatistico / nao operacional
                </span>
              </div>
              <div className="mt-4 grid gap-2 md:grid-cols-6">
                <MiniMetric label="Similaridade" value={formatRate(similarity.similarityScore)} />
                <MiniMetric label="Lidos" value={similarity.candidatesScanned ?? 0} />
                <MiniMetric label="Amostra" value={similarity.historicalSample ?? similarity.outcomeStats?.historicalSample ?? 0} />
                <MiniMetric label="Num." value={formatRate(similarity.numericScore)} />
                <MiniMetric label="Cat." value={formatRate(similarity.categoricalScore)} />
                <MiniMetric label="Seq." value={formatRate(similarity.sequenceScore)} />
                <MiniMetric label="Conf." value={formatRate(similarity.confirmationRate ?? similarity.outcomeStats?.confirmationRate)} />
                <MiniMetric label="Falha" value={formatRate(similarity.failureRate ?? similarity.outcomeStats?.failureRate)} />
                <MiniMetric label="Inconc." value={formatRate(similarity.inconclusiveRate ?? similarity.outcomeStats?.inconclusiveRate)} />
                <MiniMetric label="Status" value={similarity.adaptiveStatus || "-"} />
                <MiniMetric label="Amostra" value={sampleStageShort(similarity.sampleStage)} />
                <MiniMetric label="Alerta" value={similarity.sampleWarning || "-"} />
              </div>
              <div className="mt-4 rounded-2xl border border-amber-400/15 bg-amber-400/[0.055] p-3 text-xs leading-5 text-amber-50/75">
                Memoria estatistica privada do Andros IA. Nao gera entrada, stop, TP, ordem, alavancagem nem altera o motor principal.
              </div>
              <div className="mt-4 grid gap-3 lg:grid-cols-3">
                <IndicatorRoleList title="Anteciparam historicamente" rows={similarity.indicatorsThatUsuallyAnticipate} />
                <IndicatorRoleList title="Confirmaram historicamente" rows={similarity.indicatorsThatUsuallyConfirm} />
                <IndicatorRoleList title="Atrasaram/falharam" rows={[...(similarity.indicatorsThatUsuallyLag || []), ...(similarity.indicatorsThatUsuallyFail || [])]} />
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              {(similarity.topMatches || []).map((match) => (
                <div key={match.id || match.timeline?.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <strong className="text-sm text-white">{match.symbol || match.timeline?.symbol || match.scopeType}</strong>
                      <p className="mt-1 text-[9px] font-black uppercase tracking-widest text-white/35">{match.eventType || match.timeline?.eventType} / {match.timeframe || match.timeline?.timeframe || "global"}</p>
                    </div>
                    <span className="rounded-full bg-cyan-400/10 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-cyan-100">
                      sim {formatRate(match.similarityScore ?? match.score)}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-4 gap-2">
                    <MiniMetric label="Ocorr." value={match.occurrences ?? 0} />
                    <MiniMetric label="Conf." value={formatRate(match.confirmationRate)} />
                    <MiniMetric label="Falha" value={formatRate(match.failureRate)} />
                    <MiniMetric label="Amostra" value={sampleStageShort(match.sampleStage)} />
                    <MiniMetric label="Num." value={formatRate(match.numericScore)} />
                    <MiniMetric label="Cat." value={formatRate(match.categoricalScore)} />
                    <MiniMetric label="Seq." value={formatRate(match.sequenceScore)} />
                    <MiniMetric label="Escopo" value={match.scopeType || "timeline"} />
                  </div>
                  <p className="mt-3 line-clamp-3 text-xs leading-5 text-white/45">
                    {(match.reasons || []).join(" | ") || match.timeline?.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </Section>

      <Section title="Resumo de aprendizado agora" icon={<Brain size={18} />}>
        {!learningSummary?.assets?.length ? (
          <EmptyState text="Ainda nao ha leituras suficientes na ultima hora. Assim que o Andros IA observar os ativos, este bloco mostra quantas vezes cada moeda foi lida e quais estados mais antecederam alta ou queda." />
        ) : (
          <>
            <div className="mb-4 grid gap-3 md:grid-cols-4">
              <MiniMetric label="Janela" value={`${learningSummary.sinceMinutes || 60} min`} />
              <MiniMetric label="Ativos lidos" value={learningSummary.totals?.assetsObserved ?? 0} />
              <MiniMetric label="Leituras" value={learningSummary.totals?.reads ?? 0} />
              <MiniMetric label="Com padrao" value={`${learningSummary.totals?.withLearnedUpState ?? 0}/${learningSummary.totals?.withLearnedDownState ?? 0}`} />
            </div>
            <div className="grid gap-3 xl:grid-cols-2">
              {learningSummary.assets.map((asset) => (
                <div key={`${asset.market}:${asset.symbol}`} className="rounded-2xl border border-cyan-400/10 bg-cyan-400/[0.035] p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <strong className="text-base text-white">{asset.symbol}</strong>
                      <p className="mt-1 text-[10px] font-black uppercase tracking-widest text-cyan-200">{asset.market} / ultima hora</p>
                    </div>
                    <span className="rounded-full bg-cyan-400/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-cyan-100">
                      {asset.readsLastWindow} leituras
                    </span>
                  </div>

                  <p className="mt-3 text-xs leading-5 text-white/55">{asset.summary}</p>

                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    <LearnedStateCard title="Quando antecedeu alta" state={asset.bestUpState} tone="green" />
                    <LearnedStateCard title="Quando antecedeu queda" state={asset.bestDownState} tone="red" />
                  </div>

                  {(asset.recentEvents || []).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {asset.recentEvents.map((event) => (
                        <span key={event.eventType} className="rounded-full bg-white/5 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-white/45">
                          {event.eventType} x{event.count}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </Section>

      <Section title="Aprendizado por indicador" icon={<Activity size={18} />}>
        {indicatorLearning.length === 0 ? (
          <EmptyState text="Ainda nao ha estatistica suficiente por indicador. Quando timelines forem resolvidas, este bloco mostra se RSI, MACD, ADX, volume, candle e estrutura anteciparam, confirmaram, atrasaram ou falharam." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {indicatorLearning.map((row) => (
              <div key={`${row.market}:${row.symbol}:${row.timeframe}:${row.eventType}:${row.indicator}:${row.role}`} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <strong className="text-sm uppercase tracking-widest text-white">{row.indicator}</strong>
                    <p className="mt-1 text-[9px] font-black uppercase tracking-widest text-white/35">{row.symbol} / {row.timeframe} / {row.eventType}</p>
                  </div>
                  <span className={cn("rounded-full px-2 py-1 text-[9px] font-black uppercase tracking-widest", roleTone(row.role))}>
                    {roleLabel(row.role)}
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <MiniMetric label="Ocorr." value={row.occurrences ?? 0} />
                  <MiniMetric label="Conf." value={formatRate(row.confirmationRate)} />
                  <MiniMetric label="Falha" value={formatRate(row.failureRate)} />
                  <MiniMetric label="MFE" value={formatPct(row.avgMFEPct)} />
                  <MiniMetric label="MAE" value={formatPct(row.avgMAEPct)} />
                  <MiniMetric label="Amostra" value={sampleStageShort(row.sampleStage)} />
                </div>
                <p className="mt-3 text-xs leading-5 text-white/45">
                  {row.sampleStageLabel || sampleStageShort(row.sampleStage)}. Ainda e estudo estatistico, nao regra de entrada.
                </p>
              </div>
            ))}
          </div>
        )}
      </Section>

      <Section title="Aprendizado agregado por camadas" icon={<Layers size={18} />}>
        {aggregateRows.length === 0 ? (
          <EmptyState text="Ainda nao ha agregados resolvidos. O proximo ciclo converte timelines antigas e novas em memoria por ativo, classe, mercado e evento global." />
        ) : (
          <div className="grid gap-4 xl:grid-cols-4">
            <AggregatePatternGroup title="Ativo" patterns={aggregateRows.filter((item) => item.scopeType === "symbol").slice(0, 4)} />
            <AggregatePatternGroup title="Classe" patterns={aggregateRows.filter((item) => item.scopeType === "asset_class").slice(0, 4)} />
            <AggregatePatternGroup title="Mercado" patterns={aggregateRows.filter((item) => item.scopeType === "market").slice(0, 4)} />
            <AggregatePatternGroup title="Global" patterns={aggregateRows.filter((item) => item.scopeType === "global_event").slice(0, 4)} />
          </div>
        )}
        {audit?.recommendations?.length > 0 && (
          <div className="mt-4 rounded-2xl border border-amber-400/15 bg-amber-400/[0.055] p-4">
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-amber-100">Auditoria do funil</p>
            <div className="mt-3 space-y-2">
              {audit.recommendations.slice(0, 4).map((item: string) => (
                <p key={item} className="text-xs leading-5 text-amber-50/70">{item}</p>
              ))}
            </div>
          </div>
        )}
      </Section>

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
                      {asset.topEvents.map((event) => (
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
                const anticipated = (timeline.leadLag || []).filter((item) => item.status === "anticipated").map((item) => item.indicator);
                const confirmed = (timeline.leadLag || []).filter((item) => item.status === "confirmed").map((item) => item.indicator);
                const lagged = (timeline.leadLag || []).filter((item) => item.status === "lagged").map((item) => item.indicator);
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
        <Section title="Estados completos aprendidos" icon={<Brain size={18} />}>
          {marketStatePatterns.length === 0 ? <EmptyState text="Ainda nao ha padroes de estado completo. Eles aparecem quando timelines resolvidas repetem estados parecidos antes do movimento." /> : (
            <div className="space-y-3">
              {marketStatePatterns.map((pattern) => (
                <div key={`${pattern.market}:${pattern.assetClass}:${pattern.symbol}:${pattern.timeframe}:${pattern.eventType}:${pattern.expectedDirection}:${pattern.stateSignature}`} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <strong className="text-sm text-white">{pattern.symbol}</strong>
                      <p className="mt-1 text-[10px] font-black uppercase tracking-widest text-white/35">{pattern.eventType} / {pattern.timeframe} / {pattern.expectedDirection}</p>
                    </div>
                    <span className="rounded-full bg-emerald-400/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-200">{pattern.assetClass || "unknown"}</span>
                  </div>
                  <p className="mt-3 text-xs leading-5 text-white/55">{pattern.learnedSummary}</p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <MiniMetric label="Ocorr." value={pattern.occurrences ?? 0} />
                    <MiniMetric label="Conf." value={formatRate(pattern.confirmationRate)} />
                    <MiniMetric label="Falha" value={formatRate(pattern.failureRate)} />
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <MiniMetric label="Antes RSI" value={pattern.state?.before?.rsiZone || "-"} />
                    <MiniMetric label="Antes MACD" value={pattern.state?.before?.macdState || "-"} />
                    <MiniMetric label="Antes EMA" value={pattern.state?.before?.emaState || "-"} />
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <MiniMetric label="Evento" value={pattern.state?.anchor?.candleMove || "-"} />
                    <MiniMetric label="Regime" value={pattern.regime || "-"} />
                    <MiniMetric label="Move med." value={formatPct(pattern.avgMovePct)} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-1">
                    {(pattern.assetTags || []).map((tag: string) => (
                      <span key={tag} className="rounded-full bg-white/5 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-white/45">{tag}</span>
                    ))}
                    <span className="rounded-full bg-emerald-400/10 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-emerald-100">{pattern.sampleStage}</span>
                  </div>
                  {pattern.timeframeContext && Object.keys(pattern.timeframeContext).length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1">
                      {Object.entries(pattern.timeframeContext).map(([timeframe, ctx]) => (
                        <span key={timeframe} className="rounded-full bg-cyan-400/10 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-cyan-100">
                          {timeframe}: {ctx.trend}/{ctx.rsiZone}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Section>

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

function DailyReportSection({ report }: { report: DailyReport | null }) {
  if (!report) {
    return (
      <Section title="Relatorio diario de aprendizado" icon={<RefreshCw size={18} />}>
        <EmptyState text="Nenhum relatorio diario gerado ainda. Clique em Gerar relatorio para consolidar leituras por ativo, classe e sequencias parecidas." />
      </Section>
    );
  }

  const totals = report.sequenceSimilarityStats || {};
  const classes = Array.isArray(report.assetClassReports) ? report.assetClassReports : [];
  const assets = Array.isArray(report.assetReports) ? report.assetReports : [];
  const bestConfigs = Array.isArray(report.bestIndicatorConfigurations)
    ? report.bestIndicatorConfigurations
    : Array.isArray(totals.topIndicatorConfigurations)
      ? totals.topIndicatorConfigurations
      : [];

  return (
    <Section title="Relatorio diario de aprendizado" icon={<RefreshCw size={18} />}>
      <div className="rounded-2xl border border-white/[0.075] bg-[#050609]/92 p-4">
        <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.28em] text-white/42">
              {report.dateKey || "Hoje"} / gerado {formatDateTime(report.generatedAt || report.updatedAt)}
            </p>
            <p className="mt-2 text-sm leading-6 text-white/65">{report.summary}</p>
          </div>
          <span className="w-fit rounded-full bg-white/[0.055] px-3 py-1 text-[10px] font-black uppercase tracking-widest text-white/62">
            {totals.assetsCovered ?? assets.length} ativos
          </span>
        </div>

        <div className="mt-4 grid gap-2 md:grid-cols-4">
          <MiniMetric label="Analises hoje" value={totals.totalAnalysesToday ?? report.observationsCount ?? 0} />
          <MiniMetric label="Mov. resolvidos" value={totals.totalResolvedMovementsToday ?? report.resolvedOutcomesCount ?? 0} />
          <MiniMetric label="Seq. aprendidas" value={totals.totalLearnedSequences ?? 0} />
          <MiniMetric label="Similaridade media" value={formatRate(totals.avgSequenceSimilarityRate)} />
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-white/[0.075] bg-white/[0.032] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-white/48">Configuração que mais acertou movimento</p>
            <p className="mt-2 text-xs leading-5 text-white/50">
              Estas são as combinações de indicadores/candles que mais repetiram resultado confirmado. Use como base de calibração, não como regra definitiva sem amostra.
            </p>
          </div>
          <span className="rounded-full bg-success/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-success">
            Top {Math.min(bestConfigs.length, 3)}
          </span>
        </div>
        {bestConfigs.length === 0 ? (
          <p className="mt-3 text-xs text-white/45">Ainda não há configuração vencedora. Precisa de sequências resolvidas com indicadores parecidos.</p>
        ) : (
          <div className="mt-4 grid gap-3 xl:grid-cols-3">
            {bestConfigs.slice(0, 3).map((config, index: number) => (
              <IndicatorConfigCard key={`${config.symbol}:${config.eventType}:${config.timeframe}:${index}`} config={config} />
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 grid gap-3 xl:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
          <p className="text-[10px] font-black uppercase tracking-[0.24em] text-white/45">Por tipo de ativo</p>
          {classes.length === 0 ? (
            <p className="mt-3 text-xs text-white/45">Sem classes consolidadas ainda.</p>
          ) : (
            <div className="mt-3 space-y-3">
              {classes.map((item) => (
                <div key={item.assetClass} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-sm uppercase tracking-widest text-white">{labelAssetClass(item.assetClass)}</strong>
                    <span className="rounded-full bg-white/5 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-white/50">{item.assets} ativos</span>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-white/50">{item.reportSummary}</p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <MiniMetric label="Analises" value={item.analysesToday ?? 0} />
                    <MiniMetric label="Seq." value={item.learnedSequences ?? 0} />
                    <MiniMetric label="Parecido" value={formatRate(item.sequenceSimilarityRate)} />
                    <MiniMetric label="Indicadores" value={formatRate(item.indicatorSimilarityRate)} />
                    <MiniMetric label="Conf." value={formatRate(item.avgConfirmationRate)} />
                    <MiniMetric label="Diverg." value={formatRate(item.avgMismatchRate)} />
                  </div>
                  {(item.bestIndicatorConfigurations || []).slice(0, 1).map((config, index: number) => (
                    <div key={`${item.assetClass}:config:${index}`} className="mt-3">
                      <IndicatorConfigCard config={config} compact />
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
          <p className="text-[10px] font-black uppercase tracking-[0.24em] text-white/45">Por ativo individual</p>
          {assets.length === 0 ? (
            <p className="mt-3 text-xs text-white/45">Sem ativos consolidados ainda.</p>
          ) : (
            <div className="mt-3 max-h-[520px] space-y-3 overflow-y-auto pr-1">
              {assets
                .slice()
                .sort((a, b) => Number(b.analysesToday || 0) - Number(a.analysesToday || 0) || Number(b.learnedSequences || 0) - Number(a.learnedSequences || 0))
                .map((asset) => (
                  <div key={`${asset.market}:${asset.symbol}`} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <strong className="text-sm text-white">{asset.symbol}</strong>
                        <p className="mt-1 text-[9px] font-black uppercase tracking-widest text-white/35">{labelAssetClass(asset.assetClass)} / {asset.market}</p>
                      </div>
                      <span className={cn("rounded-full px-2 py-1 text-[9px] font-black uppercase tracking-widest", asset.unstableSequences > 0 ? "bg-amber-400/10 text-amber-100" : "bg-emerald-400/10 text-emerald-100")}>
                        {asset.unstableSequences > 0 ? "revisar" : "ok"}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-white/50">{asset.reportSummary}</p>
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <MiniMetric label="Analises" value={asset.analysesToday ?? 0} />
                      <MiniMetric label="Seq." value={asset.learnedSequences ?? 0} />
                      <MiniMetric label="Parecido" value={formatRate(asset.sequenceSimilarityRate)} />
                      <MiniMetric label="Indic." value={formatRate(asset.indicatorSimilarityRate)} />
                      <MiniMetric label="Conf." value={formatRate(asset.avgConfirmationRate)} />
                      <MiniMetric label="Diverg." value={formatRate(asset.avgMismatchRate)} />
                    </div>
                    {(asset.topSimilarSequences || []).slice(0, 2).map((seq, index: number) => (
                      <div key={`${seq.eventType}:${seq.timeframe}:${index}`} className="mt-3 rounded-lg border border-cyan-400/10 bg-cyan-400/5 p-2">
                        <p className="text-[9px] font-black uppercase tracking-widest text-cyan-100">
                          {seq.eventType} / {seq.timeframe} / {seq.adaptiveStatus}
                        </p>
                        <p className="mt-1 text-[11px] leading-4 text-white/45">
                          Ocorr. {seq.occurrences}; parecido {formatRate(seq.sequenceSimilarityRate)}; indicadores {formatRate(seq.indicatorSimilarityRate)}; falha {formatRate(seq.failureRate)}.
                        </p>
                      </div>
                    ))}
                    {(asset.bestIndicatorConfigurations || []).slice(0, 2).map((config, index: number) => (
                      <div key={`${asset.symbol}:best-config:${index}`} className="mt-3">
                        <IndicatorConfigCard config={config} compact />
                      </div>
                    ))}
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
    </Section>
  );
}

function AggregatePatternGroup({ title, patterns }: { title: string; patterns: LearnedPattern[] }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-[10px] font-black uppercase tracking-[0.24em] text-white/45">{title}</p>
        <span className="rounded-full bg-white/5 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-white/35">{patterns.length}</span>
      </div>
      {patterns.length === 0 ? (
        <p className="text-xs leading-5 text-white/42">Sem amostra nesta camada.</p>
      ) : (
        <div className="space-y-3">
          {patterns.map((pattern) => (
            <AggregatePatternCard key={pattern._id || `${pattern.scopeType}:${pattern.market}:${pattern.symbol}:${pattern.assetClass}:${pattern.timeframe}:${pattern.eventType}`} pattern={pattern} />
          ))}
        </div>
      )}
    </div>
  );
}

function AggregatePatternCard({ pattern }: { pattern: LearnedPattern }) {
  const before = pattern.indicatorStats?.before || {};
  const anchor = pattern.indicatorStats?.anchor || {};
  const label = pattern.scopeType === "symbol"
    ? pattern.symbol
    : pattern.scopeType === "asset_class"
      ? labelAssetClass(pattern.assetClass)
      : pattern.scopeType === "market"
        ? pattern.market
        : "global";

  return (
    <div className="rounded-xl border border-white/[0.075] bg-white/[0.025] p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <strong className="text-xs text-white">{label || "-"}</strong>
          <p className="mt-1 text-[9px] font-black uppercase tracking-widest text-white/35">
            {pattern.eventType} / {pattern.timeframe || "todos"} / {pattern.expectedDirection || "-"}
          </p>
        </div>
        <span className={cn("rounded-full px-2 py-1 text-[9px] font-black uppercase tracking-widest", pattern.occurrences >= 30 ? "bg-emerald-400/10 text-emerald-100" : pattern.occurrences >= 10 ? "bg-cyan-400/10 text-cyan-100" : "bg-amber-400/10 text-amber-100")}>
          {pattern.sampleStage || "hipotese"}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <MiniMetric label="Ocorr." value={pattern.occurrences ?? 0} />
        <MiniMetric label="Acerto" value={formatRate(pattern.confirmationRate)} />
        <MiniMetric label="Falha" value={formatRate(pattern.failureRate)} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <MiniMetric label="RSI antes" value={formatStatRange(before.rsi)} />
        <MiniMetric label="MACD antes" value={formatStatRange(before.macdHistogram)} />
        <MiniMetric label="Vol antes" value={formatStatRange(before.volumeRatio, "x")} />
        <MiniMetric label="ADX evento" value={formatStatRange(anchor.adx)} />
      </div>
      <p className="mt-3 text-[11px] leading-4 text-white/45">
        Move medio {formatPct(pattern.avgMovePct)}; MFE {formatPct(pattern.avgMFEPct)}; MAE {formatPct(pattern.avgMAEPct)}.
      </p>
    </div>
  );
}

function ProofCard({ title, rows, tone = "cyan" }: { title: string; rows: Array<[string, React.ReactNode]>; tone?: "cyan" | "green" | "amber" }) {
  const tones = {
    cyan: "border-cyan-400/15 bg-cyan-400/[0.045] text-cyan-100",
    green: "border-emerald-400/15 bg-emerald-400/[0.045] text-emerald-100",
    amber: "border-amber-400/15 bg-amber-400/[0.055] text-amber-100"
  };
  return (
    <div className={cn("rounded-2xl border p-4", tones[tone])}>
      <p className="text-[10px] font-black uppercase tracking-[0.24em] opacity-80">{title}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {rows.map(([label, value]) => (
          <MiniMetric key={label} label={label} value={value ?? 0} />
        ))}
      </div>
    </div>
  );
}

function MetricCard({ label, value, tone = "cyan" }: { label: string; value: React.ReactNode; tone?: "cyan" | "green" | "amber" }) {
  const tones = {
    cyan: "text-cyan-200 border-cyan-400/15 bg-cyan-400/5",
    green: "text-emerald-200 border-emerald-400/15 bg-emerald-400/5",
    amber: "text-amber-200 border-amber-400/15 bg-amber-400/5"
  };
  return <div className={cn("rounded-2xl border p-4", tones[tone])}><p className="text-[10px] font-black uppercase tracking-[0.24em] opacity-70">{label}</p><p className="mt-2 text-xl font-black text-white">{value}</p></div>;
}

function IndicatorConfigCard({ config, compact = false }: { config: IndicatorConfiguration; compact?: boolean }) {
  const before = config.configuration?.beforeMove || {};
  const trigger = config.configuration?.triggerCandle || {};
  const roles = Array.isArray(config.indicatorRoles) ? config.indicatorRoles : [];
  return (
    <div className={cn("rounded-xl border border-white/[0.075] bg-black/22 p-3", !compact && "min-h-full")}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[9px] font-black uppercase tracking-widest text-white/45">
            {config.symbol || "-"} / {config.timeframe || "-"} / {config.expectedDirection || "-"}
          </p>
          <p className="mt-1 text-xs font-black uppercase tracking-widest text-white/75">{config.eventType || "setup observado"}</p>
        </div>
        <span className="rounded-full bg-success/10 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-success">
          score {formatRate(config.score)}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        <MiniMetric label="Acerto" value={formatRate(config.confirmationRate)} />
        <MiniMetric label="Ocorr." value={config.occurrences ?? 0} />
        <MiniMetric label="Diverg." value={formatRate(config.mismatchRate)} />
      </div>

      <div className="mt-3 rounded-lg border border-white/10 bg-black/20 p-2">
        <p className="text-[9px] font-black uppercase tracking-widest text-white/40">Antes do movimento</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <MiniMetric label="RSI" value={formatConfigRange(before.rsi)} />
          <MiniMetric label="MACD hist." value={formatConfigRange(before.macdHistogram)} />
          <MiniMetric label="Volume" value={formatConfigRange(before.volumeRatio, "x")} />
          <MiniMetric label="ADX" value={formatConfigRange(before.adx)} />
          <MiniMetric label="EMA" value={before.emaState || "-"} />
          <MiniMetric label="Estrutura" value={before.structureBias || "-"} />
        </div>
      </div>

      <div className="mt-3 rounded-lg border border-white/10 bg-black/20 p-2">
        <p className="text-[9px] font-black uppercase tracking-widest text-white/40">Candle / trigger</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <MiniMetric label="Candle" value={trigger.candleMove || "-"} />
          <MiniMetric label="Padrão" value={trigger.candlePattern || "-"} />
          <MiniMetric label="RSI" value={formatConfigRange(trigger.rsi)} />
          <MiniMetric label="Volume" value={formatConfigRange(trigger.volumeRatio, "x")} />
          <MiniMetric label="ADX" value={formatConfigRange(trigger.adx)} />
          <MiniMetric label="Corpo" value={formatConfigRange(trigger.bodyPct, "%")} />
        </div>
      </div>

      {roles.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {roles.slice(0, 4).map((role) => (
            <span key={role.indicator} className="rounded-full bg-white/5 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-white/45">
              {role.indicator}: ant. {formatRate(role.anticipatedRate)} conf. {formatRate(role.confirmedRate)}
            </span>
          ))}
        </div>
      )}

      {!compact && config.readableRule && (
        <p className="mt-3 text-xs leading-5 text-white/55">{config.readableRule}</p>
      )}
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-xl border border-white/10 bg-black/20 p-2"><p className="text-[9px] font-black uppercase tracking-widest text-white/35">{label}</p><p className="text-sm font-black text-white">{value}</p></div>;
}

function IndicatorRoleList({ title, rows }: { title: string; rows: IndicatorRole[] }) {
  const safeRows = Array.isArray(rows) ? rows : [];
  return (
    <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
      <p className="text-[9px] font-black uppercase tracking-widest text-white/40">{title}</p>
      {safeRows.length === 0 ? (
        <p className="mt-2 text-xs leading-5 text-white/35">Sem amostra relevante ainda.</p>
      ) : (
        <div className="mt-3 space-y-2">
          {safeRows.slice(0, 5).map((row) => (
            <div key={`${title}:${row.indicator}`} className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3 py-2">
              <span className="text-xs font-black uppercase tracking-widest text-white/70">{row.indicator}</span>
              <span className="text-[10px] font-black text-cyan-100">{Number(row.weight || 0).toFixed(2)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function LearnedStateCard({ title, state, tone }: { title: string; state: LearnedPattern; tone: "green" | "red" }) {
  const toneClass = tone === "green"
    ? "border-emerald-400/15 bg-emerald-400/5 text-emerald-100"
    : "border-red-400/15 bg-red-400/5 text-red-100";
  if (!state) {
    return (
      <div className={cn("rounded-xl border p-3", toneClass)}>
        <p className="text-[9px] font-black uppercase tracking-widest opacity-80">{title}</p>
        <p className="mt-2 text-xs leading-5 text-white/45">Sem amostra resolvida ainda.</p>
      </div>
    );
  }
  const before = state.state?.before || {};
  const anchor = state.state?.anchor || {};
  const beforeStats = state.indicatorStats?.before || {};
  const anchorStats = state.indicatorStats?.anchor || {};
  const deltaStats = state.indicatorStats?.delta || {};
  return (
    <div className={cn("rounded-xl border p-3", toneClass)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[9px] font-black uppercase tracking-widest opacity-80">{title}</p>
        <span className="rounded-full bg-black/25 px-2 py-1 text-[9px] font-black uppercase tracking-widest text-white/70">
          {formatRate(state.confirmationRate)}
        </span>
      </div>
      <p className="mt-2 text-xs font-black uppercase tracking-widest text-white/70">{state.eventType}</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <MiniMetric label="Ocorr." value={state.occurrences ?? 0} />
        <MiniMetric label="Falha" value={formatRate(state.failureRate)} />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <MiniMetric label="RSI antes" value={formatStatRange(beforeStats.rsi)} />
        <MiniMetric label="MACD antes" value={formatStatRange(beforeStats.macdHistogram)} />
        <MiniMetric label="Vol antes" value={formatStatRange(beforeStats.volumeRatio, "x")} />
        <MiniMetric label="ADX evento" value={formatStatRange(anchorStats.adx)} />
        <MiniMetric label="ATR evento" value={formatStatRange(anchorStats.atrPct, "%")} />
        <MiniMetric label="Delta RSI" value={formatStatRange(deltaStats.rsi)} />
      </div>
      <p className="mt-3 text-xs leading-5 text-white/55">
        Zonas: RSI {before.rsiZone || "-"}, MACD {before.macdState || "-"}, EMA {before.emaState || "-"}, volume {before.volumeState || "-"}.
      </p>
      <p className="mt-2 text-xs leading-5 text-white/45">
        Evento: {anchor.candleMove || "-"} / regime {state.regime || "-"} / amostra {state.sampleStage || "-"}.
      </p>
    </div>
  );
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return <div className="rounded-3xl border border-white/[0.075] bg-[#0D1117]/82 p-5 shadow-andros-sm"><div className="mb-4 flex items-center gap-2 text-white"><span className="text-white/52">{icon}</span><h3 className="text-sm font-black uppercase tracking-[0.22em]">{title}</h3></div>{children}</div>;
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

function formatPct(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? `${n.toFixed(2)}%` : "-";
}

function formatRate(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? `${Math.round(n * 100)}%` : "-";
}

function formatDateTime(value: string | number | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function labelAssetClass(value: unknown) {
  const labels: Record<string, string> = {
    crypto_btc: "BTC",
    crypto_eth: "ETH",
    crypto_memecoin: "Memecoins",
    crypto_large_cap: "Cripto large cap",
    crypto_altcoin: "Altcoins",
    crypto_ai: "Cripto IA",
    forex: "Forex",
    stock: "Acoes",
    commodity: "Commodities"
  };
  const key = String(value || "unknown");
  return labels[key] || key.replace(/_/g, " ");
}

function formatConfigRange(range: StatRange, suffix = "") {
  if (!range) return "-";
  const p25 = Number(range.p25);
  const p75 = Number(range.p75);
  const median = Number(range.median ?? range.avg);
  if (Number.isFinite(p25) && Number.isFinite(p75)) {
    return `${p25.toFixed(2)}-${p75.toFixed(2)}${suffix}`;
  }
  if (Number.isFinite(median)) return `${median.toFixed(2)}${suffix}`;
  return "-";
}

function formatRatio(value: unknown) {
  const n = Number(value);
  return Number.isFinite(n) ? `${n.toFixed(2)}x` : "-";
}

function formatStatRange(stat: StatRange, suffix = "") {
  if (!stat || !Number.isFinite(Number(stat.p25)) || !Number.isFinite(Number(stat.p75))) return "-";
  const avg = Number.isFinite(Number(stat.avg)) ? `m${Number(stat.avg).toFixed(2)}` : "";
  return `${Number(stat.p25).toFixed(2)}-${Number(stat.p75).toFixed(2)}${suffix}${avg ? ` ${avg}${suffix}` : ""}`;
}

function roleLabel(role: unknown) {
  const value = String(role || "");
  if (value === "anticipated") return "antecipou";
  if (value === "confirmed") return "confirmou";
  if (value === "lagged") return "atrasou";
  if (value === "failed") return "falhou";
  return "neutro";
}

function roleTone(role: unknown) {
  const value = String(role || "");
  if (value === "anticipated") return "bg-emerald-400/10 text-emerald-200";
  if (value === "confirmed") return "bg-cyan-400/10 text-cyan-200";
  if (value === "lagged") return "bg-amber-400/10 text-amber-200";
  if (value === "failed") return "bg-red-400/10 text-red-200";
  return "bg-white/5 text-white/45";
}

function sampleStageShort(stage: unknown) {
  const value = String(stage || "");
  if (value === "forming_hypothesis") return "10-29";
  if (value === "probable_pattern") return "30-99";
  if (value === "strong_pattern") return "100-299";
  if (value === "consolidated_pattern") return "300+";
  return "<10";
}
