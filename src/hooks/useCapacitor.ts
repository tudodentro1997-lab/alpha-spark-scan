import { useEffect, useState } from "react";

// Detecta se estamos rodando dentro do Capacitor (app nativo)
const isCapacitor = () =>
  typeof (window as any).Capacitor !== "undefined" &&
  (window as any).Capacitor.isNativePlatform?.();

const isAndroid = () =>
  isCapacitor() && (window as any).Capacitor?.getPlatform?.() === "android";

interface CapacitorState {
  isNative: boolean;
  isAndroid: boolean;
  platform: string;
  isOnline: boolean;
}

export function useCapacitor(): CapacitorState {
  const [state, setState] = useState<CapacitorState>({
    isNative: isCapacitor(),
    isAndroid: isAndroid(),
    platform: (window as any).Capacitor?.getPlatform?.() ?? "web",
    isOnline: navigator.onLine,
  });

  useEffect(() => {
    if (!isCapacitor()) return;

    // Monitor de rede via Capacitor Network plugin
    let networkListener: any = null;

    const setupNetworkListener = async () => {
      try {
        const { Network } = await import("@capacitor/network");
        const status = await Network.getStatus();
        setState((prev) => ({ ...prev, isOnline: status.connected }));

        networkListener = await Network.addListener(
          "networkStatusChange",
          (status) => {
            setState((prev) => ({ ...prev, isOnline: status.connected }));
          }
        );
      } catch (e) {
        // Plugin não disponível no web
      }
    };

    setupNetworkListener();

    // Back button Android — previne fechar o app acidentalmente
    const setupBackButton = async () => {
      try {
        const { App } = await import("@capacitor/app");
        App.addListener("backButton", ({ canGoBack }) => {
          if (!canGoBack) {
            // Se não há tela para voltar, não fecha o app
            // O usuário deve usar o botão home do Android
          }
        });
      } catch (e) {
        // Plugin não disponível
      }
    };

    setupBackButton();

    return () => {
      networkListener?.remove?.();
    };
  }, []);

  return state;
}

// Helper: aplica safe-area padding para notch/punch-hole Android
export function useSafeArea() {
  useEffect(() => {
    if (!isCapacitor()) return;

    // Garante que o CSS env() funcione corretamente
    document.documentElement.style.setProperty(
      "--safe-area-top",
      "env(safe-area-inset-top, 0px)"
    );
    document.documentElement.style.setProperty(
      "--safe-area-bottom",
      "env(safe-area-inset-bottom, 0px)"
    );
    document.documentElement.style.setProperty(
      "--safe-area-left",
      "env(safe-area-inset-left, 0px)"
    );
    document.documentElement.style.setProperty(
      "--safe-area-right",
      "env(safe-area-inset-right, 0px)"
    );
  }, []);
}
