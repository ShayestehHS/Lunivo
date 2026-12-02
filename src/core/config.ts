export type ThemeMode = 'system' | 'light' | 'dark';

export type Config = Readonly<{
  version: 1;
  revision: number;
  theme: ThemeMode;
}>;

export class ConfigError extends Error {
  constructor(readonly code: 'invalid' | 'future') {
    super(code === 'future' ? 'Unsupported configuration version' : 'Invalid configuration');
  }
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

const initial: Config = Object.freeze({ version: 1, revision: 0, theme: 'system' });

export function decodeConfig(raw: unknown): Config {
  if (raw === undefined) return initial;
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new ConfigError('invalid');

  const { version, revision, theme } = raw as Record<string, unknown>;
  if (typeof version === 'number' && Number.isSafeInteger(version) && version > 1) {
    throw new ConfigError('future');
  }
  if (!isThemeMode(theme)) throw new ConfigError('invalid');

  // V0 is the unversioned theme-only representation. A read never rewrites it.
  if (!Object.hasOwn(raw, 'version') && !Object.hasOwn(raw, 'revision')) {
    return { version: 1, revision: 0, theme };
  }
  if (version !== 1 || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) {
    throw new ConfigError('invalid');
  }
  return { version: 1, revision, theme };
}
