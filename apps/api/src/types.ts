import type { User } from '@leap/shared';
import type { Db } from './db';

export type AuthMode = 'dev' | 'google';

export interface AppConfig {
  authMode: AuthMode;
  /** Set the Secure flag on cookies (true behind HTTPS). */
  secureCookies: boolean;
}

export interface AppDeps {
  db: Db;
  config: AppConfig;
}

export type AppEnv = {
  Variables: {
    db: Db;
    config: AppConfig;
    user: User | null;
  };
};
