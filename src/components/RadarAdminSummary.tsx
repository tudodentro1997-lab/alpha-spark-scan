import { useEffect, useId, useState } from 'react';
import { Activity, ShieldCheck, TrendingUp } from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis } from 'recharts';
import { authFetch, getApiBaseUrl } from '@/lib/exchange-hub-api';
import { AndrosCard } from '@/design-system/components/AndrosCard';

type Log = { timestamp?: string; message?: string; type?: string };
type Point = { date: string; balance: number };
type Snapshot = { mode: 'TEST' | 'REAL' | null; logs: Log[] | null; points: Point[] | null; paused: boolean | null; equityIncomplete: boolean | null };
const empty: Snapshot = { mode: null, logs: null, points: null, paused: null, equityIncomplete: null };

async function read(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await authFetch(`${getApiBaseUrl()}${path}`, { signal });
  if (!response.ok) throw new Error('unavailable');
  return response.json();
}

export function RadarAdminSummary({ active }: { active: boolean }) {
  const [data, setData] = useState<Snapshot>(empty);
  const gradientId = useId().replace(/:/g, '');
  useEffect(() => {
    if (!active) { setData(empty); return; }
    let controller: AbortController | null = null;
    const refresh = async () => {
      if (document.hidden) return;
      controller?.abort();
      const request = new AbortController();
      controller = request;
      const [logsResult, riskResult] = await Promise.allSettled([read('/bot/logs', request.signal), read('/bot/risk', request.signal)]);
      if (request.signal.aborted) return;
      const logsPayload = logsResult.status === 'fulfilled' && logsResult.value && typeof logsResult.value === 'object' ? logsResult.value as Record<string, unknown> : null;
      const riskPayload = riskResult.status === 'fulfilled' && riskResult.value && typeof riskResult.value === 'object' ? riskResult.value as Record<string, unknown> : null;
      const mode = logsPayload?.mode === 'REAL' || logsPayload?.mode === 'TEST' ? logsPayload.mode : null;
      const logs = Array.isArray(logsPayload?.logs) ? logsPayload.logs.filter((v): v is Log => Boolean(v && typeof v === 'object' && typeof v.message === 'string')).slice(0, 3) : null;
      let points: Point[] | null = null;
      let equityIncomplete: boolean | null = null;
      if (mode) {
        try {
          const payload = await read(`/bot/equity?mode=${mode}`, request.signal) as { success?: boolean; data?: unknown; unreconciledCount?: unknown; missingClosedAtCount?: unknown };
          if (payload.success && Array.isArray(payload.data)) {
            points = payload.data.filter((p): p is Point => Boolean(p && typeof p.date === 'string' && typeof p.balance === 'number' && Number.isFinite(p.balance)));
            if (typeof payload.unreconciledCount === 'number' && typeof payload.missingClosedAtCount === 'number') equityIncomplete = payload.unreconciledCount > 0 || payload.missingClosedAtCount > 0;
          }
        } catch { /* Degrade without replacing unavailable data with zero. */ }
      }
      if (!request.signal.aborted) setData({ mode, logs, points, equityIncomplete, paused: riskPayload?.success === true && typeof riskPayload.isPaused === 'boolean' ? riskPayload.isPaused : null });
    };
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    const onVisibility = () => { if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { controller?.abort(); window.clearInterval(timer); document.removeEventListener('visibilitychange', onVisibility); };
  }, [active]);

  return <section aria-label="Monitoramento administrativo" className="contents">
    <AndrosCard className="radar-risk radar-premium-card rounded-lg p-4 min-[621px]:col-start-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><ShieldCheck size={18} className="text-[#e8bc58]" /> Risk Guard Alpha</h3>
      <p className="radar-risk-caption mt-1 text-xs uppercase text-[#96a5b7]">Proteção institucional</p>
      <p className="mt-2 text-sm text-[#aeb8c6]">{data.paused === true ? 'Pausa de risco ativa' : data.paused === false ? 'Sem pausa informada' : 'Estado de risco indisponível'}</p>
    </AndrosCard>
    <AndrosCard className="radar-equity radar-premium-card min-w-0 rounded-lg p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><TrendingUp size={18} className="text-[#e8bc58]" /> Resultados acumulados</h3>
      <p className="mt-2 text-xs text-[#96a5b7]">{data.mode === 'REAL' ? 'Resultado acumulado de operações encerradas, sem operações manuais; não é saldo.' : data.mode === 'TEST' ? 'Histórico simulado (TEST).' : 'Modo indisponível.'}</p>
      {data.mode && <p className="mt-1 text-xs text-[#96a5b7]">Taxas e funding não verificados.{data.equityIncomplete === true ? ' Histórico parcial: há resultados não verificados ou sem data.' : data.equityIncomplete === null ? ' Completude indisponível.' : ''}</p>}
      {data.points && data.points.length > 1 ? <div className="mt-3 h-36 w-full"><ResponsiveContainer width="100%" height="100%"><AreaChart data={data.points}><defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#00d991" stopOpacity={0.38} /><stop offset="100%" stopColor="#00d991" stopOpacity={0.02} /></linearGradient></defs><XAxis dataKey="date" tick={{ fill: '#96a5b7', fontSize: 10 }} /><Tooltip contentStyle={{ background: '#0c1118', border: '1px solid #303138' }} /><Area dataKey="balance" type="monotone" stroke="#20d5a1" strokeWidth={2} fill={`url(#${gradientId})`} isAnimationActive={false} /></AreaChart></ResponsiveContainer></div> : <p className="mt-5 text-sm text-[#96a5b7]">Histórico insuficiente ou indisponível.</p>}
    </AndrosCard>
    <AndrosCard className="radar-activity radar-premium-card min-w-0 rounded-lg p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Activity size={18} className="text-[#e8bc58]" /> Atividade recente</h3>
      {data.logs?.length ? <ul className="mt-3 divide-y divide-white/10">{data.logs.map((log, index) => <li key={index} className="flex gap-3 py-2 text-xs text-[#c5cbd3]"><span className="shrink-0 text-[#96a5b7]">{log.timestamp || '—'}</span><span className="break-words">{log.message}</span></li>)}</ul> : <p className="mt-5 text-sm text-[#96a5b7]">{data.logs ? 'Nenhuma atividade disponível.' : 'Atividade indisponível.'}</p>}
    </AndrosCard>
  </section>;
}
