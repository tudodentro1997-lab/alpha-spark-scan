import { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.alphaspark.scan",
  appName: "Alpha Spark Scan",
  webDir: "dist",
  server: {
    // Usar 'http' resolve problemas de CORS e bloqueio de scripts locais em alguns dispositivos Android
    androidScheme: "http",
    cleartext: true,
  },
  android: {
    buildOptions: {
      keystorePath: undefined,
      keystoreAlias: undefined,
    },
  },
  plugins: {
    StatusBar: {
      style: "Dark",
      backgroundColor: "#0d1117",
      overlaysWebView: false,
    },
    SplashScreen: {
      // Reduzir o tempo do splash para o mínimo para evitar sensação de travamento
      launchShowDuration: 500,
      launchAutoHide: true,
      backgroundColor: "#0d1117",
      showSpinner: false,
    },
    App: {},
    Network: {},
  },
};

export default config;
