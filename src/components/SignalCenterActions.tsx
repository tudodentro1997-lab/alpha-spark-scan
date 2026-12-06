import { useState, type ReactNode } from "react";
import { ChevronDown, Image as ImageIcon, Play, Radar, Search } from "lucide-react";
import { cn } from "@/lib/utils";

type SignalAction = "manual" | "print";

interface SignalCenterActionsProps {
  isScanning: boolean;
  onScan: () => void;
  scanCost?: ReactNode;
  manualCost?: ReactNode;
  printCost?: ReactNode;
  manualPanel: ReactNode;
  printPanel: ReactNode;
}

const actionStyles = {
  scan: { icon: Radar, title: "Varredura de Mercado", description: "Encontre setups validados." },
  manual: { icon: Search, title: "Análise Manual", description: "Avalie um ativo com critérios técnicos." },
  print: { icon: ImageIcon, title: "Análise por Print", description: "Envie um gráfico para análise contextual." },
};

export function SignalCenterActions({ isScanning, onScan, scanCost, manualCost, printCost, manualPanel, printPanel }: SignalCenterActionsProps) {
  const [expandedAction, setExpandedAction] = useState<SignalAction | null>(null);
  const cards = [
    { id: "scan" as const, ...actionStyles.scan, cost: scanCost, onClick: onScan },
    { id: "manual" as const, ...actionStyles.manual, cost: manualCost, onClick: () => setExpandedAction(current => current === "manual" ? null : "manual") },
    { id: "print" as const, ...actionStyles.print, cost: printCost, onClick: () => setExpandedAction(current => current === "print" ? null : "print") },
  ];

  return (
    <section className="andros-signal-actions" aria-label="Ações de análise">
      <div className="andros-signal-action-grid">
        {cards.map(({ id, icon: Icon, title, description, cost, onClick }) => {
          const isPanelAction = id !== "scan";
          const isExpanded = isPanelAction && expandedAction === id;
          return (
            <button
              key={id}
              type="button"
              onClick={onClick}
              disabled={id === "scan" && isScanning}
              aria-expanded={isPanelAction ? isExpanded : undefined}
              className={cn("andros-signal-action", isExpanded && "is-selected", id === "scan" && expandedAction === null && !isScanning && "is-featured", id === "scan" && isScanning && "is-running")}
            >
              <span className="andros-signal-action-icon"><Icon size={23} strokeWidth={1.8} /></span>
              <strong>{id === "scan" && isScanning ? "Varredura em andamento" : title}</strong>
              <span className="andros-signal-action-description">{description}</span>
              {cost && <span className="andros-signal-action-cost">{cost}</span>}
              <span className="andros-signal-action-cta" aria-hidden="true">
                {id === "scan" ? <Play size={16} fill="currentColor" /> : <ChevronDown size={18} className={isExpanded ? "rotate-180" : ""} />}
              </span>
            </button>
          );
        })}
      </div>
      <div className="andros-signal-action-panel" hidden={expandedAction !== "manual"}>
        {manualPanel}
      </div>
      <div className="andros-signal-action-panel" hidden={expandedAction !== "print"}>
        {printPanel}
      </div>
    </section>
  );
}
