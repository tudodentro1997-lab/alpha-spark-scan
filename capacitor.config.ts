import { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.alphaspark.scan",
  appName: "Nexus",
  webDir: "dist",
  server: {
    url: "https://shindig-grandson-chrome.ngrok-free.dev",
    cleartext: true,
    androidScheme: "https",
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
