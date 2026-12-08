/* Estado del proyecto en Vercel: protección, alias y despliegue READY activo. */
const token = process.env.VERCEL_TOKEN;
if (!token) { console.error('Falta VERCEL_TOKEN.'); process.exit(1); }
const H = { Authorization: `Bearer ${token}` };
const PROJECT_ID = 'prj_AAxQjVUD2TveJHS3JhG3iF72jaxy';

async function get(p) {
  const r = await fetch(`https://api.vercel.com${p}`, { headers: H });
  const tx = await r.text();
  let d = {};
  try { d = JSON.parse(tx); } catch { d = { raw: tx }; }
  return { s: r.status, d };
}

const proj = await get(`/v9/projects/${PROJECT_ID}`);
console.log('proyecto:', proj.d.name, '| framework:', proj.d.framework);
console.log('ssoProtection:', proj.d.ssoProtection, '| passwordProtection:', proj.d.passwordProtection?.enabled);
console.log('aliases:', (proj.d.aliases || []).join(', ') || '(ninguno)');
console.log('link:', proj.d.link ? `${proj.d.link.type}:${proj.d.link.repo || proj.d.link.repoId || ''}` : '(sin vincular)');

const list = await get(`/v6/deployments?projectId=${PROJECT_ID}&limit=8&state=READY`);
const ready = list.d.deployments || [];
console.log('\nREADY:');
for (const d of ready) console.log(` ${d.url} target=${d.target} creado=${d.createdAt}`);

const dep = ready.find((d) => d.target === 'production') || ready[0];
if (dep) {
  const det = await get(`/v13/deployments/${dep.id}`);
  console.log('\ndetalle activo:', det.d.url, '| readyState:', det.d.readyState, '| target:', det.d.target);
  console.log('alias del despliegue:', (det.d.alias || []).join(', ') || '(sin alias)');
}
