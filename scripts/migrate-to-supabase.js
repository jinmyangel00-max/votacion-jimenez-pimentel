import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasSupabaseConfig, getSupabaseClient, syncStateToSupabase } from '../server/supabase.js';
import { hashPassword } from '../server/auth.js';

/**
 * Migra el estado local (data/election.json) a Supabase.
 * Requisitos: ejecutar antes el SQL de supabase/schema.sql en el SQL Editor
 * y definir SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY en el entorno.
 * Uso: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/migrate-to-supabase.js
 */

if (!hasSupabaseConfig) {
  console.error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno.');
  process.exit(1);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localFile = path.join(__dirname, '..', 'data', 'election.json');

let state;
if (fs.existsSync(localFile)) {
  state = JSON.parse(fs.readFileSync(localFile, 'utf8'));
  console.log(`Origen local: ${state.students?.length || 0} estudiantes, ${state.votes?.length || 0} votos.`);
} else {
  const { salt, hash } = hashPassword(process.env.ADMIN_PASSWORD || 'jimenez2026');
  state = {
    version: 1,
    createdAt: new Date().toISOString(),
    settings: {
      institutionName: 'I.E. Jiménez Pimentel',
      electionName: 'Elecciones de Alcalde Escolar',
      logo: null,
      admin: { salt, hash }
    },
    election: { status: 'setup', openedAt: null, closedAt: null },
    lists: [
      { id: 'lista-1', name: 'Lista 1', slogan: '', color: '#2f6fed', candidates: [{ role: 'Alcalde', name: '' }, { role: 'Vicealcalde', name: '' }], sort: 0 },
      { id: 'lista-2', name: 'Lista 2', slogan: '', color: '#d64545', candidates: [{ role: 'Alcalde', name: '' }, { role: 'Vicealcalde', name: '' }], sort: 1 },
      { id: 'lista-3', name: 'Lista 3', slogan: '', color: '#1f9d63', candidates: [{ role: 'Alcalde', name: '' }, { role: 'Vicealcalde', name: '' }], sort: 2 }
    ],
    students: [],
    votes: []
  };
  console.log('Sin archivo local: se siembra la configuración inicial.');
}

state.lists = (state.lists || []).map((list, index) => ({ ...list, sort: list.sort ?? index }));

const supabase = getSupabaseClient();
const { error } = await supabase.from('settings').select('id').limit(1);
if (error) {
  console.error('No se pudo conectar con las tablas. ¿Ejecutaste supabase/schema.sql en el SQL Editor?');
  console.error('Detalle:', error.message);
  process.exit(1);
}

await syncStateToSupabase(null, state);
console.log('Migración completada: settings + listas + estudiantes + votos están en Supabase.');
console.log('A partir de ahora usa las variables SUPABASE_* también en Vercel (Settings → Environment Variables).');
