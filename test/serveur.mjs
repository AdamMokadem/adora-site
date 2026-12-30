// Sert site/ et les fonctions en local, avec un vrai stockage Netlify Blobs simulé : node test/serveur.mjs
import { createServer } from 'node:http';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
export async function start(port = 0) {
  const blobs = new BlobsServer({ directory: await mkdtemp(join(tmpdir(), 'blobs-')), token: 'local' });
  const { port: bp } = await blobs.start();
  const url = `http://localhost:${bp}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: url, uncachedEdgeURL: url, token: 'local', siteID: 'local' })).toString('base64');
  const api = {};
  for (const n of ['demo', 'wallet', 'google', 'acces', 'commerce', 'gestion']) api[n] = (await import(`../netlify/functions/${n}.mjs`)).default;
  const root = new URL('../site', import.meta.url).pathname;
  const web = createServer(async (q, s) => {
    const u = new URL(q.url, 'http://' + q.headers.host);
    const fn = api[u.pathname.match(/^\/api\/(\w+)/)?.[1]];
    if (fn) {
      const body = []; for await (const c of q) body.push(c);
      const r = await fn(new Request(u, { method: q.method, headers: q.headers, body: q.method === 'GET' ? undefined : Buffer.concat(body) }));
      s.writeHead(r.status, Object.fromEntries(r.headers)); return s.end(Buffer.from(await r.arrayBuffer()));
    }
    try {
      const p = normalize(u.pathname).replace(/\/$/, '/index.html');
      const f = await readFile(root + p); s.writeHead(200, { 'content-type': MIME[extname(p)] }); s.end(f);
    } catch { s.writeHead(404); s.end(); }
  });
  await new Promise(r => web.listen(port, r));
  return { url: `http://localhost:${web.address().port}`, stop: async () => { web.closeAllConnections(); web.close(); await blobs.stop(); } };
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { conf, empreinte } = await import('../netlify/lib/acces.mjs');
  conf.gestion = empreinte('local');
  const { url } = await start(8888);
  console.log(`${url}/demo/\n${url}/gestion/#local`);
}
