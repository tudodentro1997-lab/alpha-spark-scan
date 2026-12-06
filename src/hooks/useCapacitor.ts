import { useEffect, useState } from "react";
import type { PluginListenerHandle } from '@capacitor/core';

// Detecta se estamos rodando dentro do Capacitor (app nativo)
const isCapacitor = () =>
  typeof window.Capacitor !== "undefined" &&
  window.Capacitor.isNativePlatform?.();

const isAndroid = () =>
  isCapacitor() && window.Capacitor?.getPlatform?.() === "android";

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
    platform: window.Capacitor?.getPlatform?.() ?? "web",
    isOnline: navigator.onLine,
  });

  useEffect(() => {
    if (!isCapacitor()) return;

    // Monitor de rede via Capacitor Network plugin
    let networkListener: PluginListenerHandle | null = null;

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

    // Back button Android — dispara evento customizado para tratamento no React
    const setupBackButton = async () => {
      try {
        const { App } = await import("@capacitor/app");
        App.addListener("backButton", () => {
          // Dispara evento customizado para o React tratar a navegação interna
          window.dispatchEvent(new CustomEvent("android-back-button"));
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
