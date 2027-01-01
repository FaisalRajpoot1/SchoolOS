import { pino, type LoggerOptions } from 'pino';
import { env, isProduction } from '@/config/env';
import { redact } from './logRedaction';

/** Pretty-prints in development, emits JSON in production for log aggregators. */
export const loggerOptions: LoggerOptions = {
  level: env.LOG_LEVEL,
  redact,
  ...(isProduction
    ? {}
    : {
        transport: {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'SYS:standard', ignore: 'pid,hostname' },
        },
      }),
};

/** Structured application logger. */
export const logger = pino(loggerOptions);
