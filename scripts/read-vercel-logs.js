/* Lee el último despliegue del proyecto y sus eventos de build. */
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

const list = await get(`/v6/deployments?projectId=${PROJECT_ID}&limit=5`);
const deps = list.d.deployments || [];
console.log('despliegues:', deps.map((x) => `${x.url} [${x.readyState}]`).join(' | ') || list.s);
const dep = deps[0];
if (!dep) process.exit(0);

const ev = await get(`/v2/deployments/${dep.id}/events?limit=400`);
const arr = Array.isArray(ev.d) ? ev.d : ev.d.events || [];
console.log(`eventos: ${arr.length} (dep ${dep.id})`);
const interesting = arr.filter((e) => {
  const t = e.text || e.message || '';
  return /error|failed|ERR_|exit code|Cannot|not found|npm|vite|build/i.test(t);
});
for (const e of interesting.slice(-30)) {
  console.log(`[${e.type}] ${(e.text || e.message || '').slice(0, 500)}`);
}
if (!interesting.length) {
  for (const e of arr.slice(-15)) console.log(`[${e.type}] ${(e.text || e.message || '').slice(0, 300)}`);
}
