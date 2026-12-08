import XLSX from 'xlsx';

const HEADER_ALIASES = {
  doc: [
    'documento', 'dni', 'cedula', 'cedula de ciudadania', 'carnet', 'codigo',
    'codigo estudiante', 'codigo de estudiante', 'codigo estudiantil', 'id',
    'identificacion', 'numero documento', 'numero de documento', 'nro documento',
    'documento de identidad', 'dni del estudiante'
  ],
  name: [
    'nombre', 'nombres', 'nombre completo', 'nombres completos', 'estudiante',
    'alumno', 'alumna', 'nombres y apellidos', 'apellido y nombres', 'apellidos y nombres'
  ],
  lastname: ['apellidos', 'apellido', 'apellidos completos'],
  grade: ['grado', 'grado de estudio', 'ano', 'ano de estudio', 'anio', 'nivel', 'ano escolar'],
  section: ['seccion', 'salon', 'grupo', 'seccion grado', 'aula'],
  pin: ['pin', 'clave', 'contrasena', 'codigo personal', 'codigo de votacion', 'pin de votacion', 'clave de votacion']
};

const FIELD_ORDER = ['doc', 'name', 'lastname', 'grade', 'section', 'pin'];

/* Repara texto con doble codificación UTF-8 (típico de CSV exportados como "AARÃ“N").
   Solo actúa si detecta marcadores de mojibake; nunca toca texto correcto. */
export function repairMojibake(value) {
  let text = String(value ?? '').replace(/^\uFEFF/, '');
  for (let i = 0; i < 3; i += 1) {
    if (!/Ã|Â.|â€|ï»¿/.test(text)) break;
    let fixed;
    try {
      fixed = Buffer.from(text, 'latin1').toString('utf8').replace(/^\uFEFF/, '');
    } catch {
      break;
    }
    if (!fixed || fixed === text || fixed.includes('\uFFFD')) break;
    text = fixed;
  }
  return text;
}


const GRADE_WORDS = {
  primero: '1',
  segundo: '2',
  tercero: '3',
  cuarto: '4',
  quinto: '5',
  sexto: '6',
  septimo: '7',
  octavo: '8',
  noveno: '9',
  decimo: '10',
  onceavo: '11'
};

/* "PRIMERO" → "1", "5°" → "5", "3" → "3". Lo desconocido se conserva tal cual. */
export function normalizeGrade(value) {
  const raw = cleanText(value);
  if (!raw) return '';
  const folded = raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/°|º/g, '')
    .trim();
  if (GRADE_WORDS[folded]) return GRADE_WORDS[folded];
  const digits = folded.match(/\d+/);
  if (digits && /^[\d\s.-]+$/.test(folded)) return digits[0];
  return raw;
}

/* "AARÓN JIREH TAPULLIMA" → "Aarón Jireh Tapullima" */
export function formatStudentName(value) {
  const clean = cleanText(value);
  if (!clean) return '';
  return clean
    .toLocaleLowerCase('es-PE')
    .split(' ')
    .map((word) => (word ? word.charAt(0).toLocaleUpperCase('es-PE') + word.slice(1) : word))
    .join(' ');
}

function normalizeHeader(value) {
  return repairMojibake(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function detectMapping(headerRow) {
  const mapping = {};
  const labels = {};
  headerRow.forEach((header, index) => {
    const normalized = normalizeHeader(header);
    if (!normalized) return;
    for (const field of FIELD_ORDER) {
      if (mapping[field] !== undefined) continue;
      if (HEADER_ALIASES[field].includes(normalized)) {
        mapping[field] = index;
        labels[field] = repairMojibake(header).trim();
        break;
      }
    }
  });
  return { mapping, labels };
}

function cleanText(value) {
  return repairMojibake(value).replace(/\s+/g, ' ').trim();
}

function normalizeDoc(value) {
  return repairMojibake(value)
    .trim()
    .replace(/\.0+$/, '')
    .replace(/\s+/g, '')
    .toUpperCase();
}

export function parseStudentsWorkbook(buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error('El archivo no contiene hojas de cálculo.');
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false, blankrows: false });
  if (!matrix.length) throw new Error('La hoja de cálculo está vacía.');

  let headerIndex = 0;
  let best = { mapping: {}, labels: {} };
  let bestCount = 0;
  for (let i = 0; i < Math.min(matrix.length, 20); i += 1) {
    const candidate = detectMapping(matrix[i] || []);
    const count = Object.keys(candidate.mapping).length;
    if (count > bestCount) {
      bestCount = count;
      best = candidate;
      headerIndex = i;
    }
  }

  if (best.mapping.doc === undefined || best.mapping.name === undefined) {
    throw new Error(
      'No se encontraron las columnas de Documento y Nombre. Verifica los encabezados o usa la plantilla oficial.'
    );
  }

  const rows = [];
  const issues = [];
  const seen = new Set();
  let totalRows = 0;
  let duplicates = 0;
  let errors = 0;

  for (let i = headerIndex + 1; i < matrix.length; i += 1) {
    const raw = matrix[i] || [];
    if (raw.every((cell) => String(cell ?? '').trim() === '')) continue;
    totalRows += 1;
    const excelRow = i + 1;
    const doc = normalizeDoc(raw[best.mapping.doc]);
    let name = cleanText(raw[best.mapping.name]);
    const lastname = best.mapping.lastname !== undefined ? cleanText(raw[best.mapping.lastname]) : '';
    if (lastname) name = name ? `${name} ${lastname}` : lastname;
    name = formatStudentName(name);
    const grade = best.mapping.grade !== undefined ? normalizeGrade(raw[best.mapping.grade]) : '';
    const section =
      best.mapping.section !== undefined ? cleanText(raw[best.mapping.section]).toUpperCase() : '';
    const pin = best.mapping.pin !== undefined ? cleanText(raw[best.mapping.pin]) : '';

    if (!doc) {
      errors += 1;
      issues.push({ row: excelRow, type: 'error', message: 'Fila sin número de documento.' });
      continue;
    }
    if (!name) {
      errors += 1;
      issues.push({ row: excelRow, type: 'error', message: `Fila con documento ${doc} sin nombre.` });
      continue;
    }
    if (seen.has(doc)) {
      duplicates += 1;
      issues.push({ row: excelRow, type: 'warning', message: `Documento ${doc} duplicado en el archivo (se omite).` });
      continue;
    }
    seen.add(doc);
    rows.push({ doc, name, grade, section, pin });
  }

  return {
    rows,
    issues: issues.slice(0, 80),
    issueCount: issues.length,
    totalRows,
    duplicates,
    errors,
    mapping: best.labels,
    sheetName
  };
}

/* Plantilla oficial en el FORMATO DEL COLEGIO: dni,nombre,grado,seccion (CSV con BOM para Excel). */
export function buildTemplateCsv() {
  const lines = [
    'dni,nombre,grado,seccion',
    '91628725,AARON JIREH TAPULLIMA MARTINEZ,PRIMERO,B',
    '90777114,ABNER GAEL MARINA PAREDES,SEGUNDO,A',
    '12456789,NOMBRE APELLIDO ALUMNO,QUINTO,C'
  ];
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function buildTemplateWorkbook() {
  const data = [
    ['dni', 'nombre', 'grado', 'seccion'],
    ['91628725', 'AARON JIREH TAPULLIMA MARTINEZ', 'PRIMERO', 'B'],
    ['90777114', 'ABNER GAEL MARINA PAREDES', 'SEGUNDO', 'A']
  ];
  const sheet = XLSX.utils.aoa_to_sheet(data);
  sheet['!cols'] = [{ wch: 14 }, { wch: 38 }, { wch: 12 }, { wch: 10 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Estudiantes');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
}

export function buildStudentsExport(state) {
  const votesById = new Map(state.votes.map((vote) => [vote.id, vote]));
  const students = [...state.students].sort(
    (a, b) => a.grade.localeCompare(b.grade, 'es', { numeric: true }) || a.name.localeCompare(b.name, 'es')
  );
  const data = [
    ['DOCUMENTO', 'NOMBRE', 'GRADO', 'SECCION', 'ESTADO', 'FECHA DE VOTO', 'COMPROBANTE'],
    ...students.map((student) => {
      const vote = student.voteId ? votesById.get(student.voteId) : null;
      return [
        student.doc,
        student.name,
        student.grade,
        student.section,
        student.votedAt ? 'Votó' : 'Pendiente',
        formatDateTime(student.votedAt),
        vote?.receipt || ''
      ];
    })
  ];
  const sheet = XLSX.utils.aoa_to_sheet(data);
  sheet['!cols'] = [{ wch: 16 }, { wch: 38 }, { wch: 9 }, { wch: 9 }, { wch: 11 }, { wch: 20 }, { wch: 16 }];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Padrón electoral');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

export function buildResultsExport(results) {
  const workbook = XLSX.utils.book_new();

  const summary = [
    ['INSTITUCIÓN', results.institutionName],
    ['ELECCIÓN', results.electionName],
    ['ESTADO', results.status === 'closed' ? 'FINALIZADA' : 'EN CURSO'],
    ['APERTURA', formatDateTime(results.openedAt)],
    ['CIERRE', formatDateTime(results.closedAt)],
    ['GENERADO', formatDateTime(results.generatedAt)],
    [],
    ['PADRÓN HABILITADO', results.totalStudents],
    ['VOTOS EMITIDOS', results.totalVotes],
    ['PENDIENTES', results.remaining],
    ['PARTICIPACIÓN', `${results.participation}%`],
    [],
    ['PUESTO', 'LISTA', 'VOTOS', 'PORCENTAJE'],
    ...results.lists.map((list) => [list.rank, list.name, list.votes, `${list.pct}%`]),
    [],
    ['GANADOR', results.lists.filter((l) => results.winnerIds.includes(l.id)).map((l) => l.name).join(' / ')]
  ];
  const summarySheet = XLSX.utils.aoa_to_sheet(summary);
  summarySheet['!cols'] = [{ wch: 24 }, { wch: 44 }, { wch: 10 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Resumen');

  const gradeData = [
    ['GRADO', 'HABILITADOS', 'VOTARON', 'PENDIENTES', 'PARTICIPACIÓN'],
    ...results.byGrade.map((g) => [g.grade, g.total, g.voted, g.total - g.voted, `${g.pct}%`])
  ];
  const gradeSheet = XLSX.utils.aoa_to_sheet(gradeData);
  gradeSheet['!cols'] = [{ wch: 16 }, { wch: 13 }, { wch: 11 }, { wch: 12 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(workbook, gradeSheet, 'Participación por grado');

  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function buildResultsCsv(results) {
  const lines = [
    ['INSTITUCIÓN', results.institutionName],
    ['ELECCIÓN', results.electionName],
    ['ESTADO', results.status === 'closed' ? 'FINALIZADA' : 'EN CURSO'],
    ['CIERRE', formatDateTime(results.closedAt)],
    ['PADRÓN', results.totalStudents],
    ['VOTOS', results.totalVotes],
    ['PARTICIPACIÓN', `${results.participation}%`],
    [],
    ['PUESTO', 'LISTA', 'VOTOS', 'PORCENTAJE'],
    ...results.lists.map((list) => [list.rank, list.name, list.votes, `${list.pct}%`])
  ];
  return lines.map((line) => line.map(csvCell).join(',')).join('\n');
}
