import { Bot, Cpu, Zap } from "lucide-react";
import { ReactNode } from "react";

interface NexusHeroProps {
  active?: boolean;
  rightSlot?: ReactNode;
}

/**
 * NexusHero — cabeçalho futurista animado do bot Nexus.
 * Inclui órbitas, scan line, núcleo pulsante e gradientes neon.
 */
export function NexusHero({ active = true, rightSlot }: NexusHeroProps) {
  return (
    <div className="relative w-full max-w-none overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-[#0a1814] via-[#0D1117] to-[#0a0f1a] p-6 md:p-8 shadow-[0_0_60px_rgba(0,255,156,0.08)]">
      {/* Background grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(hsl(var(--primary)) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--primary)) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />

      {/* Aurora glow */}
      <div className="pointer-events-none absolute -top-24 -left-24 h-64 w-64 rounded-full bg-primary/20 blur-[80px] animate-pulse-glow" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-64 w-64 rounded-full bg-accent/20 blur-[80px] animate-pulse-glow" />

      {/* Scan line */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-primary to-transparent animate-nexus-scan" />

      <div className="relative z-10 flex items-center justify-between gap-6">
        <div className="flex items-center gap-5 md:gap-6">
          {/* Animated core */}
          <div className="relative h-20 w-20 md:h-24 md:w-24 shrink-0">
            {/* Outer rotating ring */}
            <div className="absolute inset-0 rounded-full border border-primary/30 animate-nexus-spin-slow">
              <div className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-primary shadow-[0_0_10px_hsl(var(--primary))]" />
              <div className="absolute -bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-accent shadow-[0_0_10px_hsl(var(--accent))]" />
            </div>

            {/* Middle counter-rotating ring */}
            <div className="absolute inset-2 rounded-full border border-accent/40 animate-nexus-spin-reverse">
              <div className="absolute top-1/2 -right-1 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_8px_hsl(var(--accent))]" />
            </div>

            {/* Inner core */}
            <div className="absolute inset-5 rounded-full bg-gradient-to-br from-primary via-accent to-primary shadow-[0_0_25px_hsl(var(--primary)/0.6)] animate-pulse-glow flex items-center justify-center">
              <Bot size={22} className="text-black drop-shadow-md" />
            </div>

            {/* Orbiting particle */}
            <div className="absolute inset-0 animate-nexus-spin-slow">
              <div className="absolute top-1/2 -right-2 h-3 w-3 -translate-y-1/2 rounded-full bg-primary shadow-[0_0_15px_hsl(var(--primary))] animate-pulse" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[9px] font-black uppercase tracking-widest ${
                  active
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-white/10 bg-white/5 text-white/40"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    active
                      ? "bg-primary shadow-[0_0_8px_hsl(var(--primary))] animate-pulse"
                      : "bg-white/30"
                  }`}
                />
                {active ? "ONLINE" : "STANDBY"}
              </span>
              <span className="hidden md:inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[9px] font-black uppercase tracking-widest text-white/60">
                <Cpu size={10} /> Quant Engine
              </span>
            </div>

            <h3 className="text-xl md:text-3xl font-black uppercase italic tracking-tighter leading-none">
              <span className="bg-gradient-to-r from-primary via-accent to-primary bg-[length:200%_auto] bg-clip-text text-transparent animate-nexus-shimmer pr-2">
                NEXUS
              </span>
              <span className="text-white/90"> AI TRADER</span>
            </h3>
            <p className="text-white/40 text-[10px] font-bold uppercase tracking-[0.2em] flex items-center gap-1.5">
              <Zap size={10} className="text-primary" />
              Smart Money · Risco Adaptativo · Execução em tempo real
            </p>
          </div>
        </div>

        {rightSlot && <div className="shrink-0">{rightSlot}</div>}
      </div>
    </div>
  );
}
