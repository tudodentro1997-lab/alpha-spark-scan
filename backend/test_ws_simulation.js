
import { exchange } from './src/services/exchange.js';
import { runStreamingScan } from './src/services/analysis/scanningService.js';
import { webSocketService } from './src/services/websocket/index.js';
import logger from './src/utils/logger.js';

// Mock webSocketService.broadcast to see what's being sent
const originalBroadcast = webSocketService.broadcast;
webSocketService.broadcast = (type, data, channel) => {
    console.log(`[WS BROADCAST] Type: ${type}, Status: ${data?.status}, Detail: ${data?.detail}`);
    if (type === 'SCAN_UPDATE' && data?.status === 'ERRO') {
        console.error('FAILED WITH ERROR:', data.detail);
    }
};

async function test() {
  console.log('--- Simulating WS START_SCAN ---');
  
  // Data as sent by frontend
  const data = { options: { market: 'spot', mode: 'safe' } };
  
  await runStreamingScan(data);
  
  console.log('--- Simulation Finished ---');
}

test();
