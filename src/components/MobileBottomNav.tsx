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
    <nav className="fixed bottom-0 left-0 right-0 z-[100] bg-[#0B0F14]/90 backdrop-blur-xl border-t border-white/5 pb-safe pt-2 px-2 md:hidden block shadow-[0_-10px_40px_rgba(0,0,0,0.5)]">
      <div className="max-w-md mx-auto flex items-center justify-around">
        {navItems.map((item) => {
          const isActive = activeTab === item.id || (item.id === 'more' && ['analysis', 'ico', 'news'].includes(activeTab));
          return (
            <button
              key={item.id}
              onClick={() => onTabChange(item.id)}
              className={cn(
                "flex flex-col items-center gap-1 p-2 transition-all relative group",
                isActive ? "text-primary" : "text-[#8B9CAD]"
              )}
            >
              {isActive && (
                <div className="absolute -top-2 left-1/2 -translate-x-1/2 w-8 h-1 bg-primary rounded-full shadow-[0_0_10px_rgba(0,255,156,0.5)]" />
              )}
              <item.icon size={22} className={cn("transition-transform", isActive && "scale-110")} />
              <span className="text-[10px] font-black uppercase tracking-widest">{item.label}</span>
              
              {item.id === 'live' && (
                <div className="absolute top-2 right-2 w-1.5 h-1.5 bg-destructive rounded-full animate-pulse" />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
