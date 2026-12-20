import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { importRoutes } from './routes/import.js';

const app = new Hono();

const extraOrigins = (process.env.CORS_ORIGIN ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const allowedOrigins = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'capacitor://localhost',
  'http://localhost',
  ...extraOrigins,
]);

function isAllowedOrigin(origin: string): boolean {
  if (allowedOrigins.has(origin)) return true;
  try {
    const u = new URL(origin);
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}

app.use(
  '*',
  cors({
    origin: (origin) => (!origin ? '*' : isAllowedOrigin(origin) ? origin : ''),
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  })
);

app.onError((err, c) => {
  console.error('Unhandled API error:', err);
  return c.json({ error: 'Internal server error.' }, 500);
});

app.get('/health', (c) =>
  c.json({ ok: true, service: 'project-brilliant-api', version: '0.1.0' })
);

app.route('/api/import', importRoutes);

const rawPort = Number(process.env.PORT ?? 4000);
const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 4000;

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Project Brilliant API listening on http://localhost:${info.port}`);
});
