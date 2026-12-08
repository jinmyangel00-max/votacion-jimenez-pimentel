import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL || '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export const hasSupabaseConfig = Boolean(URL && SERVICE_KEY);

let client = null;
export function getSupabaseClient() {
  if (!hasSupabaseConfig) return null;
  if (!client) {
    client = createClient(URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
  }
  return client;
}

async function fetchAllRows(table, columns, orderColumn) {
  const supabase = getSupabaseClient();
  const rows = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    let query = supabase.from(table).select(columns).range(from, from + pageSize - 1);
    if (orderColumn) query = query.order(orderColumn, { ascending: true });
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}

function settingsRowToState(row) {
  return {
    institutionName: row.institution_name,
    electionName: row.election_name,
    logo: row.logo || null,
    admin: { salt: row.admin_salt, hash: row.admin_hash }
  };
}

function stateToSettingsRow(settings, election) {
  return {
    id: 1,
    institution_name: settings.institutionName,
    election_name: settings.electionName,
    logo: settings.logo || null,
    admin_salt: settings.admin.salt,
    admin_hash: settings.admin.hash,
    status: election.status,
    opened_at: election.openedAt || null,
    closed_at: election.closedAt || null,
    updated_at: new Date().toISOString()
  };
}

/* Carga todo el estado desde Supabase (null si aún no hay fila de settings). */
export async function loadStateFromSupabase() {
  const supabase = getSupabaseClient();
  const { data: settingsRow, error } = await supabase
    .from('settings')
    .select('*')
    .eq('id', 1)
    .maybeSingle();
  if (error) throw error;
  if (!settingsRow) return null;

  const [lists, students, votes] = await Promise.all([
    fetchAllRows('lists', '*', 'sort'),
    fetchAllRows('students', '*', 'created_at'),
    fetchAllRows('votes', '*', 'at')
  ]);

  return {
    version: 1,
    createdAt: settingsRow.created_at || new Date().toISOString(),
    settings: settingsRowToState(settingsRow),
    election: {
      status: settingsRow.status,
      openedAt: settingsRow.opened_at,
      closedAt: settingsRow.closed_at
    },
    lists: lists.map((row, index) => ({
      id: row.id,
      name: row.name,
      slogan: row.slogan || '',
      color: row.color,
      candidates: row.candidates || [],
      sort: row.sort ?? index
    })),
    students: students.map((row) => ({
      id: row.id,
      doc: row.doc,
      docKey: row.doc_key,
      name: row.name,
      grade: row.grade || '',
      section: row.section || '',
      pin: row.pin || '',
      votedAt: row.voted_at,
      voteId: row.vote_id,
      createdAt: row.created_at
    })),
    votes: votes.map((row) => ({
      id: row.id,
      studentId: row.student_id,
      listId: row.list_id,
      at: row.at,
      receipt: row.receipt
    }))
  };
}

function sameJson(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

async function upsertInChunks(table, rows, options) {
  const supabase = getSupabaseClient();
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const { error } = await supabase.from(table).upsert(chunk, options);
    if (error) throw error;
  }
}

async function deleteByIds(table, ids) {
  if (!ids.length) return;
  const supabase = getSupabaseClient();
  for (let i = 0; i < ids.length; i += 500) {
    const { error } = await supabase.from(table).delete().in('id', ids.slice(i, i + 500));
    if (error) throw error;
  }
}

/* Escribe en Supabase solo las filas que cambiaron entre `before` y `after`. */
export async function syncStateToSupabase(before, after) {
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error('Supabase no está configurado.');

  // Settings + elección (fila única)
  const settingsAfter = stateToSettingsRow(after.settings, after.election);
  const settingsBefore = before ? stateToSettingsRow(before.settings, before.election) : null;
  if (!before || !sameJson({ ...settingsBefore, updated_at: undefined }, { ...settingsAfter, updated_at: undefined })) {
    const { error } = await supabase.from('settings').upsert(settingsAfter, { onConflict: 'id' });
    if (error) throw error;
  }

  // Listas
  const beforeLists = new Map((before?.lists || []).map((l) => [l.id, l]));
  const listRows = [];
  after.lists.forEach((list, index) => {
    const row = {
      id: list.id,
      name: list.name,
      slogan: list.slogan || '',
      color: list.color,
      candidates: list.candidates || [],
      sort: list.sort ?? index
    };
    const prev = beforeLists.get(list.id);
    if (!prev || !sameJson(prev, { ...list, sort: list.sort ?? index })) listRows.push(row);
  });
  await upsertInChunks('lists', listRows, { onConflict: 'id' });
  const removedLists = (before?.lists || []).filter((l) => !after.lists.some((x) => x.id === l.id)).map((l) => l.id);
  await deleteByIds('lists', removedLists);

  // Estudiantes
  const beforeStudents = new Map((before?.students || []).map((s) => [s.id, s]));
  const studentRows = [];
  for (const student of after.students) {
    const prev = beforeStudents.get(student.id);
    if (prev && sameJson(prev, student)) continue;
    studentRows.push({
      id: student.id,
      doc: student.doc,
      doc_key: student.docKey,
      name: student.name,
      grade: student.grade || '',
      section: student.section || '',
      pin: student.pin || '',
      voted_at: student.votedAt || null,
      vote_id: student.voteId || null,
      created_at: student.createdAt || new Date().toISOString()
    });
  }
  // Borrar ANTES de insertar: un padrón nuevo puede reusar DNIs ya ocupados por filas viejas.
  const removedStudents = (before?.students || []).filter((s) => !after.students.some((x) => x.id === s.id)).map((s) => s.id);
  await deleteByIds('students', removedStudents);
  await upsertInChunks('students', studentRows, { onConflict: 'id' });

  // Votos
  const beforeVotes = new Map((before?.votes || []).map((v) => [v.id, v]));
  const voteRows = [];
  for (const vote of after.votes) {
    if (beforeVotes.has(vote.id)) continue;
    voteRows.push({
      id: vote.id,
      student_id: vote.studentId,
      list_id: vote.listId,
      at: vote.at,
      receipt: vote.receipt
    });
  }
  // Votos: borrar primero (reset) e insertar después (voto nuevo).
  const removedVotes = (before?.votes || []).filter((v) => !after.votes.some((x) => x.id === v.id)).map((v) => v.id);
  await deleteByIds('votes', removedVotes);
  await upsertInChunks('votes', voteRows, { onConflict: 'id' });
}

export function isUniqueViolation(error) {
  return Boolean(error && (error.code === '23505' || /duplicate key|unique/i.test(String(error.message || ''))));
}
