import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/* Despliegue directo en Vercel: variables + subida de archivos compilados + espera READY. */
const token = process.env.VERCEL_TOKEN;
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!token || !supabaseUrl || !supabaseKey) {
  console.error('Faltan VERCEL_TOKEN, SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const API = 'https://api.vercel.com';
const ROOT = '/root/chat/votacion-jimenez-pimentel';
const NAME = 'votacion-jimenez-pimentel';
const H = { Authorization: `Bearer ${token}` };

async function api(p, o = {}) {
  const r = await fetch(`${API}${p}`, { headers: { ...H, 'Content-Type': 'application/json' }, ...o });
  const tx = await r.text();
  let d = {};
  try { d = JSON.parse(tx); } catch { d = { raw: tx }; }
  return { s: r.status, d };
}

const me = await api('/v2/user');
if (me.s !== 200) { console.error('Token no válido:', me.d?.error?.message || me.s); process.exit(1); }
console.log('Cuenta:', me.d.user?.email || me.d.user?.name || '');

let proj = (await api(`/v9/projects/${NAME}`)).d;
if (!proj?.id) {
  const mk = await api('/v10/projects', { method: 'POST', body: JSON.stringify({ name: NAME, framework: 'vite' }) });
  proj = mk.d;
  if (!proj?.id) { console.error('No se pudo crear el proyecto:', mk.d?.error?.message || mk.s); process.exit(1); }
  console.log('Proyecto creado:', proj.id);
} else {
  console.log('Proyecto:', proj.id);
}

const secs = [
  { key: 'SUPABASE_URL', value: supabaseUrl },
  { key: 'SUPABASE_SERVICE_ROLE_KEY', value: supabaseKey },
  { key: 'ADMIN_SESSION_SECRET', value: process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(24).toString('hex') }
];
const cur = await api(`/v9/projects/${proj.id}/env`);
const ex = new Map((cur.d.envs || []).map((e) => [e.key, e.id]));
for (const it of secs) {
  if (ex.has(it.key)) {
    const u = await api(`/v9/projects/${proj.id}/env/${ex.get(it.key)}`, {
      method: 'PATCH',
      body: JSON.stringify({ value: it.value, target: ['production', 'preview', 'development'] })
    });
    console.log(it.key, 'actualizada:', u.s);
  } else {
    const a = await api(`/v10/projects/${proj.id}/env`, {
      method: 'POST',
      body: JSON.stringify({ ...it, target: ['production', 'preview', 'development'], type: 'encrypted' })
    });
    console.log(it.key, 'creada:', a.s);
  }
}

console.log('Compilando…');
const b = spawnSync('npm', ['run', 'build'], {
  cwd: ROOT,
  env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=1024' },
  encoding: 'utf8',
  timeout: 300000
});
if (b.status !== 0) { console.error('Build local falló.'); process.exit(1); }

function coll(dir, base) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    const rel = path.relative(base, f).split(path.sep).join('/');
    if (e.isDirectory()) out.push(...coll(f, base));
    else if (e.isFile()) out.push({ file: rel, path: f });
  }
  return out;
}

const files = [
  ...coll(`${ROOT}/dist`, ROOT),
  ...coll(`${ROOT}/api`, ROOT),
  ...coll(`${ROOT}/server`, ROOT),
  { file: 'vercel.json', path: `${ROOT}/vercel.json` },
  { file: 'package.json', path: `${ROOT}/package.json` }
];
console.log('Archivos:', files.length);

const up = [];
for (const f of files) {
  const c = fs.readFileSync(f.path);
  const sha = crypto.createHash('sha1').update(c).digest('hex');
  const r = await fetch(`${API}/v2/now/files`, {
    method: 'POST',
    headers: { ...H, 'Content-Type': 'application/octet-stream', 'x-vercel-digest': sha },
    body: c
  });
  if (r.status >= 400) { console.error('Error subiendo', f.file, r.status); process.exit(1); }
  up.push({ file: f.file, sha });
}

const dep = await api('/v13/deployments?skipAutoDetectionConfirmation=1', {
  method: 'POST',
  body: JSON.stringify({ name: NAME, projectId: proj.id, target: 'production', files: up })
});
console.log('Deploy:', dep.s, dep.d.url || dep.d.id || dep.d?.error?.message || '');
if (dep.s >= 400 || !dep.d?.id) { console.log(JSON.stringify(dep.d).slice(0, 600)); process.exit(1); }

for (let i = 0; i < 90; i += 1) {
  await new Promise((r) => setTimeout(r, 10000));
  const c = await api(`/v13/deployments/${dep.d.id}`);
  const st = c.d?.readyState || c.d?.status;
  console.log('  estado:', st);
  if (st === 'READY') { console.log('DEPLOY_URL=' + (c.d.url || dep.d.url)); process.exit(0); }
  if (st === 'ERROR' || st === 'CANCELED') { console.log('error:', JSON.stringify(c.d?.error || {}).slice(0, 600)); process.exit(1); }
}
process.exit(1);
