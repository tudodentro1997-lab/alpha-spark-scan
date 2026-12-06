import { useEffect, useRef, useState } from 'react';
import { startPollingLoop } from '@/lib/polling';
import { getStoredAuthToken } from '@/lib/exchange-hub-api';

type WSMessage<T> = { type: string; data?: T };
type UseWebSocketOptions<T> = {
  url: string;
  onMessage?: (msg: WSMessage<T>) => void;
  fallback?: () => Promise<void>;
  fallbackInterval?: number;
  connectionScope?: string | number;
};

export function useWebSocket<T = unknown>({ url, onMessage, fallback, fallbackInterval = 10000, connectionScope }: UseWebSocketOptions<T>) {
  const authSessionToken = getStoredAuthToken();
  const wsRef = useRef<WebSocket | null>(null);
  const currentScope = useRef(connectionScope);
  currentScope.current = connectionScope;
  const socketScope = useRef(connectionScope);
  const callbacks = useRef({ onMessage, fallback });
  const [isLive, setIsLive] = useState(false);
  useEffect(() => { callbacks.current = { onMessage, fallback }; }, [onMessage, fallback]);

  useEffect(() => {
    let disposed = false;
    let attempts = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let stopFallback: (() => void) | undefined;
    setIsLive(false);
    const startFallback = () => {
      if (Object.is(currentScope.current, connectionScope) && !stopFallback && callbacks.current.fallback) {
        stopFallback = startPollingLoop(async () => {
          if (Object.is(currentScope.current, connectionScope)) await callbacks.current.fallback?.();
        }, fallbackInterval);
      }
    };
    const scheduleReconnect = () => {
      if (disposed || !Object.is(currentScope.current, connectionScope)) return;
      reconnectTimer = setTimeout(connect, Math.min(10000, 1000 * 2 ** Math.min(attempts++, 4)));
    };
    const connect = () => {
      if (disposed || !url || !Object.is(currentScope.current, connectionScope)) return;
      let ws: WebSocket;
      try { ws = new WebSocket(url); }
      catch { startFallback(); scheduleReconnect(); return; }
      wsRef.current = ws;
      socketScope.current = connectionScope;
      const current = () => !disposed && wsRef.current === ws && Object.is(currentScope.current, connectionScope);
      ws.onopen = () => { /* Backoff resets only after an accepted handshake. */ };
      ws.onmessage = event => {
        if (!current()) return;
        try {
          const msg: WSMessage<T> = JSON.parse(event.data);
          if (msg.type === 'CONNECTED') {
            const token = getStoredAuthToken();
            if (token && !(msg.data as { authenticated?: boolean } | undefined)?.authenticated) {
              ws.send(JSON.stringify({ type: 'AUTHENTICATE', data: { token } }));
              return;
            }
            attempts = 0;
            setIsLive(true);
            stopFallback?.(); stopFallback = undefined;
          } else if (msg.type === 'AUTHENTICATED') {
            if (!(msg.data as { authenticated?: boolean } | undefined)?.authenticated) return;
            attempts = 0;
            setIsLive(true);
            stopFallback?.(); stopFallback = undefined;
          } else if (msg.type === 'AUTH_REQUIRED' || msg.type === 'SERVER_UNAVAILABLE') {
            const error = (msg.data as { error?: string } | undefined)?.error;
            if (error !== 'CHANNEL_FORBIDDEN' && error !== 'ADMIN_REQUIRED') {
              setIsLive(false);
              startFallback();
              ws.close();
            }
            callbacks.current.onMessage?.(msg);
          } else if (msg.type === 'PING') {
            if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'PONG' }));
          } else callbacks.current.onMessage?.(msg);
        } catch { /* Malformed external messages are ignored. */ }
      };
      ws.onclose = () => {
        if (!current()) return;
        setIsLive(false); startFallback(); scheduleReconnect();
      };
      ws.onerror = () => { /* Reconnection is scheduled once by onclose. */ };
    };
    connect();
    return () => {
      disposed = true;
      clearTimeout(reconnectTimer);
      stopFallback?.();
      const ws = wsRef.current;
      wsRef.current = null;
      ws?.close();
    };
  }, [url, fallbackInterval, authSessionToken, connectionScope]);

  return {
    isLive: isLive && Object.is(currentScope.current, socketScope.current),
    send: (data: unknown) => {
      if (Object.is(currentScope.current, socketScope.current) && wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify(data));
    },
  };
}
