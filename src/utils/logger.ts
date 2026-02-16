import pino from 'pino';
import type { AppConfig } from '../types.js';

export function createLogger(config: AppConfig): pino.Logger {
  return pino({
    level: config.LOG_LEVEL,
    transport: {
      target: 'pino/file',
      options: { destination: 1 }, // stdout
    },
  });
}
