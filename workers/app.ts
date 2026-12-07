import http from 'node:http';
import { httpServerHandler } from 'cloudflare:node';
import app from '../server';

const server = http.createServer(app as any);
const handler = httpServerHandler(server) as any;

// Origins allowed to call /api/* from a browser. The GitHub Pages mirror runs on a
// different origin from the Worker, so without these headers the browser blocks the
// call. Only the mirror origin is listed; everything else stays blocked.
const API_ALLOWED_ORIGINS = new Set(['https://brandflow-deploy.github.io']);

function withApiCors(request: Request, response: Response): Response {
  const origin = request.headers.get('Origin') || '';
  if (!API_ALLOWED_ORIGINS.has(origin)) return response;
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', origin);
  headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  headers.set(
    'Access-Control-Allow-Headers',
    'authorization, content-type, apikey, x-client-info, x-supabase-api-version'
  );
  headers.set('Access-Control-Max-Age', '600');
  headers.append('Vary', 'Origin');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: any, ctx: any): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api')) {
      if (request.method === 'OPTIONS') {
        return withApiCors(request, new Response(null, { status: 204 }));
      }
      return withApiCors(request, await handler.fetch(request, env, ctx));
    }
    const res = await env.ASSETS.fetch(request);
    if (res.status !== 404) return res;
    return env.ASSETS.fetch(new Request(new URL('/index.html', request.url).toString(), request));
  },

  // تشغيل يومي (Cron Trigger): بينادي مسار تنبيهات انتهاء الاشتراك بنفس سر الـcron
  async scheduled(_event: any, env: any, ctx: any): Promise<void> {
    const secret = env.CRON_SECRET;
    if (!secret) return;
    const request = new Request('https://brandflow-erp.u9hkxp.workers.dev/api/internal/expiry-reminders', {
      method: 'POST',
      headers: { 'x-cron-secret': String(secret) },
    });
    ctx.waitUntil(
      handler.fetch(request, env, ctx).then((response: Response) => {
        console.log('expiry-reminders', response.status);
      })
    );
  },
};
