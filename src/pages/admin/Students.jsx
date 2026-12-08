import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock3,
  Download,
  FileSpreadsheet,
  Info,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  UserCheck,
  Users
} from 'lucide-react';
import { api, formatDateTime, formatNumber, gradeText, initials, uploadFile } from '../../api.js';
import { useLiveVersion } from '../../live.jsx';
import { useToast } from '../../components/Toast.jsx';
import Modal from '../../components/Modal.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import Notice from '../../components/Notice.jsx';
import Spinner from '../../components/Spinner.jsx';

function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function SortIcon({ field, sort, dir }) {
  if (sort !== field) return <ArrowUpDown size={12} />;
  return dir === 'asc' ? <ArrowUp size={12} /> : <ArrowDown size={12} />;
}

function StudentModal({ open, student, onClose, onSaved }) {
  const [form, setForm] = useState({ doc: '', name: '', grade: '', section: '', pin: '' });
  const [updatePin, setUpdatePin] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({
      doc: student?.doc || '',
      name: student?.name || '',
      grade: student?.grade || '',
      section: student?.section || '',
      pin: ''
    });
    setUpdatePin(false);
    setError('');
  }, [open, student]);

  function set(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = { ...form };
      if (student && !updatePin) delete payload.pin;
      if (student) await api(`/admin/students/${student.id}`, { method: 'PUT', body: payload });
      else await api('/admin/students', { method: 'POST', body: payload });
      onSaved(student ? 'Estudiante actualizado' : 'Estudiante agregado');
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={student ? 'Editar estudiante' : 'Agregar estudiante'}
      subtitle={student ? 'Actualiza los datos del padrón.' : 'Registra un estudiante manualmente.'}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button type="submit" form="student-form" className="btn btn-primary" disabled={busy}>
            {busy ? <Spinner size={16} /> : null} Guardar
          </button>
        </>
      }
    >
      <form id="student-form" className="form-stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="student-doc">Documento *</label>
          <input
            id="student-doc"
            className="input"
            value={form.doc}
            onChange={(event) => set('doc', event.target.value)}
            placeholder="DNI o código del estudiante"
            autoFocus
          />
        </div>
        <div className="field">
          <label htmlFor="student-name">Nombre completo *</label>
          <input
            id="student-name"
            className="input"
            value={form.name}
            onChange={(event) => set('name', event.target.value)}
            placeholder="Nombres y apellidos"
          />
        </div>
        <div className="form-row">
          <div className="field">
            <label htmlFor="student-grade">Grado</label>
            <input
              id="student-grade"
              className="input"
              value={form.grade}
              onChange={(event) => set('grade', event.target.value)}
              placeholder="Ej. 4"
            />
          </div>
          <div className="field">
            <label htmlFor="student-section">Sección</label>
            <input
              id="student-section"
              className="input"
              value={form.section}
              onChange={(event) => set('section', event.target.value)}
              placeholder="Ej. B"
            />
          </div>
        </div>
        {student && (
          <label className="check-row">
            <input type="checkbox" checked={updatePin} onChange={(event) => setUpdatePin(event.target.checked)} />
            Actualizar PIN de votación
          </label>
        )}
        {(!student || updatePin) && (
          <div className="field">
            <label htmlFor="student-pin">PIN de votación (opcional)</label>
            <input
              id="student-pin"
              className="input"
              value={form.pin}
              onChange={(event) => set('pin', event.target.value)}
              placeholder="Si lo defines, se pedirá al votar"
              maxLength={12}
            />
            <small className="muted">Déjalo vacío para que el estudiante vote solo con su documento.</small>
          </div>
        )}
        {error && <Notice tone="error">{error}</Notice>}
      </form>
    </Modal>
  );
}

function ImportModal({ open, onClose, onImported }) {
  const [preview, setPreview] = useState(null);
  const [fileName, setFileName] = useState('');
  const [mode, setMode] = useState('merge');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setPreview(null);
    setFileName('');
    setError('');
    setBusy(false);
    setDragging(false);
  }, [open]);

  /* Si ya hay estudiantes cargados, el modo por defecto es REEMPLAZAR (subir otro padrón). */
  useEffect(() => {
    if (preview) setMode(preview.alreadyExists > 0 && !preview.hasVotes ? 'replace' : 'merge');
  }, [preview]);

  async function handleFile(file) {
    if (!file) return;
    setFileName(file.name);
    setBusy(true);
    setError('');
    setPreview(null);
    try {
      const data = await uploadFile('/admin/students/import/preview', file);
      setPreview(data);
    } catch (err) {
      setError(err.message);
      setFileName('');
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!preview) return;
    setBusy(true);
    setError('');
    try {
      const data = await api('/admin/students/import/commit', {
        method: 'POST',
        body: { importId: preview.importId, mode }
      });
      onImported(data);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const mappingLabels = preview
    ? [
        ['Documento', preview.mapping.doc],
        ['Nombre', preview.mapping.name],
        ['Grado', preview.mapping.grade],
        ['Sección', preview.mapping.section],
        ['PIN', preview.mapping.pin]
      ].filter(([, value]) => value)
    : [];

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title="Subir padrón de estudiantes"
      subtitle="Formato del colegio: dni, nombre, grado, seccion (.csv o Excel). Revisa la vista previa antes de confirmar."
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={commit}
            disabled={!preview || preview.validCount === 0 || busy || (mode === 'replace' && preview.hasVotes)}
          >
            {busy ? <Spinner size={16} /> : <Upload size={16} />}
            {preview ? `Importar ${formatNumber(preview.validCount)} estudiantes` : 'Importar'}
          </button>
        </>
      }
    >
      <div className="form-stack">
        {!preview && (
          <>
            <label
              className={`dropzone ${dragging ? 'is-dragging' : ''}`}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                handleFile(event.dataTransfer.files?.[0]);
              }}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                hidden
                onChange={(event) => handleFile(event.target.files?.[0])}
              />
              {busy ? <Spinner size={26} /> : <FileSpreadsheet size={30} />}
              <strong>{busy ? 'Leyendo archivo…' : 'Arrastra tu padrón aquí (CSV)'}</strong>
              <span>o haz clic para buscar el archivo · dni,nombre,grado,seccion</span>
            </label>
            <div className="import-help">
              <Info size={16} />
              <div>
                <span>
                  Formato aceptado: <strong>dni, nombre, grado, seccion</strong> (el grado puede venir en palabras
                  —PRIMERO, SEGUNDO…— o en números). Las columnas extra (ha_votado, creado_en) se ignoran y todos
                  los estudiantes ingresan como pendientes de votar.
                </span>
                <a className="link" href="/api/admin/students/template">
                  <Download size={14} /> Descargar plantilla de ejemplo
                </a>
              </div>
            </div>
          </>
        )}

        {preview && (
          <>
            <div className="import-file">
              <FileSpreadsheet size={18} />
              <div>
                <strong>{fileName}</strong>
                <span>
                  Hoja «{preview.sheetName}» · {formatNumber(preview.totalRows)} filas leídas
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setPreview(null);
                  setFileName('');
                  if (inputRef.current) inputRef.current.value = '';
                }}
              >
                Cambiar archivo
              </button>
            </div>

            <div className="import-stats">
              <div className="import-stat import-stat-success">
                <strong>{formatNumber(preview.validCount)}</strong>
                <span>Válidos</span>
              </div>
              <div className="import-stat import-stat-warning">
                <strong>{formatNumber(preview.duplicateCount)}</strong>
                <span>Duplicados</span>
              </div>
              <div className="import-stat import-stat-danger">
                <strong>{formatNumber(preview.errorCount)}</strong>
                <span>Con errores</span>
              </div>
              <div className="import-stat">
                <strong>{formatNumber(preview.alreadyExists)}</strong>
                <span>Ya existen</span>
              </div>
            </div>

            {mappingLabels.length > 0 && (
              <div className="mapping-row">
                <span className="mapping-label">Columnas detectadas:</span>
                {mappingLabels.map(([field, header]) => (
                  <span key={field} className="mapping-chip">
                    <em>{field}</em> ← {header}
                  </span>
                ))}
              </div>
            )}

            {preview.issues.length > 0 && (
              <details className="issues">
                <summary>
                  <AlertTriangle size={15} /> {formatNumber(preview.issueCount)} observaciones en el archivo
                </summary>
                <ul>
                  {preview.issues.map((issue, index) => (
                    <li key={index} className={issue.type === 'error' ? 'is-error' : ''}>
                      <span>Fila {issue.row}</span> {issue.message}
                    </li>
                  ))}
                </ul>
                {preview.issueCount > preview.issues.length && <p className="muted small">Se muestran las primeras observaciones.</p>}
              </details>
            )}

            {preview.sample.length > 0 && (
              <div className="table-wrap import-sample">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Documento</th>
                      <th>Nombre</th>
                      <th>Grado</th>
                      <th>Sección</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.sample.map((row, index) => (
                      <tr key={`${row.doc}-${index}`}>
                        <td className="mono">{row.doc}</td>
                        <td>{row.name}</td>
                        <td>{row.grade || '—'}</td>
                        <td>{row.section || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {preview.validCount > preview.sample.length && (
                  <p className="muted small" style={{ padding: '10px 16px' }}>
                    y {formatNumber(preview.validCount - preview.sample.length)} estudiantes más…
                  </p>
                )}
              </div>
            )}

            <div className="radio-stack">
              <label className={`radio-card ${mode === 'merge' ? 'is-checked' : ''}`}>
                <input type="radio" name="import-mode" checked={mode === 'merge'} onChange={() => setMode('merge')} />
                <div>
                  <strong>Agregar nuevos</strong>
                  <span>Conserva el padrón actual. Se omitirán documentos ya registrados.</span>
                </div>
              </label>
              <label className={`radio-card ${mode === 'replace' ? 'is-checked' : ''} ${preview.hasVotes ? 'is-disabled' : ''}`}>
                <input
                  type="radio"
                  name="import-mode"
                  checked={mode === 'replace'}
                  disabled={preview.hasVotes}
                  onChange={() => setMode('replace')}
                />
                <div>
                  <strong>Reemplazar todo el padrón</strong>
                  <span>
                    {preview.hasVotes
                      ? 'No disponible: ya hay votos registrados en esta elección.'
                      : 'Borra los estudiantes actuales y carga únicamente este archivo.'}
                  </span>
                </div>
              </label>
            </div>
          </>
        )}

        {error && <Notice tone="error">{error}</Notice>}
      </div>
    </Modal>
  );
}

export default function Students() {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounced(query);
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [sort, setSort] = useState('name');
  const [dir, setDir] = useState('asc');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editor, setEditor] = useState({ open: false, student: null });
  const [importOpen, setImportOpen] = useState(false);
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [resetTarget, setResetTarget] = useState(null);
  const [busyAction, setBusyAction] = useState(false);
  const liveVersion = useLiveVersion();
  const toast = useToast();

  useEffect(() => {
    setPage(1);
  }, [debouncedQuery, status, pageSize]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const params = new URLSearchParams({
      q: debouncedQuery,
      status,
      page: String(page),
      pageSize: String(pageSize),
      sort,
      dir
    });
    api(`/admin/students?${params.toString()}`)
      .then((result) => {
        if (!alive) return;
        setData(result);
        setError('');
      })
      .catch((err) => {
        if (alive) setError(err.message);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [debouncedQuery, status, page, pageSize, sort, dir, liveVersion]);

  function toggleSort(field) {
    if (sort === field) setDir((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSort(field);
      setDir('asc');
    }
    setPage(1);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusyAction(true);
    try {
      await api(`/admin/students/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Estudiante eliminado', `${deleteTarget.name} ya no forma parte del padrón.`);
      setDeleteTarget(null);
    } catch (err) {
      toast.error('No se pudo eliminar', err.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function confirmReset() {
    if (!resetTarget) return;
    setBusyAction(true);
    try {
      await api(`/admin/students/${resetTarget.id}/reset-vote`, { method: 'POST' });
      toast.success('Voto reiniciado', `${resetTarget.name} podrá votar nuevamente.`);
      setResetTarget(null);
    } catch (err) {
      toast.error('No se pudo reiniciar el voto', err.message);
    } finally {
      setBusyAction(false);
    }
  }

  async function confirmDeleteAll() {
    setBusyAction(true);
    try {
      const result = await api('/admin/students', { method: 'DELETE', body: { confirm: 'ELIMINAR' } });
      toast.success('Padrón borrado', `${formatNumber(result.count)} estudiantes eliminados. Sube el padrón nuevo cuando quieras.`);
      setDeleteAllOpen(false);
      setPage(1);
    } catch (err) {
      toast.error('No se pudo borrar el padrón', err.message);
    } finally {
      setBusyAction(false);
    }
  }

  function handleImported(result) {
    toast.success(
      'Importación completada',
      `${formatNumber(result.added)} estudiantes agregados${result.skipped ? `, ${formatNumber(result.skipped)} omitidos` : ''}.`
    );
    setPage(1);
  }

  const start = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const end = data ? Math.min(data.total, data.page * data.pageSize) : 0;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Padrón electoral</p>
          <h1>Estudiantes</h1>
          <p className="page-sub">Gestiona los estudiantes habilitados para votar.</p>
        </div>
        <div className="head-actions">
          <a className="btn btn-secondary btn-sm" href="/api/admin/students/export">
            <Download size={15} /> Exportar
          </a>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setImportOpen(true)}>
            <Upload size={15} /> Subir padrón
          </button>
          <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleteAllOpen(true)}>
            <Trash2 size={15} /> Borrar padrón
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setEditor({ open: true, student: null })}>
            <Plus size={15} /> Agregar
          </button>
        </div>
      </div>

      <div className="card table-card">
        <div className="table-toolbar">
          <div className="search-box">
            <Search size={16} />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por nombre, documento o grado…"
              aria-label="Buscar estudiantes"
            />
          </div>
          <div className="segmented" role="tablist" aria-label="Filtrar por estado">
            {[
              ['all', 'Todos'],
              ['voted', 'Votaron'],
              ['pending', 'Pendientes']
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={status === value ? 'is-active' : ''}
                onClick={() => setStatus(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="toolbar-meta">
            {loading && <Spinner size={14} />}
            {data && <span>{formatNumber(data.total)} estudiantes</span>}
          </div>
        </div>

        {error && (
          <div style={{ padding: '0 20px 16px' }}>
            <Notice tone="error">{error}</Notice>
          </div>
        )}

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>
                  <button type="button" className="th-sort" onClick={() => toggleSort('name')}>
                    Estudiante <SortIcon field="name" sort={sort} dir={dir} />
                  </button>
                </th>
                <th className="hide-sm">
                  <button type="button" className="th-sort" onClick={() => toggleSort('doc')}>
                    Documento <SortIcon field="doc" sort={sort} dir={dir} />
                  </button>
                </th>
                <th>
                  <button type="button" className="th-sort" onClick={() => toggleSort('grade')}>
                    Grado <SortIcon field="grade" sort={sort} dir={dir} />
                  </button>
                </th>
                <th>Estado</th>
                <th className="hide-md">
                  <button type="button" className="th-sort" onClick={() => toggleSort('votedAt')}>
                    Hora de voto <SortIcon field="votedAt" sort={sort} dir={dir} />
                  </button>
                </th>
                <th className="th-actions">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((student) => (
                <tr key={student.id}>
                  <td>
                    <div className="person-cell">
                      <span className="avatar">{initials(student.name)}</span>
                      <div>
                        <strong>{student.name}</strong>
                        <span className="muted small">{student.hasPin ? 'Con PIN' : 'Sin PIN'}</span>
                      </div>
                    </div>
                  </td>
                  <td className="hide-sm mono">{student.doc}</td>
                  <td>
                    <span className="badge badge-neutral">{gradeText(student)}</span>
                  </td>
                  <td>
                    {student.votedAt ? (
                      <span className="badge badge-success">
                        <CheckCircle2 size={12} /> Votó
                      </span>
                    ) : (
                      <span className="badge badge-warning">
                        <Clock3 size={12} /> Pendiente
                      </span>
                    )}
                  </td>
                  <td className="hide-md muted small">{student.votedAt ? formatDateTime(student.votedAt) : '—'}</td>
                  <td className="row-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      title="Editar"
                      onClick={() => setEditor({ open: true, student })}
                    >
                      <Pencil size={15} />
                    </button>
                    {student.votedAt && (
                      <button
                        type="button"
                        className="icon-btn"
                        title="Reiniciar voto"
                        onClick={() => setResetTarget(student)}
                      >
                        <RotateCcw size={15} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn danger"
                      title={student.votedAt ? 'Reinicia su voto antes de eliminar' : 'Eliminar'}
                      disabled={Boolean(student.votedAt)}
                      onClick={() => setDeleteTarget(student)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {data && data.items.length === 0 && !loading && (
            <div className="empty-state">
              {status === 'all' && !debouncedQuery ? <Users size={26} /> : <Search size={26} />}
              <strong>No se encontraron estudiantes</strong>
              <span>
                {status === 'all' && !debouncedQuery
                  ? 'Importa el padrón desde Excel o agrega estudiantes manualmente.'
                  : 'Prueba con otra búsqueda o cambia el filtro.'}
              </span>
            </div>
          )}
        </div>

        <div className="table-foot">
          <span className="muted small">
            {data ? `Mostrando ${formatNumber(start)}–${formatNumber(end)} de ${formatNumber(data.total)}` : ' '}
          </span>
          <div className="pager">
            <button type="button" className="icon-btn" onClick={() => setPage(1)} disabled={!data || page <= 1} title="Primera página">
              <ChevronsLeft size={16} />
            </button>
            <button type="button" className="icon-btn" onClick={() => setPage((value) => value - 1)} disabled={!data || page <= 1} title="Anterior">
              <ChevronLeft size={16} />
            </button>
            <span className="pager-label">
              Página {data?.page || 1} de {data?.pages || 1}
            </span>
            <button type="button" className="icon-btn" onClick={() => setPage((value) => value + 1)} disabled={!data || page >= data.pages} title="Siguiente">
              <ChevronRight size={16} />
            </button>
            <button type="button" className="icon-btn" onClick={() => setPage(data.pages)} disabled={!data || page >= data.pages} title="Última página">
              <ChevronsRight size={16} />
            </button>
          </div>
          <label className="page-size">
            Filas
            <select className="select select-sm" value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))}>
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
        </div>
      </div>

      <StudentModal
        open={editor.open}
        student={editor.student}
        onClose={() => setEditor({ open: false, student: null })}
        onSaved={(message) => toast.success(message)}
      />

      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} onImported={handleImported} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Eliminar estudiante"
        confirmLabel="Eliminar"
        tone="danger"
        busy={busyAction}
      >
        <p>
          ¿Eliminar a <strong>{deleteTarget?.name}</strong> del padrón? Esta acción no se puede deshacer.
        </p>
      </ConfirmDialog>

      <ConfirmDialog
        open={deleteAllOpen}
        onClose={() => setDeleteAllOpen(false)}
        onConfirm={confirmDeleteAll}
        title="Borrar todo el padrón"
        confirmLabel="Borrar padrón"
        tone="danger"
        requireText="ELIMINAR"
        busy={busyAction}
      >
        <p>
          Se eliminarán <strong>todos los estudiantes</strong> del padrón actual. Podrás subir un padrón nuevo
          inmediatamente después con «Subir padrón».
        </p>
        <Notice tone="warning">
          Si ya hay votos registrados, el sistema no permitirá borrar el padrón: primero reinicia la votación
          desde Configuración → Zona de riesgo.
        </Notice>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        onConfirm={confirmReset}
        title="Reiniciar voto"
        confirmLabel="Reiniciar voto"
        tone="danger"
        busy={busyAction}
      >
        <p>
          Se anulará el voto de <strong>{resetTarget?.name}</strong> y su lista perderá ese voto en el conteo.
          El estudiante podrá volver a votar.
        </p>
      </ConfirmDialog>
    </>
  );
}
