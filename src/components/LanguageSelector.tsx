import React, { useState, useRef, useEffect, useImperativeHandle } from "react";
import { useI18n, LOCALE_LABELS, type Locale } from "@/lib/i18n";
import { Globe } from "lucide-react";

interface LanguageSelectorProps extends React.HTMLAttributes<HTMLDivElement> {}

export const LanguageSelector = React.forwardRef<HTMLDivElement, LanguageSelectorProps>(
  ({ className, ...props }, forwardedRef) => {
    const { locale, setLocale } = useI18n();
    const [open, setOpen] = useState(false);
    const internalRef = useRef<HTMLDivElement>(null);

    // Merge internal and forwarded refs
    useImperativeHandle(forwardedRef, () => internalRef.current!);

    useEffect(() => {
      const handler = (e: MouseEvent) => {
        if (internalRef.current && !internalRef.current.contains(e.target as Node)) {
          setOpen(false);
        }
      };
      document.addEventListener("mousedown", handler);
      return () => document.removeEventListener("mousedown", handler);
    }, []);

    return (
      <div 
        ref={internalRef} 
        className={`relative ${className || ""}`}
        {...props}
      >
        <button
          onClick={() => setOpen(!open)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-[11px] font-black text-[#8B9CAD] hover:text-white transition-all uppercase tracking-widest"
        >
          <Globe size={14} className="text-primary" />
          <span>{locale === 'pt' ? 'PT-BR' : locale}</span>
        </button>
        {open && (
          <div className="absolute right-0 top-full mt-3 bg-[#0B0F14]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-[0_20px_50px_rgba(0,0,0,0.5)] z-[100] overflow-hidden min-w-[160px] animate-in fade-in zoom-in duration-200">
            <div className="p-1.5 space-y-1">
              {(Object.keys(LOCALE_LABELS) as Locale[]).map((l) => (
                <button
                  key={l}
                  onClick={() => { setLocale(l); setOpen(false); }}
                  className={`w-full text-left px-4 py-2.5 rounded-xl text-[11px] font-black uppercase tracking-widest transition-all ${
                    locale === l 
                      ? "bg-primary text-black shadow-[0_0_15px_rgba(0,255,156,0.2)]" 
                      : "text-[#8B9CAD] hover:bg-white/5 hover:text-white"
                  }`}
                >
                  {LOCALE_LABELS[l]}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }
);

LanguageSelector.displayName = "LanguageSelector";
