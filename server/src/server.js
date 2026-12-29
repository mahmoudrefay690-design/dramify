import { config } from './config.js';
import { createApp } from './app.js';
import { db } from './db.js';
import { seed, ensureOwner } from './seed.js';

if (config.seedDemo && db.prepare('SELECT COUNT(*) c FROM series').get().c === 0) seed();
if (ensureOwner()) console.log(`Owner account ready: ${process.env.OWNER_EMAIL}`);

const app = createApp();
const server = app.listen(config.port, () => {
  console.log(`Dramify listening on http://localhost:${config.port} (payments: ${config.paymentMode})`);
});
server.keepAliveTimeout = 65_000;

const shutdown = () => { server.close(() => { db.close(); process.exit(0); }); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
