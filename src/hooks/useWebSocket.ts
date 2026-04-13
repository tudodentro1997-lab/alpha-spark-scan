import { useEffect, useRef, useState } from 'react';

type WSMessage = {
  type: string;
  data?: any;
};

type UseWebSocketOptions = {
  url: string;
  onMessage?: (msg: WSMessage) => void;
  fallback?: () => Promise<void>;
  fallbackInterval?: number;
};

export function useWebSocket({
  url,
  onMessage,
  fallback,
  fallbackInterval = 10000,
}: UseWebSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const retryRef = useRef(0);
  const fallbackRef = useRef<NodeJS.Timeout | null>(null);

  const [isLive, setIsLive] = useState(false);

  function connect() {
    console.log('🔌 Conectando WS:', url);

    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('✅ WS conectado');
      setIsLive(true);
      retryRef.current = 0;

      // parar fallback
      if (fallbackRef.current) {
        clearInterval(fallbackRef.current);
        fallbackRef.current = null;
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg: WSMessage = JSON.parse(event.data);

        // 🔥 handshake
        if (msg.type === 'CONNECTED') {
          console.log('🤝 Handshake WS OK');
          setIsLive(true);
          return;
        }

        // 🔥 heartbeat opcional
        if (msg.type === 'PING') {
          ws.send(JSON.stringify({ type: 'PONG' }));
          return;
        }

        onMessage?.(msg);
      } catch (err) {
        console.error('❌ Erro ao parsear WS:', err);
      }
    };

    ws.onerror = (err) => {
      console.error('❌ WS erro:', err);
    };

    ws.onclose = () => {
      console.warn('🔌 WS desconectado');
      setIsLive(false);

      startFallback();

      // 🔁 reconexão inteligente
      const timeout = Math.min(10000, 1000 * 2 ** retryRef.current);
      retryRef.current++;

      setTimeout(() => {
        connect();
      }, timeout);
    };
  }

  function startFallback() {
    if (!fallback || fallbackRef.current) return;

    console.log('⚠️ Ativando fallback REST');

    fallbackRef.current = setInterval(async () => {
      try {
        await fallback();
      } catch (err) {
        console.error('❌ Erro no fallback:', err);
      }
    }, fallbackInterval);
  }

  useEffect(() => {
    connect();

    return () => {
      wsRef.current?.close();
      if (fallbackRef.current) clearInterval(fallbackRef.current);
    };
  }, [url]);

  return {
    isLive,
    send: (data: any) => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(data));
      } else {
        console.warn('⚠️ WS não conectado. Mensagem ignorada.');
      }
    },
  };
}
