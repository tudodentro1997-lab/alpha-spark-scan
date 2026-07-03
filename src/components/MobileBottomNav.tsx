import React from "react";
import { Home, TrendingUp, Zap, ShieldCheck, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

interface MobileBottomNavProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ activeTab, onTabChange }) => {
  const { t } = useI18n();
  const navItems = [
    { id: "overview", label: t("home") || "Início", icon: Home },
    { id: "signals", label: "Sinais", icon: TrendingUp },
    { id: "nexus", label: "Nexus", icon: ShieldCheck },
    { id: "live", label: t("live_pro") || "Live", icon: Zap },
    { id: "more", label: "Mais", icon: Menu },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-[100] px-3 pb-[calc(var(--safe-area-bottom,0px)+10px)] pt-2 md:hidden">
      <div className="mx-auto flex max-w-[430px] items-center justify-between rounded-[28px] border border-white/[0.10] bg-[#050608]/92 px-2 py-2 shadow-[0_-18px_60px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-2xl">
        {navItems.map((item) => {
          const isActive = activeTab === item.id || (item.id === 'more' && ['analysis', 'ico', 'news'].includes(activeTab));
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              className={cn(
                "relative flex min-h-[58px] flex-1 flex-col items-center justify-center gap-1 rounded-2xl px-1.5 transition-all duration-200",
                isActive
                  ? "bg-white text-[#050608] shadow-[0_10px_30px_rgba(255,255,255,0.16)]"
                  : "text-white/42 hover:bg-white/[0.06] hover:text-white/75"
              )}
            >
              <item.icon size={21} strokeWidth={isActive ? 2.6 : 2.1} className="transition-transform duration-200" />
              <span className={cn("text-[9px] font-black uppercase tracking-[0.16em]", isActive ? "text-[#050608]" : "text-white/48")}>{item.label}</span>
              
              {item.id === 'live' && (
                <div className="absolute right-3 top-3 h-1.5 w-1.5 rounded-full bg-destructive shadow-[0_0_12px_rgba(239,68,68,0.65)]" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
