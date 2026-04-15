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
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg hover:bg-secondary/50 transition-colors text-muted-foreground hover:text-foreground"
        >
          <Globe size={14} />
          <span className="text-[11px] font-medium uppercase">{locale}</span>
        </button>
        {open && (
          <div className="absolute right-0 top-full mt-1 bg-card border border-border rounded-xl shadow-xl z-50 overflow-hidden min-w-[140px] animate-scale-in">
            {(Object.keys(LOCALE_LABELS) as Locale[]).map((l) => (
              <button
                key={l}
                onClick={() => { setLocale(l); setOpen(false); }}
                className={`w-full text-left px-3 py-2 text-sm transition-colors hover:bg-secondary/50 ${
                  locale === l ? "text-primary font-semibold bg-primary/10" : "text-foreground"
                }`}
              >
                {LOCALE_LABELS[l]}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }
);

LanguageSelector.displayName = "LanguageSelector";
