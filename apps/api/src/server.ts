import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createContainer } from './container.js';

const config = loadConfig();
createApp(createContainer(config)).listen(config.port, () => {
  console.log(`Massing API on port ${config.port} · rules from ${config.rulesSource}`);
});
