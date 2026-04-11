import { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.alphaspark.scan",
  appName: "Alpha Spark Scan",
  webDir: "dist",
  server: {
    androidScheme: "https",
    // Permite carregar recursos externos (Binance API, CoinGecko, etc.)
    cleartext: false,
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
      launchShowDuration: 2500,
      launchAutoHide: true,
      backgroundColor: "#0d1117",
      androidSplashResourceName: "splash",
      androidScaleType: "CENTER_CROP",
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    App: {
      // Back button fecha o painel do AIBrain em vez de fechar o app
    },
    Network: {},
  },
};

export default config;
