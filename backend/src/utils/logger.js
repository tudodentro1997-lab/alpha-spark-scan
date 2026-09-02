import winston from 'winston';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Define o diretório de logs sempre relativo à raiz do backend, 
// independentemente de onde o processo é iniciado.
const logsDir = path.resolve(__dirname, '../../logs');

export function isTestRuntime(env = process.env) {
  return env.NODE_ENV === 'test' || Boolean(env.NODE_TEST_CONTEXT);
}

const testRuntime = isTestRuntime();
const transports = testRuntime
  ? [new winston.transports.Console({ silent: true })]
  : [
      new winston.transports.File({
        filename: path.join(logsDir, 'error.log'),
        level: 'error',
        maxsize: 25 * 1024 * 1024,
        maxFiles: 5
      }),
      new winston.transports.File({
        filename: path.join(logsDir, 'combined.log'),
        maxsize: 25 * 1024 * 1024,
        maxFiles: 5
      })
    ];

const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports,
});

if (process.env.NODE_ENV !== 'production' && !testRuntime) {
  logger.add(new winston.transports.Console({
    format: winston.format.combine(
      winston.format.colorize(),
      winston.format.simple()
    ),
  }));
}

export default logger;
