import pino from 'pino';

const LEVEL_TO_SEVERITY: Record<string, string> = {
  trace: 'DEBUG',
  debug: 'DEBUG',
  info: 'INFO',
  warn: 'WARNING',
  error: 'ERROR',
  fatal: 'CRITICAL',
};

export function createLogger() {
  return pino({
    level: process.env.LOG_LEVEL ?? 'info',
    messageKey: 'message',
    formatters: {
      level(label) {
        return { severity: LEVEL_TO_SEVERITY[label] ?? 'INFO', level: label };
      },
    },
    redact: {
      paths: [
        'pin',
        'phone',
        'phone_hash',
        'apiKey',
        'GEMINI_API_KEY',
        'JWT_SECRET',
        'authorization',
        'cookie',
        'customerName',
        '*.pin',
        '*.phone',
        '*.apiKey',
        '*.cookie',
      ],
      censor: '[REDACTED]',
    },
  });
}

export const logger = createLogger();
