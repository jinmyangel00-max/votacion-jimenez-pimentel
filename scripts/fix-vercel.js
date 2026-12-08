/* Desactiva Deployment Protection SSO y deja pública la URL principal. */
const token = process.env.VERCEL_TOKEN;
if (!token) { console.error('Falta VERCEL_TOKEN.'); process.exit(1); }
const H = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const PROJECT_ID = 'prj_AAxQjVUD2TveJHS3JhG3iF72jaxy';
const API = 'https://api.vercel.com';

async function call(method, p, body) {
  const r = await fetch(`${API}${p}`, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  const tx = await r.text();
  let d = {};
  try { d = JSON.parse(tx); } catch { d = { raw: tx }; }
  return { s: r.status, d };
}

const patch = await call('PATCH', `/v9/projects/${PROJECT_ID}`, { ssoProtection: null });
console.log('PATCH ssoProtection=null:', patch.s, patch.d?.error?.message || 'ok');

const proj = await call('GET', `/v9/projects/${PROJECT_ID}`);
console.log('ssoProtection ahora:', JSON.stringify(proj.d.ssoProtection ?? null));
console.log('aliases:', (proj.d.aliases || []).join(', ') || '(ninguno)');
