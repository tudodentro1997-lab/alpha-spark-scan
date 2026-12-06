import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { authFetch, getApiBaseUrl } from '@/lib/exchange-hub-api';

type Schedule = { deadline: number | null; scanning: boolean; interval: number | null };

export function RadarSchedule({ active }: { active: boolean }) {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) { setSchedule(null); return; }
    const controller = new AbortController();
    let requestId = 0;
    const refresh = async () => {
      if (document.hidden) return;
      const currentRequest = ++requestId;
      try {
        const response = await authFetch(`${getApiBaseUrl()}/bot/scheduler`, { signal: controller.signal });
        if (!response.ok) throw new Error('unavailable');
        const data = await response.json();
        if (controller.signal.aborted || document.hidden || currentRequest !== requestId) return;
        const valid = data?.success === true && data.initialized === true && data.timers?.scan === true;
        setSchedule(valid ? { deadline: typeof data.nextRunTime === 'number' && Number.isFinite(data.nextRunTime) ? data.nextRunTime : null, scanning: data.status === 'SCANNING', interval: typeof data.interval === 'number' && Number.isFinite(data.interval) ? data.interval : null } : null);
      } catch { if (!controller.signal.aborted && currentRequest === requestId) setSchedule(null); }
    };
    void refresh();
    const tick = window.setInterval(() => { if (!document.hidden) setNow(Date.now()); }, 1000);
    const poll = window.setInterval(refresh, 60000);
    const visibility = () => { if (document.hidden) { requestId += 1; setSchedule(null); } else { setNow(Date.now()); void refresh(); } };
    document.addEventListener('visibilitychange', visibility);
    return () => { controller.abort(); window.clearInterval(tick); window.clearInterval(poll); document.removeEventListener('visibilitychange', visibility); };
  }, [active]);
  const remaining = schedule?.deadline != null ? Math.ceil((schedule.deadline - now) / 1000) : null;
  const time = remaining != null && remaining > 0 ? `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}` : null;
  return <div className="radar-schedule flex items-center gap-2 text-[#e8bc58]"><Clock size={16} /><div><p className="text-[10px] uppercase text-[#a2a6a8]">Próxima varredura</p><p className="text-sm font-semibold">{schedule?.scanning ? 'Em andamento' : time || 'Não confirmada'}</p>{schedule?.interval != null && <p className="text-[10px] text-[#a2a6a8]">Intervalo: {schedule.interval} min</p>}</div></div>;
}
