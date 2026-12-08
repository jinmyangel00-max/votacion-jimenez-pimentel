import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { hashPassword } from './auth.js';
import { hasSupabaseConfig, loadStateFromSupabase, syncStateToSupabase, isUniqueViolation } from './supabase.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'election.json');
const TMP_FILE = path.join(DATA_DIR, 'election.json.tmp');
const REFRESH_TTL_MS = 3000;

const DEFAULT_LISTS = [
  { id: 'lista-1', name: 'Lista 1', slogan: '', color: '#2f6fed', candidates: [{ role: 'Alcalde', name: '' }, { role: 'Vicealcalde', name: '' }] },
  { id: 'lista-2', name: 'Lista 2', slogan: '', color: '#d64545', candidates: [{ role: 'Alcalde', name: '' }, { role: 'Vicealcalde', name: '' }] },
  { id: 'lista-3', name: 'Lista 3', slogan: '', color: '#1f9d63', candidates: [{ role: 'Alcalde', name: '' }, { role: 'Vicealcalde', name: '' }] }
];

const listeners = new Set();
let state = null;
let readyPromise = null;
let lastLoadAt = 0;
let refreshing = null;

function createInitialState() {
  const password = process.env.ADMIN_PASSWORD || 'jimenez2026';
  const { salt, hash } = hashPassword(password);
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    settings: {
      institutionName: 'I.E. Jiménez Pimentel',
      electionName: 'Elecciones de Alcalde Escolar',
      logo: null,
      admin: { salt, hash }
    },
    election: { status: 'setup', openedAt: null, closedAt: null },
    lists: structuredClone(DEFAULT_LISTS),
    students: [],
    votes: []
  };
}

function ensureShape(input) {
  const base = createInitialState();
  const s = input || {};
  s.version = s.version || 1;
  s.settings = { ...base.settings, ...(s.settings || {}) };
  s.settings.admin = s.settings.admin || base.settings.admin;
  s.election = { ...base.election, ...(s.election || {}) };
  if (!Array.isArray(s.lists) || s.lists.length === 0) s.lists = base.lists;
  if (!Array.isArray(s.students)) s.students = [];
  if (!Array.isArray(s.votes)) s.votes = [];
  return s;
}

function announceFirstRun() {
  if (process.env.ADMIN_PASSWORD) return;
  console.log('');
  console.log('  ┌──────────────────────────────────────────────────────┐');
  console.log('  │  Primer arranque del sistema de votación               │');
  console.log('  │  Contraseña inicial del panel: jimenez2026             │');
  console.log('  │  Cámbiala en Administración → Configuración.           │');
  console.log('  └──────────────────────────────────────────────────────┘');
  console.log('');
}

function loadLocal() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    const initial = createInitialState();
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2));
    announceFirstRun();
    return initial;
  }
  try {
    return ensureShape(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')));
  } catch (error) {
    console.error('[datos] No se pudo leer election.json, se crea un respaldo y se reinicia:', error.message);
    fs.copyFileSync(DATA_FILE, `${DATA_FILE}.corrupt-${Date.now()}`);
    const initial = createInitialState();
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2));
    return initial;
  }
}

function saveLocal() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(TMP_FILE, JSON.stringify(state, null, 2));
  fs.renameSync(TMP_FILE, DATA_FILE);
}

function emitChange() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /* un listener roto no debe afectar a los demás */
    }
  }
}

async function reloadFromSupabase() {
  const loaded = await loadStateFromSupabase();
  if (loaded) state = ensureShape(loaded);
  lastLoadAt = Date.now();
}

/* Inicializa el almacén (una sola vez). En modo Supabase carga la BD;
   si está vacía, siembra la configuración inicial. */
export async function ready() {
  if (readyPromise) return readyPromise;
  readyPromise = (async () => {
    if (hasSupabaseConfig) {
      const loaded = await loadStateFromSupabase();
      if (loaded) {
        state = ensureShape(loaded);
      } else {
        state = createInitialState();
        await syncStateToSupabase(null, state);
        announceFirstRun();
      }
      lastLoadAt = Date.now();
      console.log('[bd] Supabase conectado. Padrón:', state.students.length, 'estudiantes ·', state.votes.length, 'votos.');
    } else {
      state = loadLocal();
    }
  })();
  return readyPromise;
}

/* En serverless puede haber varias instancias: refresca la caché si pasó el TTL. */
export async function refreshIfStale() {
  if (!hasSupabaseConfig || !state) return;
  if (Date.now() - lastLoadAt < REFRESH_TTL_MS) return;
  if (refreshing) return refreshing;
  refreshing = reloadFromSupabase()
    .catch((error) => console.error('[bd] No se pudo refrescar:', error.message))
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export function getState() {
  return state;
}

export function onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export class AlreadyVotedError extends Error {
  constructor() {
    super('Este documento ya registró su voto.');
    this.code = 'ALREADY_VOTED';
  }
}

/* Aplica una mutación al estado en caché y la persiste
   (archivo local o filas cambiadas en Supabase). */
export async function commit(mutator) {
  await ready();
  if (!hasSupabaseConfig) {
    const result = mutator(state);
    saveLocal();
    emitChange();
    return result;
  }
  const before = structuredClone(state);
  const result = mutator(state);
  try {
    await syncStateToSupabase(before, state);
  } catch (error) {
    await reloadFromSupabase().catch(() => {});
    if (isUniqueViolation(error)) throw new AlreadyVotedError();
    throw error;
  }
  lastLoadAt = Date.now();
  emitChange();
  return result;
}

/* Retrocompatibilidad para scripts: equivale a commit. */
export async function mutate(mutator) {
  return commit(mutator);
}

export function newId() {
  return crypto.randomUUID();
}

export function normalizeDoc(value) {
  let doc = String(value ?? '').trim();
  doc = doc.replace(/\.0+$/, '');
  doc = doc.replace(/\s+/g, '');
  return doc.toUpperCase();
}

export function findStudentByDoc(doc) {
  const key = normalizeDoc(doc);
  if (!key) return null;
  return state.students.find((s) => s.docKey === key) || null;
}

export function publicSettings() {
  return {
    institutionName: state.settings.institutionName,
    electionName: state.settings.electionName,
    logo: state.settings.logo,
    status: state.election.status,
    openedAt: state.election.openedAt,
    closedAt: state.election.closedAt
  };
}

export function generateReceipt() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += alphabet[bytes[i] % alphabet.length];
    if (i === 3) code += '-';
  }
  return `JP-${code}`;
}

export { hasSupabaseConfig };
