import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getState,
  commit,
  ready,
  refreshIfStale,
  onChange,
  newId,
  normalizeDoc,
  findStudentByDoc,
  publicSettings,
  generateReceipt
} from './store.js';
import {
  COOKIE_NAME,
  createSession,
  getSession,
  destroySession,
  verifyPassword,
  hashPassword
} from './auth.js';
import { buildOverview, buildResults } from './stats.js';
import {
  parseStudentsWorkbook,
  buildTemplateWorkbook,
  buildTemplateCsv,
  buildStudentsExport,
  buildResultsExport,
  buildResultsCsv,
  normalizeGrade,
  formatStudentName
} from './excel.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '4mb' }));
app.use(cookieParser());

/* Express 4 no atrapa errores de handlers async: este envoltorio sí. */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
function route(method, pathName, ...handlers) {
  const last = handlers.pop();
  app[method](pathName, ...handlers, wrap(last));
}

/* Inicializa el almacén y refresca la caché si es necesario (Supabase). */
app.use(async (req, res, next) => {
  try {
    await ready();
    await refreshIfStale();
    next();
  } catch (error) {
    next(error);
  }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const name = String(file.originalname || '').toLowerCase();
    if (/\.(xlsx|xls|csv)$/.test(name)) return cb(null, true);
    return cb(new Error('Formato no válido. Sube un archivo .xlsx, .xls o .csv'));
  }
});

function fail(res, status, code, message) {
  return res.status(status).json({ ok: false, code, message });
}

function nowIso() {
  return new Date().toISOString();
}

function sanitizeStudent(student) {
  return {
    id: student.id,
    doc: student.doc,
    name: student.name,
    grade: student.grade,
    section: student.section,
    hasPin: Boolean(student.pin),
    votedAt: student.votedAt || null
  };
}

function requireAdmin(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!getSession(token)) return fail(res, 401, 'UNAUTHORIZED', 'Sesión expirada. Vuelve a iniciar sesión.');
  req.adminToken = token;
  return next();
}

function electionStatus() {
  return getState().election.status;
}

function assertOpen(res) {
  if (electionStatus() !== 'open') {
    fail(res, 409, 'ELECTION_NOT_OPEN', 'La votación no está abierta en este momento.');
    return false;
  }
  return true;
}

function getStudentOrFail(res, doc) {
  const student = findStudentByDoc(doc);
  if (!student) {
    fail(res, 404, 'STUDENT_NOT_FOUND', 'No encontramos ese documento en el padrón. Acércate a la mesa de control.');
    return null;
  }
  if (student.votedAt) {
    fail(res, 409, 'ALREADY_VOTED', 'Este documento ya registró su voto.');
    return null;
  }
  return student;
}

function checkPin(student, pin) {
  if (!student.pin) return true;
  return String(student.pin) === String(pin ?? '').trim();
}

/* ─────────────────────────────  PÚBLICO  ───────────────────────────── */

route('get', '/api/health', (req, res) => res.json({ ok: true, at: nowIso() }));

route('get', '/api/config', async (req, res) => {
  res.json({ ok: true, ...publicSettings() });
});

route('get', '/api/lists', async (req, res) => {
  if (!assertOpen(res)) return;
  const lists = getState().lists.map(({ id, name, slogan, color, symbol, number, candidates }) => ({
    id,
    name,
    slogan,
    color,
    symbol: symbol || '',
    number: number || null,
    candidates
  }));
  res.json({ ok: true, lists });
});

route('post', '/api/vote/identify', async (req, res) => {
  if (!assertOpen(res)) return;
  const student = getStudentOrFail(res, req.body?.doc);
  if (!student) return;
  return res.json({
    ok: true,
    student: {
      name: student.name,
      grade: student.grade,
      section: student.section,
      requiresPin: Boolean(student.pin)
    }
  });
});

route('post', '/api/vote/verify', async (req, res) => {
  if (!assertOpen(res)) return;
  const student = getStudentOrFail(res, req.body?.doc);
  if (!student) return;
  if (!checkPin(student, req.body?.pin)) {
    return fail(res, 401, 'INVALID_PIN', 'El PIN no es correcto. Vuelve a intentarlo.');
  }
  return res.json({ ok: true });
});

route('post', '/api/vote', async (req, res) => {
  if (!assertOpen(res)) return;
  const { doc, pin, listId } = req.body || {};
  const student = getStudentOrFail(res, doc);
  if (!student) return;
  if (!checkPin(student, pin)) {
    return fail(res, 401, 'INVALID_PIN', 'El PIN no es correcto. Vuelve a intentarlo.');
  }
  if (!getState().lists.some((list) => list.id === listId)) {
    return fail(res, 400, 'INVALID_LIST', 'La lista seleccionada no es válida.');
  }
  const receipt = generateReceipt();
  const at = nowIso();
  let registered = false;
  try {
    registered = await commit((state) => {
      const target = state.students.find((s) => s.id === student.id);
      if (!target || target.votedAt) return false;
      const vote = { id: newId(), studentId: target.id, listId, at, receipt };
      state.votes.push(vote);
      target.votedAt = at;
      target.voteId = vote.id;
      return true;
    });
  } catch (error) {
    if (error.code === 'ALREADY_VOTED') {
      return fail(res, 409, 'ALREADY_VOTED', 'Este documento ya registró su voto.');
    }
    throw error;
  }
  if (!registered) {
    return fail(res, 409, 'ALREADY_VOTED', 'Este documento ya registró su voto.');
  }
  return res.json({ ok: true, receipt, at });
});

route('get', '/api/results', async (req, res) => {
  const state = getState();
  if (state.election.status !== 'closed') {
    return fail(res, 409, 'RESULTS_NOT_AVAILABLE', 'Los resultados se publican cuando finaliza la votación.');
  }
  return res.json({ ok: true, results: buildResults(state) });
});

/* ─────────────────────────────  ADMINISTRACIÓN  ───────────────────────────── */

const loginAttempts = new Map();

function loginState(ip) {
  const attempt = loginAttempts.get(ip);
  if (!attempt) return { count: 0, until: 0 };
  if (attempt.until && attempt.until < Date.now()) {
    loginAttempts.delete(ip);
    return { count: 0, until: 0 };
  }
  return attempt;
}

route('post', '/api/admin/login', async (req, res) => {
  const ip = req.ip || 'local';
  const attempt = loginState(ip);
  if (attempt.until && attempt.until > Date.now()) {
    const seconds = Math.ceil((attempt.until - Date.now()) / 1000);
    return fail(res, 429, 'TOO_MANY_ATTEMPTS', `Demasiados intentos. Espera ${seconds} segundos.`);
  }
  const password = String(req.body?.password || '');
  const admin = getState().settings.admin;
  if (!password || !verifyPassword(password, admin.salt, admin.hash)) {
    attempt.count = (attempt.count || 0) + 1;
    if (attempt.count >= 6) attempt.until = Date.now() + 5 * 60 * 1000;
    loginAttempts.set(ip, attempt);
    return fail(res, 401, 'INVALID_PASSWORD', 'Contraseña incorrecta.');
  }
  loginAttempts.delete(ip);
  const token = createSession();
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(process.env.VERCEL) || process.env.COOKIE_SECURE === 'true',
    maxAge: 12 * 60 * 60 * 1000,
    path: '/'
  });
  return res.json({ ok: true });
});

route('get', '/api/admin/me', requireAdmin, (req, res) => res.json({ ok: true }));

route('post', '/api/admin/logout', async (req, res) => {
  destroySession(req.cookies?.[COOKIE_NAME]);
  res.clearCookie(COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});

route('get', '/api/admin/overview', requireAdmin, async (req, res) => {
  res.json({ ok: true, overview: buildOverview(getState()) });
});

route('get', '/api/admin/events', requireAdmin, async (req, res) => {
  /* En Vercel las funciones no mantienen conexiones largas: el panel usa polling. */
  if (process.env.VERCEL) {
    return res.status(410).json({ ok: false, code: 'SSE_NOT_AVAILABLE', message: 'Usa polling en este entorno.' });
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.write('retry: 3000\n\n');
  const unsubscribe = onChange(() => {
    res.write('event: refresh\ndata: {}\n\n');
  });
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
});

/* ── Estudiantes ── */

route('get', '/api/admin/students', requireAdmin, async (req, res) => {
  const state = getState();
  const q = String(req.query.q || '').trim().toLowerCase();
  const filter = ['all', 'voted', 'pending'].includes(req.query.status) ? req.query.status : 'all';
  const pageSize = Math.min(100, Math.max(10, Number(req.query.pageSize) || 25));
  const sort = ['name', 'doc', 'grade', 'votedAt'].includes(req.query.sort) ? req.query.sort : 'name';
  const dir = req.query.dir === 'desc' ? -1 : 1;

  let items = state.students;
  if (q) {
    items = items.filter((s) =>
      [s.name, s.doc, s.grade, s.section].some((value) => String(value || '').toLowerCase().includes(q))
    );
  }
  if (filter === 'voted') items = items.filter((s) => s.votedAt);
  if (filter === 'pending') items = items.filter((s) => !s.votedAt);

  items = [...items].sort((a, b) => {
    if (sort === 'votedAt') {
      const av = a.votedAt ? new Date(a.votedAt).getTime() : 0;
      const bv = b.votedAt ? new Date(b.votedAt).getTime() : 0;
      return (av - bv) * dir;
    }
    if (sort === 'doc') return String(a.doc).localeCompare(String(b.doc), 'es', { numeric: true }) * dir;
    if (sort === 'grade')
      return (
        (a.grade.localeCompare(b.grade, 'es', { numeric: true }) ||
          a.section.localeCompare(b.section, 'es', { numeric: true }) ||
          a.name.localeCompare(b.name, 'es')) * dir
      );
    return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }) * dir;
  });

  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(pages, Math.max(1, Number(req.query.page) || 1));
  const slice = items.slice((page - 1) * pageSize, page * pageSize);
  const votesById = new Map(state.votes.map((v) => [v.id, v]));
  res.json({
    ok: true,
    total,
    page,
    pageSize,
    pages,
    items: slice.map((s) => ({
      ...sanitizeStudent(s),
      receipt: s.voteId ? votesById.get(s.voteId)?.receipt || null : null
    }))
  });
});

route('post', '/api/admin/students', requireAdmin, async (req, res) => {
  const doc = normalizeDoc(req.body?.doc);
  const name = formatStudentName(req.body?.name || '');
  if (!doc) return fail(res, 400, 'DOC_REQUIRED', 'El documento es obligatorio.');
  if (!name) return fail(res, 400, 'NAME_REQUIRED', 'El nombre es obligatorio.');
  if (findStudentByDoc(doc)) return fail(res, 409, 'DUPLICATE_DOC', 'Ya existe un estudiante con ese documento.');
  const student = {
    id: newId(),
    doc,
    docKey: doc,
    name,
    grade: normalizeGrade(req.body?.grade),
    section: String(req.body?.section || '').trim(),
    pin: String(req.body?.pin || '').trim(),
    votedAt: null,
    voteId: null,
    createdAt: nowIso()
  };
  await commit((state) => state.students.push(student));
  res.status(201).json({ ok: true, student: sanitizeStudent(student) });
});

route('put', '/api/admin/students/:id', requireAdmin, async (req, res) => {
  const state = getState();
  const student = state.students.find((s) => s.id === req.params.id);
  if (!student) return fail(res, 404, 'NOT_FOUND', 'Estudiante no encontrado.');
  const doc = normalizeDoc(req.body?.doc);
  const name = formatStudentName(req.body?.name || '');
  if (!doc) return fail(res, 400, 'DOC_REQUIRED', 'El documento es obligatorio.');
  if (!name) return fail(res, 400, 'NAME_REQUIRED', 'El nombre es obligatorio.');
  const other = findStudentByDoc(doc);
  if (other && other.id !== student.id) return fail(res, 409, 'DUPLICATE_DOC', 'Otro estudiante ya usa ese documento.');
  await commit((s) => {
    const target = s.students.find((x) => x.id === student.id);
    target.doc = doc;
    target.docKey = doc;
    target.name = name;
    target.grade = normalizeGrade(req.body?.grade);
    target.section = String(req.body?.section || '').trim();
    if (req.body?.pin !== undefined) target.pin = String(req.body.pin || '').trim();
  });
  res.json({ ok: true });
});

route('post', '/api/admin/students/:id/reset-vote', requireAdmin, async (req, res) => {
  const state = getState();
  const student = state.students.find((s) => s.id === req.params.id);
  if (!student) return fail(res, 404, 'NOT_FOUND', 'Estudiante no encontrado.');
  if (!student.votedAt) return fail(res, 400, 'NOT_VOTED', 'Este estudiante aún no ha votado.');
  await commit((s) => {
    const target = s.students.find((x) => x.id === student.id);
    s.votes = s.votes.filter((vote) => vote.studentId !== target.id);
    target.votedAt = null;
    target.voteId = null;
  });
  res.json({ ok: true });
});

route('delete', '/api/admin/students/:id', requireAdmin, async (req, res) => {
  const state = getState();
  const student = state.students.find((s) => s.id === req.params.id);
  if (!student) return fail(res, 404, 'NOT_FOUND', 'Estudiante no encontrado.');
  if (student.votedAt) {
    return fail(res, 409, 'HAS_VOTED', 'Este estudiante ya votó. Reinicia su voto antes de eliminarlo.');
  }
  await commit((s) => {
    s.students = s.students.filter((x) => x.id !== student.id);
  });
  res.json({ ok: true });
});

route('post', '/api/admin/students/reset-votes', requireAdmin, async (req, res) => {
  if (req.body?.confirm !== 'REINICIAR') {
    return fail(res, 400, 'CONFIRM_REQUIRED', 'Escribe REINICIAR para confirmar.');
  }
  const count = getState().votes.length;
  await commit((state) => {
    state.votes = [];
    for (const student of state.students) {
      student.votedAt = null;
      student.voteId = null;
    }
  });
  res.json({ ok: true, count });
});

route('delete', '/api/admin/students', requireAdmin, async (req, res) => {
  if (req.body?.confirm !== 'ELIMINAR') {
    return fail(res, 400, 'CONFIRM_REQUIRED', 'Escribe ELIMINAR para confirmar.');
  }
  if (getState().votes.length > 0) {
    return fail(res, 409, 'HAS_VOTES', 'Hay votos registrados. Reinicia la votación antes de borrar el padrón.');
  }
  const count = getState().students.length;
  await commit((state) => {
    state.students = [];
  });
  res.json({ ok: true, count });
});

/* ── Importación de Excel ── */

const importCache = new Map();

function cleanupImports() {
  const limit = Date.now() - 15 * 60 * 1000;
  for (const [key, value] of importCache) if (value.createdAt < limit) importCache.delete(key);
}

route('post', '/api/admin/students/import/preview', requireAdmin, upload.single('file'), async (req, res) => {
  if (!req.file) return fail(res, 400, 'FILE_REQUIRED', 'Selecciona un archivo Excel o CSV.');
  cleanupImports();
  let parsed;
  try {
    parsed = parseStudentsWorkbook(req.file.buffer);
  } catch (error) {
    return fail(res, 400, 'INVALID_FILE', error.message);
  }
  const existing = new Set(getState().students.map((s) => s.docKey));
  const importId = newId();
  importCache.set(importId, { ...parsed, filename: req.file.originalname, createdAt: Date.now() });
  const alreadyExists = parsed.rows.filter((row) => existing.has(row.doc)).length;
  return res.json({
    ok: true,
    importId,
    filename: req.file.originalname,
    sheetName: parsed.sheetName,
    mapping: parsed.mapping,
    totalRows: parsed.totalRows,
    validCount: parsed.rows.length,
    errorCount: parsed.errors,
    duplicateCount: parsed.duplicates,
    alreadyExists,
    hasVotes: getState().votes.length > 0,
    issues: parsed.issues,
    issueCount: parsed.issueCount,
    sample: parsed.rows.slice(0, 8)
  });
});

route('post', '/api/admin/students/import/commit', requireAdmin, async (req, res) => {
  cleanupImports();
  const cached = importCache.get(req.body?.importId);
  if (!cached) return fail(res, 410, 'IMPORT_EXPIRED', 'La vista previa expiró. Vuelve a subir el archivo.');
  const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
  if (mode === 'replace' && getState().votes.length > 0) {
    return fail(res, 409, 'HAS_VOTES', 'No puedes reemplazar el padrón cuando ya hay votos registrados.');
  }
  let added = 0;
  let skipped = 0;
  await commit((state) => {
    if (mode === 'replace') {
      added = cached.rows.length;
      state.students = cached.rows.map((row) => ({
        id: newId(),
        doc: row.doc,
        docKey: row.doc,
        name: row.name,
        grade: row.grade,
        section: row.section,
        pin: row.pin,
        votedAt: null,
        voteId: null,
        createdAt: nowIso()
      }));
      return;
    }
    const existing = new Set(state.students.map((s) => s.docKey));
    for (const row of cached.rows) {
      if (existing.has(row.doc)) {
        skipped += 1;
        continue;
      }
      existing.add(row.doc);
      state.students.push({
        id: newId(),
        doc: row.doc,
        docKey: row.doc,
        name: row.name,
        grade: row.grade,
        section: row.section,
        pin: row.pin,
        votedAt: null,
        voteId: null,
        createdAt: nowIso()
      });
      added += 1;
    }
  });
  importCache.delete(req.body.importId);
  res.json({ ok: true, added, skipped, mode });
});

route('get', '/api/admin/students/template', requireAdmin, async (req, res) => {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="padron.csv"');
  res.send(buildTemplateCsv());
});

route('get', '/api/admin/students/export', requireAdmin, async (req, res) => {
  const buffer = buildStudentsExport(getState());
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="padron-electoral.xlsx"');
  res.send(buffer);
});

/* ── Listas ── */

route('get', '/api/admin/lists', requireAdmin, async (req, res) => {
  res.json({ ok: true, lists: getState().lists });
});

route('put', '/api/admin/lists/:id', requireAdmin, async (req, res) => {
  const state = getState();
  const list = state.lists.find((l) => l.id === req.params.id);
  if (!list) return fail(res, 404, 'NOT_FOUND', 'Lista no encontrada.');
  const name = String(req.body?.name || '').trim();
  if (!name) return fail(res, 400, 'NAME_REQUIRED', 'El nombre de la lista es obligatorio.');
  const color = /^#[0-9a-fA-F]{6}$/.test(String(req.body?.color)) ? req.body.color : list.color;
  const slogan = String(req.body?.slogan || '').trim().slice(0, 160);
  const symbolRaw = String(req.body?.symbol || '').trim().slice(0, 60);
  const symbol = symbolRaw.startsWith('data:image/') && symbolRaw.length <= 1_800_000 ? symbolRaw : '';
  const num = Number(req.body?.number);
  const number = Number.isInteger(num) && num >= 1 && num <= 99 ? num : null;
  const candidates = Array.isArray(req.body?.candidates)
    ? req.body.candidates
        .slice(0, 10)
        .map((c) => {
          const photoRaw = String(c?.photo || '');
          return {
            role: String(c?.role || '').trim().slice(0, 60),
            name: String(c?.name || '').trim().slice(0, 80),
            photo: photoRaw.startsWith('data:image/') && photoRaw.length <= 1_800_000 ? photoRaw : ''
          };
        })
        .filter((c) => c.role || c.name || c.photo)
    : list.candidates;
  await commit((s) => {
    const target = s.lists.find((l) => l.id === list.id);
    target.name = name.slice(0, 60);
    target.slogan = slogan;
    target.color = color;
    target.symbol = symbol;
    target.number = number;
    target.candidates = candidates;
  });
  res.json({ ok: true });
});

/* ── Resultados y exportaciones ── */

route('get', '/api/admin/results', requireAdmin, async (req, res) => {
  res.json({ ok: true, results: buildResults(getState()) });
});

route('get', '/api/admin/export/results.xlsx', requireAdmin, async (req, res) => {
  const buffer = buildResultsExport(buildResults(getState()));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="resultados-eleccion.xlsx"');
  res.send(buffer);
});

route('get', '/api/admin/export/results.csv', requireAdmin, async (req, res) => {
  const csv = buildResultsCsv(buildResults(getState()));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="resultados-eleccion.csv"');
  res.send(`\uFEFF${csv}`);
});

/* ── Elección ── */

route('post', '/api/admin/election/open', requireAdmin, async (req, res) => {
  const state = getState();
  if (state.election.status === 'open') return fail(res, 409, 'ALREADY_OPEN', 'La votación ya está abierta.');
  if (state.election.status === 'closed') {
    return fail(res, 409, 'USE_REOPEN', 'La elección está cerrada. Usa «Reabrir» si necesitas continuar.');
  }
  if (state.students.length === 0) {
    return fail(res, 400, 'NO_STUDENTS', 'Primero carga el padrón de estudiantes.');
  }
  if (state.lists.some((list) => !list.name.trim())) {
    return fail(res, 400, 'INVALID_LISTS', 'Todas las listas deben tener un nombre.');
  }
  await commit((s) => {
    s.election.status = 'open';
    s.election.openedAt = nowIso();
    s.election.closedAt = null;
  });
  res.json({ ok: true });
});

route('post', '/api/admin/election/close', requireAdmin, async (req, res) => {
  if (getState().election.status !== 'open') {
    return fail(res, 409, 'NOT_OPEN', 'La votación no está abierta.');
  }
  await commit((s) => {
    s.election.status = 'closed';
    s.election.closedAt = nowIso();
  });
  res.json({ ok: true });
});

route('post', '/api/admin/election/reopen', requireAdmin, async (req, res) => {
  if (getState().election.status !== 'closed') {
    return fail(res, 409, 'NOT_CLOSED', 'La elección no está cerrada.');
  }
  if (req.body?.confirm !== 'REABRIR') {
    return fail(res, 400, 'CONFIRM_REQUIRED', 'Escribe REABRIR para confirmar.');
  }
  await commit((s) => {
    s.election.status = 'open';
    s.election.closedAt = null;
  });
  res.json({ ok: true });
});

route('post', '/api/admin/election/reset', requireAdmin, async (req, res) => {
  if (req.body?.confirm !== 'REINICIAR') {
    return fail(res, 400, 'CONFIRM_REQUIRED', 'Escribe REINICIAR para confirmar.');
  }
  await commit((s) => {
    s.votes = [];
    for (const student of s.students) {
      student.votedAt = null;
      student.voteId = null;
    }
    s.election.status = 'setup';
    s.election.openedAt = null;
    s.election.closedAt = null;
  });
  res.json({ ok: true });
});

/* ── Configuración ── */

route('get', '/api/admin/settings', requireAdmin, async (req, res) => {
  const settings = getState().settings;
  res.json({
    ok: true,
    settings: {
      institutionName: settings.institutionName,
      electionName: settings.electionName,
      logo: settings.logo
    }
  });
});

route('put', '/api/admin/settings', requireAdmin, async (req, res) => {
  const institutionName = String(req.body?.institutionName ?? '').trim();
  const electionName = String(req.body?.electionName ?? '').trim();
  if (!institutionName || !electionName) {
    return fail(res, 400, 'FIELDS_REQUIRED', 'El nombre de la institución y de la elección son obligatorios.');
  }
  const logo = req.body?.logo ?? null;
  if (logo !== null && (typeof logo !== 'string' || !logo.startsWith('data:image/') || logo.length > 3_500_000)) {
    return fail(res, 400, 'INVALID_LOGO', 'El logo debe ser una imagen válida de menos de 2.5 MB.');
  }
  await commit((s) => {
    s.settings.institutionName = institutionName.slice(0, 120);
    s.settings.electionName = electionName.slice(0, 120);
    s.settings.logo = logo;
  });
  res.json({ ok: true });
});

route('put', '/api/admin/password', requireAdmin, async (req, res) => {
  const current = String(req.body?.currentPassword || '');
  const next = String(req.body?.newPassword || '');
  const admin = getState().settings.admin;
  if (!verifyPassword(current, admin.salt, admin.hash)) {
    return fail(res, 401, 'INVALID_PASSWORD', 'La contraseña actual no es correcta.');
  }
  if (next.length < 8) {
    return fail(res, 400, 'WEAK_PASSWORD', 'La nueva contraseña debe tener al menos 8 caracteres.');
  }
  const { salt, hash } = hashPassword(next);
  await commit((s) => {
    s.settings.admin = { salt, hash };
  });
  res.json({ ok: true });
});

/* ─────────────────────────────  ESTÁTICOS  ───────────────────────────── */

app.use('/api', (req, res) => fail(res, 404, 'NOT_FOUND', 'Ruta no encontrada.'));

if (fs.existsSync(DIST)) {
  app.use(express.static(DIST));
  route('get', '*', (req, res) => res.sendFile(path.join(DIST, 'index.html')));
}

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err?.type === 'entity.parse.failed') return fail(res, 400, 'BAD_JSON', 'El cuerpo de la solicitud no es JSON válido.');
  if (err?.type === 'entity.too.large') return fail(res, 413, 'TOO_LARGE', 'La imagen o archivo es demasiado grande.');
  if (err instanceof multer.MulterError) return fail(res, 400, 'UPLOAD_ERROR', `Error al subir el archivo: ${err.message}`);
  if (err?.message && /Formato no válido/.test(err.message)) return fail(res, 400, 'INVALID_FILE', err.message);
  console.error('[error]', err);
  return fail(res, 500, 'SERVER_ERROR', 'Ocurrió un error inesperado en el servidor.');
});

export default app;
