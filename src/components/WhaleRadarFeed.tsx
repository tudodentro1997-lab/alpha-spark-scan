import { useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Waves } from 'lucide-react';
import { authFetch, getApiBaseUrl } from '@/lib/exchange-hub-api';

type WhaleEvent = {
  eventId: string;
  symbol: string;
  eventType: string;
  side: 'LONG' | 'SHORT';
  positionValueUsd: number;
  leverage?: number | null;
  liquidationDistancePct?: number | null;
  pressureScore: number;
  pressureLevel: string;
  detectedAt: string;
  source: string;
  isReal: boolean;
  stale?: boolean;
};

function money(value: number) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 }).format(value || 0);
}

export function WhaleRadarFeed({ limit = 3, compact = false }: { limit?: number; compact?: boolean }) {
  const [events, setEvents] = useState<WhaleEvent[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await authFetch(`${getApiBaseUrl()}/whales/events?limit=${limit}`, { headers: { 'Bypass-Tunnel-Reminder': 'true' } });
        const payload = await response.json();
        if (active && response.ok) setEvents(Array.isArray(payload?.data) ? payload.data : []);
      } catch { /* Whale Radar is contextual; it must not break the Radar page. */ }
      finally { if (active) setLoading(false); }
    };
    load(); const timer = setInterval(load, 30_000);
    return () => { active = false; clearInterval(timer); };
  }, [limit]);
  if (loading) return <div className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-[10px] text-white/40"><Loader2 size={12} className="mr-2 inline animate-spin" />Carregando Whale Radar...</div>;
  if (!events.length) return null;
  return (
    <section className="space-y-2" aria-label="Andros Whale Radar">
      {!compact ? (
        <div className="flex items-center gap-2 px-1">
          <Waves size={15} className="text-cyan-300" />
          <h3 className="text-xs font-black uppercase tracking-widest text-white/75">Baleias</h3>
          <span className="text-[10px] text-white/40">Contexto de fluxo, não é sinal de trade.</span>
        </div>
      ) : null}
      {events.map((event) => (
        <article key={event.eventId} className="rounded-lg border border-cyan-400/15 bg-cyan-400/[0.035] p-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-black tracking-wide text-cyan-200">🐋 {event.eventType.split('_').join(' ')}</p>
              <p className="mt-1 text-sm font-black text-white">{event.symbol} <span className={event.side === 'LONG' ? 'text-emerald-300' : 'text-rose-300'}>{event.side}</span> · {money(event.positionValueUsd)}</p>
            </div>
            <span className="rounded border border-cyan-200/15 px-2 py-1 text-[10px] font-black text-cyan-200">PRESSÃO {event.pressureScore} de 100</span>
          </div>
          <p className="mt-2 text-[11px] text-white/55">{event.leverage ? `${event.leverage}x · ` : ''}{event.liquidationDistancePct != null ? `Liquidação a ${event.liquidationDistancePct.toFixed(2)}% · ` : ''}Fonte: {event.source}.</p>
          {!compact ? <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-amber-200/75"><AlertTriangle size={12} className="mt-0.5 shrink-0" />Uma posição de baleia pode ser hedge ou arbitragem; não é recomendação de LONG ou SHORT.</p> : null}
        </article>
      ))}
    </section>
  );
}
