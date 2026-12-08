import { useState } from 'react';
import { Eye, EyeOff, LockKeyhole, ShieldCheck } from 'lucide-react';
import { api } from '../../api.js';
import InstitutionLogo from '../../components/InstitutionLogo.jsx';
import CrestBackdrop from '../../components/CrestBackdrop.jsx';
import ShineCard from '../../components/ShineCard.jsx';
import Notice from '../../components/Notice.jsx';
import Spinner from '../../components/Spinner.jsx';

export default function AdminLogin({ onLogin, config }) {
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (!password) return;
    setBusy(true);
    setError('');
    try {
      await api('/admin/login', { method: 'POST', body: { password } });
      onLogin();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-page">
      <CrestBackdrop variant="dark" />
      <aside className="login-brand">
        <div className="login-brand-top anim-rise">
          <span className="crest-ring crest-float">
            <InstitutionLogo logo={config?.logo} size={62} />
          </span>
          <div>
            <strong>{config?.institutionName || 'I.E. Jiménez Pimentel'}</strong>
            <span>Elecciones escolares</span>
          </div>
        </div>
        <div className="login-brand-main">
          <p className="eyebrow gold">Sistema electoral escolar</p>
          <h1>Una elección clara, ordenada y confiable.</h1>
          <p>Votación, padrón y resultados en un solo lugar, con seguimiento en tiempo real.</p>
          <ul className="login-points">
            <li style={{ '--idx': 0 }}><ShieldCheck size={16} /> Un voto por estudiante</li>
            <li style={{ '--idx': 1 }}><LockKeyhole size={16} /> Acceso reservado al comité electoral</li>
          </ul>
        </div>
        <footer className="login-brand-foot">
          <span>{config?.electionName || 'Elecciones de Alcalde Escolar'}</span>
          <span>{new Date().getFullYear()}</span>
        </footer>
      </aside>

      <main className="login-main">
        <ShineCard as="form" tilt={1.5} className="login-card anim-rise anim-rise-2" onSubmit={submit}>
          <span className="badge badge-neutral">
            <ShieldCheck size={13} /> Acceso restringido
          </span>
          <h2>Panel administrativo</h2>
          <p className="muted">
            Ingresa la contraseña del comité electoral para gestionar la votación.
          </p>
          <div className="field">
            <label htmlFor="admin-password">Contraseña</label>
            <div className="input-with-action">
              <input
                id="admin-password"
                className="input"
                type={show ? 'text' : 'password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="••••••••"
                autoFocus
                autoComplete="current-password"
              />
              <button
                type="button"
                className="icon-btn"
                onClick={() => setShow((value) => !value)}
                aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {show ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy || !password}>
            {busy ? <Spinner size={18} /> : <LockKeyhole size={18} />} Ingresar al panel
          </button>
          <small className="muted login-hint">
            Solo el comité electoral debe conocer esta contraseña.
          </small>
        </ShineCard>
      </main>
    </div>
  );
}
