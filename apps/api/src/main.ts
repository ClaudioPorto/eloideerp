import 'reflect-metadata';
import { createApp } from './create-app.ts';
import { parseConfig } from './shared/config/config.ts';
import { loadLocalEnv } from './shared/config/load-env.ts';

loadLocalEnv();
const config = parseConfig(process.env);
const app = await createApp(config);
await app.listen(config.PORT);
