import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Copy,
  Database,
  ExternalLink,
  KeyRound,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  Users
} from 'lucide-react';
import { api } from '../../api.js';
import { useToast } from '../../components/Toast.jsx';
import InstitutionLogo from '../../components/InstitutionLogo.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import Notice from '../../components/Notice.jsx';
import Spinner from '../../components/Spinner.jsx';

function fileToLogo(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('El archivo debe ser una imagen.'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('La imagen supera los 5 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const max = 480;
        const scale = Math.min(1, max / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        const isPng = file.type === 'image/png';
        resolve(canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.92));
      };
      image.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      image.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
}

export default function SettingsPage() {
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState({ institutionName: '', electionName: '', logo: null });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [password, setPassword] = useState({ current: '', next: '', confirm: '' });
  const [savingPassword, setSavingPassword] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useEffect(() => {
    let alive = true;
    api('/admin/settings')
      .then((data) => {
        if (!alive) return;
        setSettings(data.settings);
        setForm({
          institutionName: data.settings.institutionName,
          electionName: data.settings.electionName,
          logo: data.settings.logo
        });
      })
      .catch((err) => toast.error('No se pudo cargar la configuración', err.message))
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [toast]);

  async function handleLogo(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setLogoBusy(true);
    try {
      const logo = await fileToLogo(file);
      setForm((current) => ({ ...current, logo }));
    } catch (err) {
      toast.error('Logo no válido', err.message);
    } finally {
      setLogoBusy(false);
    }
  }

  async function saveGeneral(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await api('/admin/settings', { method: 'PUT', body: form });
      setSettings(form);
      window.dispatchEvent(new CustomEvent('jp:config-updated', { detail: form }));
      toast.success('Configuración guardada', 'Los cambios se aplican en todo el sistema.');
    } catch (err) {
      toast.error('No se pudo guardar', err.message);
    } finally {
      setSaving(false);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    if (password.next !== password.confirm) {
      toast.error('Las contraseñas no coinciden', 'Vuelve a escribir la nueva contraseña.');
      return;
    }
    if (password.next.length < 8) {
      toast.error('Contraseña muy corta', 'Usa al menos 8 caracteres.');
      return;
    }
    setSavingPassword(true);
    try {
      await api('/admin/password', {
        method: 'PUT',
        body: { currentPassword: password.current, newPassword: password.next }
      });
      setPassword({ current: '', next: '', confirm: '' });
      toast.success('Contraseña actualizada', 'Usa la nueva contraseña la próxima vez que ingreses.');
    } catch (err) {
      toast.error('No se pudo cambiar la contraseña', err.message);
    } finally {
      setSavingPassword(false);
    }
  }

  async function runDangerAction() {
    if (!confirmAction) return;
    setBusy(true);
    try {
      if (confirmAction === 'reset') {
        await api('/admin/election/reset', { method: 'POST', body: { confirm: 'REINICIAR' } });
        toast.success('Votación reiniciada', 'Se borraron los votos y el proceso volvió a preparación.');
      }
      if (confirmAction === 'students') {
        await api('/admin/students', { method: 'DELETE', body: { confirm: 'ELIMINAR' } });
        toast.success('Padrón eliminado', 'Ya no hay estudiantes registrados.');
      }
      setConfirmAction(null);
    } catch (err) {
      toast.error('No se pudo completar', err.message);
    } finally {
      setBusy(false);
    }
  }

  async function copyPublicLink() {
    const url = `${window.location.origin}/resultados`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Enlace copiado', url);
    } catch {
      toast.error('No se pudo copiar', 'Copia el enlace manualmente desde la tarjeta.');
    }
  }

  if (loading) {
    return (
      <div className="page-loading">
        <Spinner size={24} /> Cargando configuración…
      </div>
    );
  }

  const publicUrl = `${window.location.origin}/resultados`;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Administración</p>
          <h1>Configuración</h1>
          <p className="page-sub">Identidad del colegio, seguridad y mantenimiento del sistema.</p>
        </div>
      </div>

      <div className="settings-grid">
        <section className="card">
          <header className="card-head">
            <div>
              <h2>Datos de la institución</h2>
              <p>Se muestran en la pantalla de votación y resultados.</p>
            </div>
            <Building2 size={18} className="card-head-icon" />
          </header>
          <form className="card-body form-stack" onSubmit={saveGeneral}>
            <div className="logo-field">
              <div className="logo-preview">
                <InstitutionLogo logo={form.logo} size={68} />
              </div>
              <div className="logo-actions">
                <div className="row-wrap">
                  <label className={`btn btn-secondary btn-sm ${logoBusy ? 'is-disabled' : ''}`}>
                    {logoBusy ? <Spinner size={15} /> : <Upload size={15} />} Subir logo
                    <input type="file" accept="image/*" hidden onChange={handleLogo} disabled={logoBusy} />
                  </label>
                  {form.logo && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setForm((current) => ({ ...current, logo: null }))}
                    >
                      Quitar
                    </button>
                  )}
                </div>
                <span className="muted small">PNG, JPG o SVG · máx. 5 MB. Se ajusta automáticamente.</span>
              </div>
            </div>

            <div className="field">
              <label htmlFor="institution-name">Nombre de la institución</label>
              <input
                id="institution-name"
                className="input"
                value={form.institutionName}
                onChange={(event) => setForm((current) => ({ ...current, institutionName: event.target.value }))}
                maxLength={120}
              />
            </div>

            <div className="field">
              <label htmlFor="election-name">Nombre de la elección</label>
              <input
                id="election-name"
                className="input"
                value={form.electionName}
                onChange={(event) => setForm((current) => ({ ...current, electionName: event.target.value }))}
                maxLength={120}
              />
            </div>

            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={saving || logoBusy}>
                {saving ? <Spinner size={16} /> : <Save size={16} />} Guardar cambios
              </button>
            </div>
          </form>
        </section>

        <section className="card">
          <header className="card-head">
            <div>
              <h2>Seguridad</h2>
              <p>Contraseña de acceso al panel administrativo.</p>
            </div>
            <KeyRound size={18} className="card-head-icon" />
          </header>
          <form className="card-body form-stack" onSubmit={savePassword}>
            <div className="field">
              <label htmlFor="current-password">Contraseña actual</label>
              <input
                id="current-password"
                className="input"
                type="password"
                value={password.current}
                onChange={(event) => setPassword((current) => ({ ...current, current: event.target.value }))}
                autoComplete="current-password"
              />
            </div>
            <div className="field">
              <label htmlFor="new-password">Nueva contraseña</label>
              <input
                id="new-password"
                className="input"
                type="password"
                value={password.next}
                onChange={(event) => setPassword((current) => ({ ...current, next: event.target.value }))}
                autoComplete="new-password"
              />
              <small className="muted">Mínimo 8 caracteres.</small>
            </div>
            <div className="field">
              <label htmlFor="confirm-password">Confirmar nueva contraseña</label>
              <input
                id="confirm-password"
                className="input"
                type="password"
                value={password.confirm}
                onChange={(event) => setPassword((current) => ({ ...current, confirm: event.target.value }))}
                autoComplete="new-password"
              />
            </div>
            <div className="form-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={savingPassword || !password.current || !password.next}
              >
                {savingPassword ? <Spinner size={16} /> : <KeyRound size={16} />} Cambiar contraseña
              </button>
            </div>
          </form>
        </section>
      </div>

      <section className="card danger-card">
        <header className="card-head">
          <div>
            <h2>Zona de riesgo</h2>
            <p>Acciones irreversibles. Úsalas solo cuando el comité electoral lo autorice.</p>
          </div>
          <AlertTriangle size={18} className="card-head-icon danger" />
        </header>
        <div className="card-body danger-actions">
          <div className="danger-action">
            <div>
              <strong>Reiniciar votación</strong>
              <span>Borra todos los votos y devuelve la elección al estado de preparación. El padrón y las listas se conservan.</span>
            </div>
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmAction('reset')}>
              <RotateCcw size={16} /> Reiniciar
            </button>
          </div>
          <div className="danger-action">
            <div>
              <strong>Eliminar padrón completo</strong>
              <span>Borra todos los estudiantes registrados. Solo está disponible cuando no existen votos.</span>
            </div>
            <button type="button" className="btn btn-danger" onClick={() => setConfirmAction('students')}>
              <Trash2 size={16} /> Eliminar padrón
            </button>
          </div>
        </div>
      </section>

      <section className="card">
        <header className="card-head">
          <div>
            <h2>Sistema</h2>
            <p>Enlaces y recomendaciones de operación.</p>
          </div>
          <Database size={18} className="card-head-icon" />
        </header>
        <div className="card-body system-info">
          <div className="system-row">
            <div>
              <strong>Pantalla pública de resultados</strong>
              <span className="mono small">{publicUrl}</span>
            </div>
            <div className="row-wrap">
              <button type="button" className="btn btn-secondary btn-sm" onClick={copyPublicLink}>
                <Copy size={14} /> Copiar
              </button>
              <a className="btn btn-ghost btn-sm" href="/resultados" target="_blank" rel="noreferrer">
                <ExternalLink size={14} /> Abrir
              </a>
            </div>
          </div>
          <div className="system-row">
            <div>
              <strong>Respaldo de datos</strong>
              <span>Todo se guarda en <code>data/election.json</code>. Copia ese archivo para respaldar la elección.</span>
            </div>
          </div>
          <div className="system-row">
            <div>
              <strong>Versión</strong>
              <span>1.0.0 · Sistema de votación escolar</span>
            </div>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={confirmAction === 'reset'}
        onClose={() => setConfirmAction(null)}
        onConfirm={runDangerAction}
        title="Reiniciar la votación"
        confirmLabel="Reiniciar votación"
        tone="danger"
        requireText="REINICIAR"
        busy={busy}
      >
        <Notice tone="warning">
          Se borrarán todos los votos registrados y la elección volverá al estado de preparación. Esta acción no
          se puede deshacer.
        </Notice>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmAction === 'students'}
        onClose={() => setConfirmAction(null)}
        onConfirm={runDangerAction}
        title="Eliminar el padrón completo"
        confirmLabel="Eliminar padrón"
        tone="danger"
        requireText="ELIMINAR"
        busy={busy}
      >
        <Notice tone="warning">
          Se eliminarán todos los estudiantes del padrón. Si hay votos registrados, el sistema no permitirá esta
          acción: primero reinicia la votación.
        </Notice>
      </ConfirmDialog>

      {settings && (
        <p className="muted small settings-foot">
          <Users size={14} /> Los cambios de identidad institucional se reflejan en la pantalla de votación en pocos
          segundos.
        </p>
      )}
    </>
  );
}
