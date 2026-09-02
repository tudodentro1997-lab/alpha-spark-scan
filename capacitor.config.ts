import { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.alphaspark.scan",
  appName: "Nexus",
  webDir: "dist",
  android: {
    buildOptions: {
      keystorePath: undefined,
      keystoreAlias: undefined,
    },
  },
  plugins: {
    StatusBar: {
      style: "Dark",
      backgroundColor: "#070A0F",
      overlaysWebView: false,
    },
    SplashScreen: {
      launchShowDuration: 650,
      launchFadeOutDuration: 180,
      launchAutoHide: true,
      backgroundColor: "#070A0F",
      androidSplashResourceName: "andros_splash_background",
      androidScaleType: "CENTER",
      layoutName: "andros_splash_screen",
      showSpinner: false,
    },
    App: {},
    Network: {},
  },
};

export default config;
