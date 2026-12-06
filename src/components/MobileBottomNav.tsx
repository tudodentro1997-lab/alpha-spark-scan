import React from "react";
import { Home, TrendingUp, ShieldCheck, BriefcaseBusiness, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

interface MobileBottomNavProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  visualMode?: 'macro' | 'feed';
  radarWide?: boolean;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ activeTab, onTabChange, visualMode, radarWide = false }) => {
  const { t } = useI18n();
  const navItems = [
    { id: "overview", label: "Início", icon: Home },
    { id: "signals", label: "Sinais", icon: TrendingUp },
    { id: "nexus", label: "Radar", icon: ShieldCheck },
    { id: "live", label: "Operações", icon: BriefcaseBusiness },
    { id: "profile", label: "Perfil", icon: UserRound },
  ];

  return (
    <nav className={cn("fixed bottom-0 left-0 right-0 z-[100] px-2 pb-[calc(var(--safe-area-bottom,0px)+8px)] pt-1.5", !radarWide && "md:hidden", radarWide && "radar-wide-nav", visualMode && "andros-home-bottom-nav")} aria-label="Navegação principal">
      <div className={cn("mx-auto flex max-w-[430px] items-center justify-between rounded-[20px] border border-white/[0.10] bg-[#050608]/[0.98] px-1.5 py-1.5 shadow-[0_-14px_48px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl", radarWide && "max-w-[864px]", visualMode && "andros-home-bottom-nav-inner")}>
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "relative flex min-h-[54px] flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-[#C7A85F]/70",
                visualMode
                  ? isActive
                    ? visualMode === 'feed'
                      ? "bg-[linear-gradient(180deg,#FFE39A,#E7BB59)] text-[#17120A] shadow-[0_4px_16px_rgba(231,187,89,0.24)]"
                      : "bg-white text-[#0A1018] shadow-[0_4px_16px_rgba(235,242,250,0.14)]"
                    : "text-white/55 hover:bg-white/[0.06] hover:text-white/80"
                  : isActive
                  ? "text-[#E4CA78]"
                  : "text-white/42 hover:bg-white/[0.06] hover:text-white/75"
              )}
            >
              <item.icon size={19} strokeWidth={isActive ? 2.3 : 2.1} />
              <span className={cn("text-[9px] font-medium", visualMode ? isActive ? "text-current font-bold" : "text-white/48" : isActive ? "text-[#E4CA78]" : "text-white/48")}>{item.label}</span>
              {!visualMode && isActive && <span className="absolute bottom-0 h-0.5 w-7 rounded-full bg-[#D8BE78]" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
