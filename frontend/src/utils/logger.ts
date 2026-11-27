type LogScope = 'Auth' | 'Chat' | 'WS' | 'Crypto' | 'UI';

const SCOPE_COLORS: Record<LogScope, string> = {
  Auth: '#3b82f6',
  Chat: '#6366f1',
  WS: '#06b6d4',
  Crypto: '#10b981',
  UI: '#8b5cf6',
};

const isDev = typeof import.meta !== 'undefined' && Boolean(import.meta.env?.DEV);

export function createLogger(scope: LogScope) {
  const color = SCOPE_COLORS[scope];
  const badgeStyle = `background:${color};color:#fff;font-weight:600;padding:1px 6px;border-radius:4px;`;
  const textStyle = 'color:inherit;';

  return {
    debug(message: string, ...args: unknown[]) {
      if (!isDev) return;
      console.debug(`%c${scope}%c ${message}`, badgeStyle, textStyle, ...args);
    },
    info(message: string, ...args: unknown[]) {
      if (!isDev) return;
      console.info(`%c${scope}%c ${message}`, badgeStyle, textStyle, ...args);
    },
    warn(message: string, ...args: unknown[]) {
      if (isDev) {
        console.warn(`%c${scope}%c ${message}`, badgeStyle, textStyle, ...args);
      } else {
        console.warn(`[${scope}] ${message}`, ...args);
      }
    },
    error(message: string, ...args: unknown[]) {
      if (isDev) {
        console.error(`%c${scope}%c ${message}`, badgeStyle, textStyle, ...args);
      } else {
        console.error(`[${scope}] ${message}`, ...args);
      }
    },
  };
}
