import { spawnSync, execFileSync } from 'node:child_process';

/**
 * Crea (si no existe) el repositorio en GitHub y sube el código.
 * Requiere GH_TOKEN en el entorno: token personal classic con permiso `repo`.
 * El token nunca se imprime ni queda guardado en la configuración de git.
 */

const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
if (!token) {
  console.error('Falta el token de GitHub (GH_TOKEN).');
  process.exit(1);
}

const REPO = 'votacion-jimenez-pimentel';
const CWD = '/root/chat/votacion-jimenez-pimentel';
const headers = {
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'votacion-jimenez-pimentel'
};

const meRes = await fetch('https://api.github.com/user', { headers });
const me = await meRes.json().catch(() => ({}));
if (!meRes.ok || !me.login) {
  console.error('Token no válido:', me.message || meRes.status);
  process.exit(1);
}
console.log('Cuenta de GitHub:', me.login);

const createRes = await fetch('https://api.github.com/user/repos', {
  method: 'POST',
  headers,
  body: JSON.stringify({
    name: REPO,
    private: false,
    description: 'Sistema de votación escolar · I.E. Jiménez Pimentel (React + Express + Supabase + Vercel)'
  })
});
const created = await createRes.json().catch(() => ({}));
if (createRes.status === 201) console.log('Repositorio creado:', created.html_url);
else if (createRes.status === 422) console.log('El repositorio ya existe; se reutiliza.');
else {
  console.error('No se pudo crear el repositorio:', createRes.status, created.message);
  process.exit(1);
}

const cleanUrl = `https://github.com/${me.login}/${REPO}.git`;
const authedUrl = `https://x-access-token:${token}@github.com/${me.login}/${REPO}.git`;

try {
  execFileSync('git', ['remote', 'set-url', 'origin', cleanUrl], { cwd: CWD, stdio: 'pipe' });
} catch {
  execFileSync('git', ['remote', 'add', 'origin', cleanUrl], { cwd: CWD, stdio: 'pipe' });
}

function git(args) {
  const res = spawnSync('git', args, { cwd: CWD, encoding: 'utf8' });
  const out = `${res.stdout || ''}${res.stderr || ''}`.split(token).join('[token]');
  if (out.trim()) process.stdout.write(out);
  return res.status;
}

if (git(['push', authedUrl, 'HEAD:main']) !== 0) {
  console.log('El repositorio remoto ya tenía contenido: integrando historiales (merge, sin force)...');
  if (git(['fetch', authedUrl, 'main']) !== 0) process.exit(1);
  const merge = spawnSync('git', ['merge', '-X', 'ours', '--allow-unrelated-histories', '-m', 'Integrar inicio del repositorio remoto', 'FETCH_HEAD'], { cwd: CWD, encoding: 'utf8' });
  process.stdout.write(`${merge.stdout || ''}${merge.stderr || ''}`.split(token).join('[token]'));
  if (merge.status !== 0) {
    console.error('Conflicto al integrar. Revisa el repo local antes de reintentar.');
    process.exit(1);
  }
  if (git(['push', authedUrl, 'HEAD:main']) !== 0) {
    console.error('La subida falló tras el merge.');
    process.exit(1);
  }
}

try {
  execFileSync('git', ['fetch', 'origin'], { cwd: CWD, stdio: 'pipe' });
  execFileSync('git', ['branch', '--set-upstream-to=origin/main'], { cwd: CWD, stdio: 'pipe' });
} catch {
  /* el upstream es opcional */
}

console.log('REPO_URL=' + cleanUrl);
console.log('Código subido correctamente a GitHub.');
