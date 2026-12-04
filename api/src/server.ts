import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { fileStore } from './store.js';

const port = Number(process.env.PORT ?? 8787);
const store = fileStore(process.env.DATA_FILE ?? 'data/db.json');

serve({ fetch: createApp(store).fetch, port }, () => {
  console.log(`API on http://localhost:${port}/api`);
});
