import { spawn } from 'child_process';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import logger from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../../..');

const lastActions = [];

function remember(action, status, detail) {
  const event = {
    action,
    status,
    detail,
    timestamp: new Date().toISOString()
  };
  lastActions.unshift(event);
  lastActions.splice(8);
  return event;
}

function isAllowed() {
  return process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEV_CONTROL === 'true';
}

function quotePowerShellString(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function checkPort(port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port, timeout: 700 });
    socket.on('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.on('timeout', () => {
      socket.destroy();
      resolve(false);
    });
    socket.on('error', () => resolve(false));
  });
}

async function getNgrokTunnel() {
  try {
    const response = await fetch('http://127.0.0.1:4040/api/tunnels', {
      signal: AbortSignal.timeout(1200)
    });
    if (!response.ok) return null;
    const payload = await response.json();
    const tunnels = Array.isArray(payload?.tunnels) ? payload.tunnels : [];
    return tunnels.find((tunnel) => tunnel?.public_url && String(tunnel?.config?.addr || '').includes('8080')) || tunnels[0] || null;
  } catch {
    return null;
  }
}

function openTerminal(command, title = 'Nexus Dev') {
  if (process.platform === 'win32') {
    const safeTitle = String(title).replace(/[&|<>^"]/g, ' ').replace(/\s+/g, ' ').trim() || 'Nexus Dev';
    const commandLine = `title ${safeTitle} & ${command}`;
    const psCommand = [
      "Start-Process",
      "-FilePath 'cmd.exe'",
      `-ArgumentList @('/k', ${quotePowerShellString(commandLine)})`,
      `-WorkingDirectory ${quotePowerShellString(repoRoot)}`
    ].join(' ');
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', psCommand], {
      cwd: repoRoot,
      detached: true,
      stdio: 'ignore',
      windowsHide: false
    });
    child.unref();
    return;
  }

  const child = spawn('sh', ['-lc', `cd "${repoRoot}" && ${command}`], {
    cwd: repoRoot,
    detached: true,
    stdio: 'ignore'
  });
  child.unref();
}

export async function getDevControlStatus() {
  const [backendOnline, frontendOnline, ngrokOnline, ngrokTunnel] = await Promise.all([
    checkPort(3001),
    checkPort(8080),
    checkPort(4040),
    getNgrokTunnel()
  ]);

  return {
    enabled: isAllowed(),
    repoRoot,
    ports: {
      backend3001: backendOnline,
      frontend8080: frontendOnline,
      ngrok4040: ngrokOnline
    },
    ngrok: ngrokTunnel
      ? {
          publicUrl: ngrokTunnel.public_url,
          proto: ngrokTunnel.proto,
          addr: ngrokTunnel?.config?.addr || null
        }
      : null,
    lastActions
  };
}

export async function runDevControlAction(action) {
  if (!isAllowed()) {
    return {
      success: false,
      error: 'DEV_CONTROL_DISABLED',
      message: 'Controle local de desenvolvimento desabilitado neste ambiente.'
    };
  }

  const status = await getDevControlStatus();

  if (action === 'build') {
    openTerminal('scripts\\build-and-restart-dev.cmd', 'Nexus Build + Restart Dev');
    logger.info('[DEV-CONTROL] Build + dev:all iniciado em terminal local.');
    return { success: true, event: remember(action, 'STARTED', 'Build iniciado; se passar, portas 3001/8080 serao reiniciadas e dev:all subira automaticamente.') };
  }

  if (action === 'dev-all') {
    if (status.ports.backend3001 && status.ports.frontend8080) {
      return { success: true, event: remember(action, 'SKIPPED', 'Backend 3001 e frontend 8080 ja estao online.') };
    }

    openTerminal('npm run dev:all', 'Nexus Dev All');
    logger.info('[DEV-CONTROL] dev:all iniciado em terminal local.');
    return { success: true, event: remember(action, 'STARTED', 'npm run dev:all iniciado em novo terminal.') };
  }

  if (action === 'ngrok') {
    if (!status.ports.frontend8080) {
      return {
        success: false,
        error: 'FRONTEND_OFFLINE',
        message: 'Frontend 8080 nao esta online. Inicie o dev:all antes do ngrok.'
      };
    }

    if (status.ngrok?.publicUrl) {
      return { success: true, event: remember(action, 'SKIPPED', `Ngrok ja esta online: ${status.ngrok.publicUrl}`) };
    }

    const domain = String(process.env.NGROK_DOMAIN || '').trim();
    const ngrokCommand = domain
      ? `ngrok http --domain=${domain} 8080`
      : 'ngrok http 8080';

    openTerminal(ngrokCommand, 'Nexus Ngrok 8080');
    logger.info('[DEV-CONTROL] Ngrok iniciado para frontend 8080.');
    return { success: true, event: remember(action, 'STARTED', 'ngrok http 8080 iniciado em novo terminal.') };
  }

  return {
    success: false,
    error: 'UNKNOWN_ACTION',
    message: 'Acao desconhecida.'
  };
}
