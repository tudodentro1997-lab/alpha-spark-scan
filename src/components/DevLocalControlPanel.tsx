import { useCallback, useEffect, useState } from "react";
import { Hammer, Loader2, Play, RefreshCw, Terminal, Wifi } from "lucide-react";
import { authFetch } from "@/lib/exchange-hub-api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { getUserFacingErrorMessage } from "@/lib/public-messages";

type DevControlStatus = {
  enabled: boolean;
  repoRoot: string;
  ports: {
    backend3001: boolean;
    frontend8080: boolean;
    ngrok4040: boolean;
  };
  ngrok: null | {
    publicUrl: string;
    proto?: string;
    addr?: string | null;
  };
  lastActions: Array<{
    action: string;
    status: string;
    detail: string;
    timestamp: string;
  }>;
};

function StatusDot({ active }: { active: boolean }) {
  return (
    <span
      className={cn(
        "h-2 w-2 rounded-full",
        active ? "bg-primary shadow-[0_0_10px_hsl(var(--primary))]" : "bg-white/25"
      )}
    />
  );
}

function PortPill({ label, active }: { label: string; active: boolean }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
      <StatusDot active={active} />
      <span className="text-[10px] font-black uppercase tracking-widest text-white/65">{label}</span>
    </div>
  );
}

export function DevLocalControlPanel() {
  const [status, setStatus] = useState<DevControlStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [runningAction, setRunningAction] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const response = await authFetch("/api/system/dev-control/status");
      const json = await response.json();
      if (!response.ok || !json.success) throw new Error(json.message || json.error || "Falha ao consultar status local.");
      setStatus(json.data);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Não foi possível consultar o controle local."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const runAction = useCallback(async (action: "build" | "dev-all" | "ngrok") => {
    setRunningAction(action);
    try {
      const response = await authFetch("/api/system/dev-control/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action })
      });
      const json = await response.json();
      if (!response.ok || !json.success) throw new Error(json.message || json.error || "Falha ao executar acao local.");
      toast.success(json.event?.detail || "Acao iniciada.");
      window.setTimeout(() => void loadStatus(), 1200);
    } catch (error) {
      toast.error(getUserFacingErrorMessage(error, "Não foi possível executar a ação local."));
    } finally {
      setRunningAction(null);
    }
  }, [loadStatus]);

  return (
    <div className="rounded-3xl border border-cyan-400/15 bg-gradient-to-br from-[#07131d] via-[#0D1117] to-[#080b16] p-4 md:p-5 shadow-[0_0_30px_rgba(0,209,255,0.06)]">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-400/10">
              <Terminal size={17} className="text-cyan-300" />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.22em] text-cyan-200/75">Dev Local</p>
              <h3 className="text-sm font-black uppercase tracking-widest text-white">Servidor, build e ngrok</h3>
            </div>
          </div>
          <p className="mt-2 max-w-2xl text-xs leading-5 text-white/45">
            Controle administrativo para ambiente local. O ngrok deve apontar para o frontend na porta 8080.
          </p>
        </div>

        <Button
          variant="outline"
          onClick={() => void loadStatus()}
          disabled={loading}
          className="h-10 rounded-xl border-white/10 bg-white/[0.03] text-[10px] font-black uppercase tracking-widest text-white/70 hover:bg-white/10"
        >
          {loading ? <Loader2 size={14} className="mr-2 animate-spin" /> : <RefreshCw size={14} className="mr-2" />}
          Atualizar
        </Button>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <PortPill label="Backend 3001" active={Boolean(status?.ports.backend3001)} />
        <PortPill label="Frontend 8080" active={Boolean(status?.ports.frontend8080)} />
        <PortPill label="Ngrok 4040" active={Boolean(status?.ports.ngrok4040)} />
      </div>

      {status?.ngrok?.publicUrl && (
        <div className="mt-3 rounded-2xl border border-primary/20 bg-primary/5 p-3">
          <p className="text-[9px] font-black uppercase tracking-widest text-primary/80">Link publico ativo</p>
          <a className="mt-1 block break-all text-sm font-bold text-white underline decoration-primary/40 underline-offset-4" href={status.ngrok.publicUrl} target="_blank" rel="noreferrer">
            {status.ngrok.publicUrl}
          </a>
        </div>
      )}

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Button
          onClick={() => void runAction("dev-all")}
          disabled={Boolean(runningAction)}
          className="h-12 rounded-2xl bg-gradient-to-r from-primary to-cyan-400 text-[10px] font-black uppercase tracking-widest text-black"
        >
          {runningAction === "dev-all" ? <Loader2 size={15} className="mr-2 animate-spin" /> : <Play size={15} className="mr-2" />}
          npm run dev:all
        </Button>
        <Button
          onClick={() => void runAction("ngrok")}
          disabled={Boolean(runningAction)}
          className="h-12 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-500 text-[10px] font-black uppercase tracking-widest text-white"
        >
          {runningAction === "ngrok" ? <Loader2 size={15} className="mr-2 animate-spin" /> : <Wifi size={15} className="mr-2" />}
          ngrok 8080
        </Button>
        <Button
          onClick={() => void runAction("build")}
          disabled={Boolean(runningAction)}
          variant="outline"
          className="h-12 rounded-2xl border-amber-400/25 bg-amber-400/10 text-[10px] font-black uppercase tracking-widest text-amber-200 hover:bg-amber-400/15"
        >
          {runningAction === "build" ? <Loader2 size={15} className="mr-2 animate-spin" /> : <Hammer size={15} className="mr-2" />}
          build + dev:all
        </Button>
      </div>

      {status?.lastActions?.length ? (
        <div className="mt-4 space-y-2">
          {status.lastActions.slice(0, 3).map((event) => (
            <div key={`${event.timestamp}:${event.action}`} className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-[11px] text-white/55">
              <span className="font-black uppercase text-white/80">{event.action}</span>
              <span className="mx-2 text-white/25">•</span>
              {event.detail}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
