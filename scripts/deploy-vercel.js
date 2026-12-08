import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Crea (o reutiliza) el proyecto en Vercel vinculado a GitHub, configura las
 * variables de Supabase y dispara el despliegue de producción desde `main`.
 * Requiere: VERCEL_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
 * Nunca imprime valores secretos.
 */

const token = process.env.VERCEL_TOKEN;
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!token || !supabaseUrl || !supabaseKey) {
  console.error('Faltan VERCEL_TOKEN, SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const API = 'https://api.vercel.com';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PROJECT_NAME = 'votacion-jimenez-pimentel';
const REPO = 'jinmyangel00-max/votacion-jimenez-pimentel';
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

async function api(pathName, options = {}) {
  const res = await fetch(`${API}${pathName}`, { headers, ...options });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  return { status: res.status, data };
}

const me = await api('/v2/user');
if (me.status !== 200) {
  console.error('Token de Vercel no válido:', me.data?.error?.message || me.status);
  process.exit(1);
}
console.log('Cuenta de Vercel:', me.data.user?.name || me.data.user?.email || me.data.user?.username || '');

let project = (await api(`/v9/projects/${PROJECT_NAME}`)).data;
if (!project?.id) {
  const created = await api('/v10/projects', {
    method: 'POST',
    body: JSON.stringify({ name: PROJECT_NAME, framework: 'vite' })
  });
  project = created.data;
  if (!project?.id) {
    console.error('No se pudo crear el proyecto:', created.data?.error?.message || created.status);
    process.exit(1);
  }
  console.log('Proyecto creado en Vercel.');
} else {
  console.log('Proyecto existente reutilizado.');
}
const projectId = project.id;

const sessionSecret = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(24).toString('hex');
const wanted = [
  { key: 'SUPABASE_URL', value: supabaseUrl },
  { key: 'SUPABASE_SERVICE_ROLE_KEY', value: supabaseKey },
  { key: 'ADMIN_SESSION_SECRET', value: sessionSecret }
];
const current = await api(`/v9/projects/${projectId}/env`);
const existingEnvs = current.data?.envs || [];
const existingKeys = new Set(existingEnvs.map((e) => e.key));

for (const item of wanted) {
  if (existingKeys.has(item.key)) {
    const envId = existingEnvs.find((e) => e.key === item.key)?.id;
    console.log(`Variable ${item.key}: ya existe, se actualiza.`);
    if (envId) {
      const upd = await api(`/v9/projects/${projectId}/env/${envId}`, {
        method: 'PATCH',
        body: JSON.stringify({ value: item.value, target: ['production', 'preview', 'development'] })
      });
      if (upd.status >= 400) console.error('  aviso:', upd.data?.error?.message || upd.status);
    }
  } else {
    const add = await api(`/v10/projects/${projectId}/env`, {
      method: 'POST',
      body: JSON.stringify({ ...item, target: ['production', 'preview', 'development'], type: 'encrypted' })
    });
    if (add.status >= 400) console.error('  aviso:', add.data?.error?.message || add.status);
    else console.log(`Variable ${item.key}: configurada.`);
  }
}

/* Vincular el proyecto al repo de GitHub (para despliegues automáticos con cada push). */
if (!project.link?.repo) {
  const linked = await api(`/v9/projects/${projectId}/link`, {
    method: 'POST',
    body: JSON.stringify({ type: 'github', repo: REPO })
  });
  if (linked.status < 400) console.log('Proyecto vinculado a GitHub:', REPO);
  else console.log('Aviso al vincular GitHub:', linked.data?.error?.message || linked.status);
}

/* Compilar localmente como control de calidad: no despliega algo roto. */
console.log('Compilando el frontend (control local)…');
const build = spawnSync('npm', ['run', 'build'], {
  cwd: ROOT,
  env: { ...process.env, NODE_OPTIONS: '--max-old-space-size=1024' },
  encoding: 'utf8',
  timeout: 300000
});
if (build.status !== 0) {
  console.error('La compilación local falló; no se despliega algo roto.');
  process.stdout.write((build.stdout || '').split(token).join('[token]').slice(-2000));
  process.stderr.write((build.stderr || '').split(token).join('[token]').slice(-2000));
  process.exit(1);
}

function collectFiles(dir, base) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(base, full).split(path.sep).join('/');
    if (entry.isDirectory()) out.push(...collectFiles(full, base));
    else if (entry.isFile()) out.push({ file: rel, path: full });
  }
  return out;
}

const files = [
  ...collectFiles(path.join(ROOT, 'dist'), ROOT),
  ...collectFiles(path.join(ROOT, 'api'), ROOT),
  ...collectFiles(path.join(ROOT, 'server'), ROOT),
  { file: 'vercel.json', path: path.join(ROOT, 'vercel.json') },
  { file: 'package.json', path: path.join(ROOT, 'package.json') }
];
console.log(`Subiendo ${files.length} archivos a Vercel…`);

const uploadPayload = [];
for (const item of files) {
  const content = fs.readFileSync(item.path);
  const sha = crypto.createHash('sha1').update(content).digest('hex');
  const up = await fetch(`${API}/v2/now/files`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream', 'x-vercel-digest': sha },
    body: content
  });
  if (up.status >= 400) {
    console.error(`Error al subir ${item.file}:`, up.status, (await up.text()).slice(0, 200));
    process.exit(1);
  }
  uploadPayload.push({ file: item.file, sha, size: content.length });
}

const deploy = await api('/v13/deployments?skipAutoDetectionConfirmation=1', {
  method: 'POST',
  body: JSON.stringify({
    name: PROJECT_NAME,
    target: 'production',
    files: uploadPayload.map((f) => ({ file: f.file, sha: f.sha }))
  })
});
if (deploy.status >= 400 || !deploy.data?.id) {
  console.error('No se pudo crear el despliegue:', deploy.data?.error?.message || deploy.status);
  process.exit(1);
}
console.log('Despliegue iniciado:', deploy.data.url || deploy.data.id);

for (let i = 0; i < 90; i += 1) {
  await new Promise((r) => setTimeout(r, 10000));
  const check = await api(`/v13/deployments/${deploy.data.id}`);
  const state = check.data?.readyState || check.data?.status;
  console.log(`  estado: ${state}`);
  if (state === 'READY') {
    console.log('DEPLOY_URL=' + (check.data.url || deploy.data.url || ''));
    console.log('Despliegue listo en Vercel.');
    process.exit(0);
  }
  if (state === 'ERROR' || state === 'CANCELED') {
    console.error('El despliegue falló en Vercel. Revisa los logs del proyecto.');
    process.exit(1);
  }
}
console.error('Tiempo de espera agotado; revisa el estado en vercel.com.');
process.exit(1);
