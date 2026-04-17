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
    if (!url) {
      console.warn('⚠️ URL do WebSocket não definida. Falha na conexão institucional.');
      return;
    }

    console.log('🔌 Tentando conexão institucional:', url);

    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('✅ Portão de comunicação aberto. Aguardando Handshake institucional...');
      // Não setamos isLive aqui ainda, esperamos o Handshake CONNECTED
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

        // 🔥 handshake institucional (confirmação do backend)
        if (msg.type === 'CONNECTED') {
          console.log('🤝 Handshake WebSocket concluído com sucesso.');
          setIsLive(true);
          return;
        }

        // 🔥 heartbeat
        if (msg.type === 'PING') {
          ws.send(JSON.stringify({ type: 'PONG' }));
          return;
        }

        onMessage?.(msg);
      } catch (err) {
        console.error('❌ Falha ao processar sinal do servidor:', err);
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
