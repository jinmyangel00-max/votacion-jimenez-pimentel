import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';

/**
 * Despliega el proyecto en Vercel vía API:
 *  1) crea/obtiene el proyecto vinculado a tu repo de GitHub,
 *  2) sube las variables de entorno (Supabase + secreto de sesión),
 *  3) dispara la compilación y espera a que esté READY.
 * Requiere: VERCEL_TOKEN (token personal), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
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
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const REPO = 'jinmyangel00-max/votacion-jimenez-pimentel';
const PROJECT_NAME = `votacion-jimenez-pimentel`;

async function api(path, options = {}) {
  const res = await fetch(`${API}${path}`, { headers, ...options });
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
    body: JSON.stringify({
      name: PROJECT_NAME,
      framework: 'vite',
      gitRepository: { type: 'github', repo: REPO }
    })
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

const build = spawnSync('npm', ['run', 'build'], {
  cwd: '/root/chat/votacion-jimenez-pimentel',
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

const owner = REPO.split('/')[0];
const repoName = REPO.split('/')[1];
let repoId = project.link?.repoId;
if (!repoId) {
  const gh = await api(`/v1/integrations/github/repos/${owner}/${repoName}`);
  repoId = gh.data?.id;
}
if (!repoId) {
  console.error('No se pudo obtener el repoId de GitHub desde Vercel.');
  process.exit(1);
}

const deploy = await api(`/v13/deployments/${projectId}?forceNew=1&skipAutoDetectionConfirmation=1`, {
  method: 'POST',
  body: JSON.stringify({
    name: PROJECT_NAME,
    target: 'production',
    gitSource: { type: 'github', repoId, ref: 'main' }
  })
});
if (deploy.status >= 400 || !deploy.data?.id) {
  console.error('No se pudo crear el despliegue:', deploy.data?.error?.message || deploy.status);
  process.exit(1);
}
console.log('Despliegue iniciado:', deploy.data.url || deploy.data.id);

for (let i = 0; i < 60; i += 1) {
  await new Promise((r) => setTimeout(r, 10000));
  const check = await api(`/v13/deployments/${deploy.data.id}`);
  const state = check.data?.readyState || check.data?.status;
  console.log(`  estado: ${state}`);
  if (state === 'READY') {
    console.log('DEPLOY_URL=' + (deploy.data.url || check.data.url || ''));
    console.log('Despliegue listo en Vercel.');
    process.exit(0);
  }
  if (state === 'ERROR' || state === 'CANCELED') {
    console.error('El despliegue falló en Vercel. Revisa el panel del proyecto.');
    process.exit(1);
  }
}
console.error('Tiempo de espera agotado; revisa el estado en vercel.com.');
process.exit(1);
