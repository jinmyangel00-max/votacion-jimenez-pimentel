import fs from 'node:fs';
import path from 'node:path';
import { getState, commit, ready, newId, DATA_DIR, hasSupabaseConfig } from '../server/store.js';
import { parseStudentsWorkbook } from '../server/excel.js';

/**
 * Carga un padrón real (CSV/Excel) reemplazando los estudiantes actuales.
 * Uso: node scripts/load-padron.js <archivo.csv|.xlsx> [--force]
 * - Si ya hay votos registrados, exige --force.
 * - Solo actúa sobre la fuente activa: Supabase si hay claves, si no el JSON local
 *   (en modo local guarda un respaldo previo en data/).
 * - Reinicia la elección a "preparación" y las listas a valores neutros.
 */

const file = process.argv[2];
const force = process.argv.includes('--force');
if (!file || !fs.existsSync(file)) {
  console.error('Uso: node scripts/load-padron.js <ruta-del-archivo.csv/.xlsx> [--force]');
  process.exit(1);
}

await ready();
const state = getState();
if (state.votes.length > 0 && !force) {
  console.error(`Ya hay ${state.votes.length} votos registrados. Si son datos de prueba, ejecuta con --force.`);
  process.exit(1);
}

const parsed = parseStudentsWorkbook(fs.readFileSync(file));
if (parsed.rows.length === 0) {
  console.error('El archivo no contiene estudiantes válidos:', parsed.issues.slice(0, 5));
  process.exit(1);
}

let backupName = null;
if (!hasSupabaseConfig) {
  backupName = `election-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  fs.copyFileSync(path.join(DATA_DIR, 'election.json'), path.join(DATA_DIR, backupName));
}

const blankCandidates = () => [
  { role: 'Alcalde', name: '' },
  { role: 'Vicealcalde', name: '' }
];

await commit((s) => {
  s.students = parsed.rows.map((row) => ({
    id: newId(),
    doc: row.doc,
    docKey: row.doc,
    name: row.name,
    grade: row.grade,
    section: row.section,
    pin: row.pin,
    votedAt: null,
    voteId: null,
    createdAt: new Date().toISOString()
  }));
  s.votes = [];
  s.election = { status: 'setup', openedAt: null, closedAt: null };
  s.lists = [
    { id: 'lista-1', name: 'Lista 1', slogan: '', color: '#2f6fed', candidates: blankCandidates() },
    { id: 'lista-2', name: 'Lista 2', slogan: '', color: '#d64545', candidates: blankCandidates() },
    { id: 'lista-3', name: 'Lista 3', slogan: '', color: '#1f9d63', candidates: blankCandidates() }
  ];
});

const byGrade = {};
for (const row of parsed.rows) byGrade[row.grade] = (byGrade[row.grade] || 0) + 1;
console.log(`Padrón cargado: ${parsed.rows.length} estudiantes (errores: ${parsed.errors}, duplicados: ${parsed.duplicates}).`);
console.log('Por grado:', byGrade);
console.log(
  hasSupabaseConfig
    ? 'Fuente activa: Supabase (sin respaldo local; la BD es la fuente de verdad).'
    : `Respaldo anterior: data/${backupName}`
);
console.log('Elección reiniciada a “preparación”. Configura las listas en el panel y luego abre la votación.');
