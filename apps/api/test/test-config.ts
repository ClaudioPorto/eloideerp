import { type AppConfig, parseConfig } from '../src/shared/config/config.ts';
import { loadLocalEnv } from '../src/shared/config/load-env.ts';

export function testConfig(): AppConfig {
  loadLocalEnv();
  return { ...parseConfig(process.env), NODE_ENV: 'test' };
}
