import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Fingerprint,
  Info,
  RotateCcw,
  ShieldCheck,
  Vote
} from 'lucide-react';
import { api, firstName, formatDateTime, gradeText, initials } from '../api.js';
import InstitutionLogo from '../components/InstitutionLogo.jsx';
import Confetti from '../components/Confetti.jsx';
import CrestBackdrop from '../components/CrestBackdrop.jsx';
import ShineCard from '../components/ShineCard.jsx';
import Notice from '../components/Notice.jsx';
import Spinner from '../components/Spinner.jsx';

const COUNTDOWN_START = 20;

function Stepper({ active }) {
  const steps = ['Identifícate', 'Elige', 'Confirma'];
  return (
    <ol className="stepper" aria-label="Pasos de la votación">
      {steps.map((label, index) => {
        const state = index < active ? 'is-done' : index === active ? 'is-active' : '';
        return (
          <li key={label} className={state}>
            <span className="stepper-dot">{index < active ? <Check size={13} /> : index + 1}</span>
            <span className="stepper-label">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function ProgressSteps({ step }) {
  if (step === 'success') return <Stepper active={3} />;
  if (['identify', 'pin', 'confirm'].includes(step)) return <Stepper active={0} />;
  if (step === 'ballot') return <Stepper active={1} />;
  if (step === 'review') return <Stepper active={2} />;
  return null;
}

export default function VoterPage() {
  const [config, setConfig] = useState(null);
  const [step, setStep] = useState('identify'); // directo al DNI, sin pantalla previa
  const [doc, setDoc] = useState('');
  const [pin, setPin] = useState('');
  const [student, setStudent] = useState(null);
  const [lists, setLists] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [countdown, setCountdown] = useState(COUNTDOWN_START);

  const loadConfig = useCallback(async () => {
    try {
      const data = await api('/config');
      setConfig(data);
    } catch {
      setConfig((current) => current || { status: 'error' });
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (step !== 'welcome') return undefined;
    const timer = window.setInterval(loadConfig, 8000);
    return () => window.clearInterval(timer);
  }, [step, loadConfig]);

  const reset = useCallback(() => {
    setStep('identify'); // listo para el siguiente alumno (DNI en blanco)
    setDoc('');
    setPin('');
    setStudent(null);
    setLists([]);
    setSelectedId(null);
    setReceipt(null);
    setError('');
    setErrorCode('');
    setBusy(false);
    setCountdown(COUNTDOWN_START);
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (!['identify', 'pin', 'confirm', 'ballot', 'review'].includes(step)) return undefined;
    let timer;
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(reset, 3 * 60 * 1000);
    };
    arm();
    const events = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((event) => window.addEventListener(event, arm, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((event) => window.removeEventListener(event, arm));
    };
  }, [step, reset]);

  useEffect(() => {
    if (step !== 'success') return undefined;
    if (countdown <= 0) {
      reset();
      return undefined;
    }
    const timer = window.setTimeout(() => setCountdown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [step, countdown, reset]);

  async function handleIdentify(event) {
    event.preventDefault();
    if (!doc.trim()) return;
    setBusy(true);
    setError('');
    setErrorCode('');
    try {
      const data = await api('/vote/identify', { method: 'POST', body: { doc } });
      setStudent(data.student);
      setStep(data.student.requiresPin ? 'pin' : 'confirm');
    } catch (err) {
      setErrorCode(err.code || '');
      setError(
        err.code === 'STUDENT_NOT_FOUND'
          ? 'DNI incorrecto. No se encontró a ningún estudiante con ese número. Revisa el documento e inténtalo de nuevo.'
          : err.message
      );
    } finally {
      setBusy(false);
    }
  }

  async function handlePin(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/vote/verify', { method: 'POST', body: { doc, pin } });
      setStep('confirm');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function goToBallot() {
    setBusy(true);
    setError('');
    try {
      const data = await api('/lists');
      setLists(data.lists);
      setStep('ballot');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitVote() {
    setBusy(true);
    setError('');
    setErrorCode('');
    try {
      const data = await api('/vote', { method: 'POST', body: { doc, pin, listId: selectedId } });
      setReceipt(data);
      setCountdown(COUNTDOWN_START);
      setStep('success');
    } catch (err) {
      setErrorCode(err.code || '');
      setError(
        err.code === 'ALREADY_VOTED'
          ? 'Este DNI ya registró su voto. Cada estudiante solo puede votar una vez.'
          : err.message
      );
    } finally {
      setBusy(false);
    }
  }

  const selected = lists.find((list) => list.id === selectedId) || null;

  function renderContent() {
    if (step === 'welcome') {
      const status = config?.status;
      return (
        <div className="voter-hero">
          <span className="voter-kicker">Elecciones escolares</span>
          <h1>{config?.electionName || 'Elecciones de Alcalde Escolar'}</h1>
          <p className="voter-lede">
            Tu voto decide el futuro de nuestro colegio. Participa de forma rápida, segura y secreta.
          </p>
          {status === 'open' && (
            <button type="button" className="btn btn-primary btn-lg" onClick={() => setStep('identify')}>
              <Fingerprint size={20} /> Comenzar a votar
            </button>
          )}
          {status === 'closed' && (
            <Notice tone="info">
              La votación ha finalizado.
              <div style={{ marginTop: 8 }}>
                <Link className="btn btn-secondary btn-sm" to="/resultados">
                  Ver resultados oficiales
                </Link>
              </div>
            </Notice>
          )}
          {(status === 'setup' || status === 'error' || (!status && config)) && (
            <Notice tone="warning">
              {status === 'setup'
                ? 'La votación aún no ha sido habilitada por el comité electoral.'
                : 'No se pudo conectar con el servidor de votación. Avisa al responsable de mesa.'}
            </Notice>
          )}
          {!config && <div className="voter-loading"><Spinner size={22} /> Cargando…</div>}
          <div className="voter-meta">
            <span><ShieldCheck size={15} /> Voto secreto</span>
            <span><Check size={15} /> Un voto por estudiante</span>
            <span><Clock size={15} /> Toma menos de 1 minuto</span>
          </div>
        </div>
      );
    }

    if (step === 'identify') {
      const status = config?.status;
      return (
        <form className="voter-step" onSubmit={handleIdentify}>
          <span className="voter-kicker">Elecciones escolares</span>
          <h1>Ingresa tu DNI</h1>
          <p className="voter-lede">
            Escribe tu número de documento para buscarte en el padrón. Si el DNI es correcto, aparecerá tu nombre
            para confirmar.
          </p>
          {status === 'closed' ? (
            <>
              <Notice tone="info">
                La votación ha finalizado.
                <div style={{ marginTop: 8 }}>
                  <Link className="btn btn-secondary btn-sm" to="/resultados">
                    Ver resultados oficiales
                  </Link>
                </div>
              </Notice>
              <div className="voter-meta">
                <span><ShieldCheck size={15} /> Voto secreto</span>
                <span><Check size={15} /> Un voto por estudiante</span>
              </div>
            </>
          ) : status === 'setup' ? (
            <>
              <Notice tone="warning">
                La votación aún no ha sido habilitada por el comité electoral.
              </Notice>
              <div className="voter-meta">
                <span><ShieldCheck size={15} /> Voto secreto</span>
                <span><Check size={15} /> Un voto por estudiante</span>
              </div>
            </>
          ) : status === 'error' ? (
            <>
              <Notice tone="warning">
                No se pudo conectar con el servidor de votación. Avisa al responsable de mesa.
              </Notice>
              <div className="voter-meta">
                <span><ShieldCheck size={15} /> Voto secreto</span>
                <span><Check size={15} /> Un voto por estudiante</span>
              </div>
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="doc">DNI del estudiante</label>
                <input
                  id="doc"
                  className={`input input-xl ${errorCode === 'STUDENT_NOT_FOUND' ? 'input-error' : ''}`}
                  value={doc}
                  onChange={(event) => {
                    setDoc(event.target.value.replace(/[^\dA-Za-z-]/g, ''));
                    setError('');
                    setErrorCode('');
                  }}
                  placeholder="Ej. 91628725"
                  autoFocus
                  autoComplete="off"
                  spellCheck={false}
                  inputMode="numeric"
                  aria-invalid={errorCode === 'STUDENT_NOT_FOUND'}
                />
                {errorCode === 'STUDENT_NOT_FOUND' && (
                  <span className="field-error"><AlertCircle size={15} /> DNI incorrecto, inténtalo de nuevo</span>
                )}
              </div>
              {error && (
                <Notice tone="error">
                  <strong>DNI incorrecto</strong>
                  {errorCode === 'STUDENT_NOT_FOUND' ? (
                    <span>No se encontró a ningún estudiante con ese número en el padrón. Revisa bien tu DNI e inténtalo de nuevo; si el problema continúa, acércate a la mesa de control.</span>
                  ) : (
                    <span>{error}</span>
                  )}
                </Notice>
              )}
              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy || !doc.trim()}>
                {busy ? <Spinner size={18} /> : <ArrowRight size={18} />} Buscar mi nombre
              </button>
              <div className="voter-meta">
                <span><ShieldCheck size={15} /> Voto secreto</span>
                <span><Check size={15} /> Un voto por estudiante</span>
                <span><Clock size={15} /> Toma menos de 1 minuto</span>
              </div>
            </>
          )}
        </form>
      );
    }

    if (step === 'pin') {
      return (
        <form className="voter-step" onSubmit={handlePin}>
          <button
            type="button"
            className="back-link"
            onClick={() => {
              setStep('identify');
              setPin('');
              setStudent(null);
              setError('');
            }}
          >
            <ArrowLeft size={16} /> Volver
          </button>
          <h1>Hola, {firstName(student?.name)}</h1>
          <p className="voter-lede">Ingresa tu PIN personal para confirmar tu identidad.</p>
          <div className="identity-chip">
            <span className="avatar">{initials(student?.name)}</span>
            <div>
              <strong>{student?.name}</strong>
              <span>{gradeText(student)}</span>
            </div>
          </div>
          <div className="field">
            <label htmlFor="pin">PIN personal</label>
            <input
              id="pin"
              className="input input-xl pin-input"
              type="password"
              inputMode="numeric"
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              placeholder="••••"
              autoFocus
              autoComplete="off"
              maxLength={12}
            />
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy || !pin.trim()}>
            {busy ? <Spinner size={18} /> : <ArrowRight size={18} />} Verificar
          </button>
        </form>
      );
    }

    if (step === 'confirm') {
      return (
        <div className="voter-step">
          <button type="button" className="back-link" onClick={reset}>
            <ArrowLeft size={16} /> No soy yo
          </button>
          <h1>¿Eres tú?</h1>
          <p className="voter-lede">Verifica que tus datos sean correctos antes de recibir tu boleta.</p>
          <ShineCard tilt={3} className="identity-card anim-pop">
            <span className="avatar avatar-lg">{initials(student?.name)}</span>
            <strong>{student?.name}</strong>
            <span className="badge badge-neutral">{gradeText(student)}</span>
          </ShineCard>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="voter-actions">
            <button type="button" className="btn btn-secondary btn-lg" onClick={reset}>
              No soy yo
            </button>
            <button type="button" className="btn btn-primary btn-lg" onClick={goToBallot} disabled={busy}>
              {busy ? <Spinner size={18} /> : <Check size={18} />} Sí, soy yo
            </button>
          </div>
        </div>
      );
    }

    if (step === 'ballot') {
      return (
        <div className="voter-step">
          <button
            type="button"
            className="back-link"
            onClick={() => {
              setStep('confirm');
              setSelectedId(null);
              setError('');
            }}
          >
            <ArrowLeft size={16} /> Volver
          </button>
          <h1>Elige tu lista</h1>
          <p className="voter-lede">
            Hola, {firstName(student?.name)}. Selecciona la lista que quieres que lidere el colegio.
          </p>
          <div className="ballot-list" role="radiogroup" aria-label="Listas electorales">
            {lists.map((list, index) => {
              const isSelected = selectedId === list.id;
              const mayor = list.candidates.find((candidate) => /alcalde/i.test(candidate.role) && !/vice/i.test(candidate.role));
              const others = list.candidates.filter((candidate) => candidate !== mayor && candidate.name);
              return (
                <button
                  key={list.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`ballot-option ${isSelected ? 'is-selected' : ''}`}
                  style={{ '--list-color': list.color, '--idx': index }}
                  onClick={() => setSelectedId(list.id)}
                >
                  <span className="ballot-initial" style={{ background: list.color }}>
                    {index + 1}
                  </span>
                  <span className="ballot-info">
                    <span className="ballot-name">{list.name}</span>
                    {list.slogan && <span className="ballot-slogan">“{list.slogan}”</span>}
                    <span className="ballot-candidates">
                      {mayor?.name && (
                        <span>
                          <em>{mayor.role}:</em> {mayor.name}
                        </span>
                      )}
                      {others.map((candidate, candidateIndex) => (
                        <span key={`${candidate.role}-${candidateIndex}`}>
                          <em>{candidate.role}:</em> {candidate.name}
                        </span>
                      ))}
                      {!list.candidates.some((candidate) => candidate.name) && (
                        <span className="muted">Candidatos por confirmar</span>
                      )}
                    </span>
                  </span>
                  <span className="ballot-check">{isSelected && <Check size={18} />}</span>
                </button>
              );
            })}
          </div>
          {error && <Notice tone="error">{error}</Notice>}
          <button
            type="button"
            className="btn btn-primary btn-lg btn-block"
            disabled={!selectedId}
            onClick={() => {
              setError('');
              setStep('review');
            }}
          >
            Continuar <ArrowRight size={18} />
          </button>
        </div>
      );
    }

    if (step === 'review') {
      return (
        <div className="voter-step">
          <button type="button" className="back-link" onClick={() => setStep('ballot')}>
            <ArrowLeft size={16} /> Cambiar mi elección
          </button>
          <h1>Confirma tu voto</h1>
          <p className="voter-lede">Revisa tu elección. Una vez emitida, no podrás modificarla.</p>
          {selected && (
            <ShineCard tilt={2} className="review-card anim-pop" style={{ '--list-color': selected.color }}>
              <span className="badge badge-gold">Tu elección</span>
              <h2>{selected.name}</h2>
              {selected.slogan && <p className="muted">“{selected.slogan}”</p>}
              <ul>
                {selected.candidates
                  .filter((candidate) => candidate.name)
                  .map((candidate, index) => (
                    <li key={`${candidate.role}-${index}`}>
                      <span>{candidate.role}</span>
                      <strong>{candidate.name}</strong>
                    </li>
                  ))}
              </ul>
            </ShineCard>
          )}
          <Notice tone="warning">
            Tu voto es secreto y definitivo. Asegúrate de que la lista elegida sea la correcta.
          </Notice>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="voter-actions">
            <button type="button" className="btn btn-secondary btn-lg" onClick={() => setStep('ballot')} disabled={busy}>
              Cambiar
            </button>
            <button type="button" className="btn btn-primary btn-lg" onClick={submitVote} disabled={busy}>
              {busy ? <Spinner size={18} /> : <Vote size={18} />} Emitir mi voto
            </button>
          </div>
        </div>
      );
    }

    if (step === 'success') {
      return (
        <div className="success-screen">
          <Confetti />
          <div className="success-icon">
            <CheckCircle2 size={40} />
          </div>
          <h1>¡Voto registrado!</h1>
          <p className="voter-lede">
            Gracias por participar, {firstName(student?.name)}. Tu voto fue guardado de forma segura.
          </p>
          <div className="receipt">
            <span>Comprobante de votación</span>
            <strong>{receipt?.receipt}</strong>
            <small>{receipt?.at ? formatDateTime(receipt.at) : ''}</small>
          </div>
          <p className="muted small">
            Guarda o fotografía este comprobante. En {countdown} s la pantalla volverá automáticamente a pedir el
            DNI del siguiente estudiante.
          </p>
          <div className="countdown-bar">
            <span style={{ width: `${(countdown / COUNTDOWN_START) * 100}%` }} />
          </div>
          <button type="button" className="btn btn-secondary" onClick={reset}>
            <RotateCcw size={16} /> Finalizar ahora
          </button>
        </div>
      );
    }

    return null;
  }

  return (
    <div className="voter-stage">
      <CrestBackdrop variant="light" />
      <div className="voter-orb voter-orb-a" />
      <div className="voter-orb voter-orb-b" />
      <div className="voter-shell">
        <header className="voter-brand anim-rise">
          <span className="crest-ring crest-float">
            <InstitutionLogo logo={config?.logo} size={46} />
          </span>
          <div>
            <strong>{config?.institutionName || 'I.E. Jiménez Pimentel'}</strong>
            <span>Elecciones escolares</span>
          </div>
          <ShieldCheck size={20} className="voter-brand-shield" />
        </header>
        <ShineCard as="main" tilt={1.2} className="voter-card anim-rise anim-rise-1">
          <ProgressSteps step={step} />
          {renderContent()}
        </ShineCard>
        <footer className="voter-footer">
          <span>Sistema de votación estudiantil</span>
          <span>·</span>
          <span>{new Date().getFullYear()}</span>
        </footer>
      </div>
    </div>
  );
}
