/// <reference types="vite/client" />

interface Window {
  Capacitor?: Pick<import('@capacitor/core').CapacitorGlobal, 'isNativePlatform' | 'getPlatform'>;
  webkitAudioContext?: typeof AudioContext;
}
