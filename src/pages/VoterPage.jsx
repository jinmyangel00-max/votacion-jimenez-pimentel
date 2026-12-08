import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Fingerprint,
  RotateCcw,
  ShieldCheck,
  Vote
} from 'lucide-react';
import { api, firstName, formatDateTime, gradeText, initials } from '../api.js';
import InstitutionLogo from '../components/InstitutionLogo.jsx';
import Confetti from '../components/Confetti.jsx';
import { useTerminalSound, useClock } from '../components/terminalFX.js';
import '../future.css';

const COUNTDOWN_START = 20;
const STEP_META = {
  identify: ['01 · Identifícate', 'Identificación'],
  pin: ['01 · Identifícate', 'Identificación'],
  confirm: ['01 · Identifícate', 'Identificación'],
  ballot: ['02 · Elige', 'Boleta'],
  review: ['03 · Confirma', 'Confirmación'],
  success: ['03 · Confirma', 'Confirmación']
};
const STEP_ORDER = ['Identifícate', 'Elige', 'Confirma'];

function FutureSteps({ step }) {
  const active = step === 'ballot' ? 1 : step === 'review' || step === 'success' ? 2 : 0;
  return (
    <div className="future-steps" aria-label="Pasos de la votación">
      {STEP_ORDER.map((label, i) => (
        <span key={label} className={i < active ? 'is-done' : i === active ? 'is-active' : ''}>
          {label}
        </span>
      ))}
    </div>
  );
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
  const [docOk, setDocOk] = useState(false);
  const panelRef = useRef(null);
  const docInputRef = useRef(null);
  const { beep, success, errorBeep, confirmBeep } = useTerminalSound();
  const clock = useClock();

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
    setDocOk(false);
    setCountdown(COUNTDOWN_START);
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (step === 'identify' && docInputRef.current) docInputRef.current.focus({ preventScroll: true });
  }, [step]);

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

  function onPanelMove(event) {
    const el = panelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${((event.clientX - rect.left) / rect.width) * 100}%`);
    el.style.setProperty('--my', `${((event.clientY - rect.top) / rect.height) * 100}%`);
  }

  async function handleIdentify(event) {
    event?.preventDefault();
    if (!doc.trim() || busy) return;
    setBusy(true);
    setError('');
    setErrorCode('');
    setDocOk(false);
    try {
      const data = await api('/vote/identify', { method: 'POST', body: { doc } });
      setStudent(data.student);
      setDocOk(true);
      success();
      window.setTimeout(() => {
        setStep(data.student.requiresPin ? 'pin' : 'confirm');
      }, 380);
    } catch (err) {
      setErrorCode(err.code || '');
      setError(
        err.code === 'STUDENT_NOT_FOUND'
          ? 'DNI incorrecto. No se encontró a ningún estudiante con ese número. Revisa el documento e inténtalo de nuevo.'
          : err.message
      );
      errorBeep();
    } finally {
      setBusy(false);
    }
  }

  async function handlePin(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api('/vote/verify', { method: 'POST', body: { doc, pin } });
      success();
      setStep('confirm');
    } catch (err) {
      setError(err.message);
      errorBeep();
    } finally {
      setBusy(false);
    }
  }

  async function goToBallot() {
    if (busy) return;
    setBusy(true);
    setError('');
    beep(1175);
    try {
      const data = await api('/lists');
      setLists(data.lists);
      setStep('ballot');
    } catch (err) {
      setError(err.message);
      errorBeep();
    } finally {
      setBusy(false);
    }
  }

  async function submitVote() {
    if (busy) return;
    setBusy(true);
    setError('');
    setErrorCode('');
    try {
      const data = await api('/vote', { method: 'POST', body: { doc, pin, listId: selectedId } });
      setReceipt(data);
      setCountdown(COUNTDOWN_START);
      confirmBeep();
      setStep('success');
    } catch (err) {
      setErrorCode(err.code || '');
      setError(
        err.code === 'ALREADY_VOTED'
          ? 'Este DNI ya registró su voto. Cada estudiante solo puede votar una vez.'
          : err.message
      );
      errorBeep();
    } finally {
      setBusy(false);
    }
  }

  const selected = useMemo(() => lists.find((list) => list.id === selectedId) || null, [lists, selectedId]);
  const meta = STEP_META[step] || STEP_META.identify;
  const status = config?.status;

  function renderContent() {
    if (step === 'identify') {
      return (
        <form className="anim-dni" onSubmit={handleIdentify} style={{ position: 'relative', zIndex: 1 }}>
          <span className="future-kicker">// Terminal de votación</span>
          <h1>Ingresa tu DNI</h1>
          <p className="future-lede">
            Escribe tu número de documento para buscarte en el padrón. Si el DNI es correcto, aparecerá tu nombre
            para confirmar.
          </p>
          {status === 'closed' ? (
            <>
              <div className="future-note future-note-info">
                <CheckCircle2 size={18} />
                <span>La votación ha finalizado. <Link to="/resultados" style={{ color: '#35e0c8', fontWeight: 700 }}>Ver resultados oficiales →</Link></span>
              </div>
              <div className="future-meta">
                <span><ShieldCheck size={14} /> Voto secreto</span>
                <span><Check size={14} /> Un voto por estudiante</span>
              </div>
            </>
          ) : status === 'setup' ? (
            <>
              <div className="future-note future-note-warn">
                <AlertCircle size={18} />
                <span>La votación aún no ha sido habilitada por el comité electoral.</span>
              </div>
              <div className="future-meta">
                <span><ShieldCheck size={14} /> Voto secreto</span>
                <span><Check size={14} /> Un voto por estudiante</span>
              </div>
            </>
          ) : status === 'error' ? (
            <>
              <div className="future-note future-note-warn">
                <AlertCircle size={18} />
                <span>No se pudo conectar con el servidor de votación. Avisa al responsable de mesa.</span>
              </div>
              <div className="future-meta">
                <span><ShieldCheck size={14} /> Voto secreto</span>
                <span><Check size={14} /> Un voto por estudiante</span>
              </div>
            </>
          ) : (
            <>
              <div className="future-field">
                <label htmlFor="doc">DNI del estudiante</label>
                <div className={`future-doc ${errorCode === 'STUDENT_NOT_FOUND' ? 'is-error' : ''} ${docOk ? 'is-ok' : ''}`}>
                  <input
                    ref={docInputRef}
                    id="doc"
                    value={doc}
                    onChange={(event) => {
                      setDoc(event.target.value.replace(/[^\dA-Za-z-]/g, '').slice(0, 12));
                      setError('');
                      setErrorCode('');
                      setDocOk(false);
                    }}
                    placeholder="91628725"
                    autoFocus
                    autoComplete="off"
                    spellCheck={false}
                    inputMode="numeric"
                    aria-invalid={errorCode === 'STUDENT_NOT_FOUND'}
                  />
                  <span className="scanline" />
                  <span className="flash" />
                </div>
                {errorCode === 'STUDENT_NOT_FOUND' && (
                  <span className="field-error"><AlertCircle size={15} /> DNI incorrecto, inténtalo de nuevo</span>
                )}
              </div>
              {error && (
                <div className="future-error" role="alert">
                  <AlertCircle size={18} />
                  <span>
                    <strong>DNI incorrecto.</strong>{' '}
                    {errorCode === 'STUDENT_NOT_FOUND'
                      ? 'No se encontró a ningún estudiante con ese número en el padrón. Revisa bien tu DNI e inténtalo de nuevo; si el problema continúa, acércate a la mesa de control.'
                      : error}
                  </span>
                </div>
              )}
              {docOk && student && (
                <div className="future-ok">
                  <CheckCircle2 size={18} />
                  <span>Identidad encontrada: <strong>{student.name}</strong></span>
                </div>
              )}
              <button type="submit" className="future-btn" disabled={busy || !doc.trim()} style={{ marginTop: 18 }}>
                {busy ? 'Verificando…' : <><Fingerprint size={18} /> Buscar mi nombre <ArrowRight size={18} /></>}
              </button>
              <div className="future-meta">
                <span><ShieldCheck size={14} /> Voto secreto</span>
                <span><Check size={14} /> Un voto por estudiante</span>
                <span><Clock size={14} /> Toma menos de 1 minuto</span>
              </div>
            </>
          )}
        </form>
      );
    }

    if (step === 'pin') {
      return (
        <form onSubmit={handlePin} style={{ position: 'relative', zIndex: 1 }}>
          <button
            type="button"
            className="future-back"
            onClick={() => {
              setStep('identify');
              setPin('');
              setStudent(null);
              setError('');
            }}
          >
            <ArrowLeft size={15} /> Volver
          </button>
          <h1>Hola, {firstName(student?.name)}</h1>
          <p className="future-lede">Ingresa tu PIN personal para confirmar tu identidad.</p>
          <div className="future-idchip">
            <span className="future-avatar">{initials(student?.name)}</span>
            <div>
              <strong>{student?.name}</strong>
              <span>{gradeText(student)}</span>
            </div>
          </div>
          <div className="future-field">
            <label htmlFor="pin">PIN personal</label>
            <div className="future-doc">
              <input
                id="pin"
                type="password"
                inputMode="numeric"
                value={pin}
                onChange={(event) => setPin(event.target.value.replace(/[^\dA-Za-z-]/g, '').slice(0, 12))}
                placeholder="••••"
                autoFocus
                autoComplete="off"
                maxLength={12}
                style={{ letterSpacing: '.5em', paddingRight: 16 }}
              />
              <span className="scanline" />
            </div>
          </div>
          {error && (
            <div className="future-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}
          <button type="submit" className="future-btn" disabled={busy || !pin.trim()} style={{ marginTop: 18 }}>
            {busy ? 'Verificando…' : <><ArrowRight size={18} /> Verificar</>}
          </button>
        </form>
      );
    }

    if (step === 'confirm') {
      return (
        <div style={{ position: 'relative', zIndex: 1 }}>
          <button type="button" className="future-back" onClick={reset}>
            <ArrowLeft size={15} /> No soy yo
          </button>
          <h1>¿Eres tú?</h1>
          <p className="future-lede">Verifica que tus datos sean correctos antes de recibir tu boleta.</p>
          <div className="future-idcard">
            <span className="future-avatar">{initials(student?.name)}</span>
            <strong>{student?.name}</strong>
            <span className="future-grade">{gradeText(student)}</span>
          </div>
          {error && (
            <div className="future-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}
          <div className="future-actions">
            <button type="button" className="future-btn future-btn-ghost" onClick={reset}>
              No soy yo
            </button>
            <button type="button" className="future-btn" onClick={goToBallot} disabled={busy}>
              {busy ? 'Cargando…' : <><Check size={18} /> Sí, soy yo</>}
            </button>
          </div>
        </div>
      );
    }

    if (step === 'ballot') {
      return (
        <div style={{ position: 'relative', zIndex: 1 }}>
          <button
            type="button"
            className="future-back"
            onClick={() => {
              setStep('confirm');
              setSelectedId(null);
              setError('');
            }}
          >
            <ArrowLeft size={15} /> Volver
          </button>
          <h1>Elige tu lista</h1>
          <p className="future-lede">Hola, {firstName(student?.name)}. Toca la lista que quieres que lidere el colegio.</p>
          <div className="future-ballot" role="radiogroup" aria-label="Listas electorales">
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
                  className={`future-option ${isSelected ? 'is-selected' : ''}`}
                  style={{ '--list-color': list.color, '--idx': index }}
                  onClick={() => {
                    setSelectedId(list.id);
                    beep(660 + index * 110);
                  }}
                  onMouseMove={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    event.currentTarget.style.setProperty('--mx', `${((event.clientX - rect.left) / rect.width) * 100}%`);
                    event.currentTarget.style.setProperty('--my', `${((event.clientY - rect.top) / rect.height) * 100}%`);
                  }}
                >
                  <span className="future-photo">
                    {mayor?.photo ? (
                      <img src={mayor.photo} alt={mayor.name || 'Candidato'} />
                    ) : (
                      <span className="future-photo-fallback" style={{ background: list.color }}>
                        {initials(mayor?.name || list.name)}
                      </span>
                    )}
                    <span className="future-photo-num" style={{ background: list.color }}>{list.number ?? index + 1}</span>
                  </span>
                  <span className="future-info">
                    <b>{list.name}</b>
                    <span className="future-badges">
                      <span className="future-badge-num" style={{ background: list.color }}>N.º {list.number ?? index + 1}</span>
                    </span>
                    {list.symbol && (
                      <span className="future-symbol">
                        <img src={list.symbol} alt="Símbolo de la lista" />
                      </span>
                    )}
                    {list.slogan && <span className="slogan">“{list.slogan}”</span>}
                    <span className="cands">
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
                      {!list.candidates.some((candidate) => candidate.name) && <span style={{ color: '#7fa393' }}>Candidatos por confirmar</span>}
                    </span>
                  </span>
                  <span className="future-check">
                    <Check size={17} />
                  </span>
                </button>
              );
            })}
          </div>
          {error && (
            <div className="future-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}
          <button
            type="button"
            className="future-btn"
            disabled={!selectedId}
            onClick={() => {
              setError('');
              beep(1046);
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
        <div style={{ position: 'relative', zIndex: 1 }}>
          <button type="button" className="future-back" onClick={() => setStep('ballot')}>
            <ArrowLeft size={15} /> Cambiar mi elección
          </button>
          <h1>Confirma tu voto</h1>
          <p className="future-lede">Revisa tu elección. Una vez emitida, no podrás modificarla.</p>
          {selected && (
            <div className="future-review" style={{ '--list-color': selected.color }}>
              <span className="future-grade">Tu elección</span>
              <div className="future-review-head">
                {(() => {
                  const mayorSel = selected.candidates.find((c) => /alcalde/i.test(c.role) && !/vice/i.test(c.role)) || selected.candidates.find((c) => c.name);
                  return mayorSel?.photo ? (
                    <span className="future-review-photo">
                      <img src={mayorSel.photo} alt={mayorSel.name || 'Candidato'} />
                      <span className="future-photo-num" style={{ background: selected.color }}>{selected.number ?? ''}</span>
                    </span>
                  ) : null;
                })()}
                <div>
                  <h2>{selected.name}</h2>
                  <span className="future-badge-num" style={{ background: selected.color }}>N.º {selected.number ?? ''}</span>
                  {selected.symbol && (
                    <span className="future-symbol" style={{ marginTop: 8 }}>
                      <img src={selected.symbol} alt="Símbolo de la lista" />
                    </span>
                  )}
                </div>
              </div>
              {selected.slogan && <p style={{ color: '#9fd8c8', fontStyle: 'italic' }}>“{selected.slogan}”</p>}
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
            </div>
          )}
          <div className="future-note future-note-warn">
            <AlertCircle size={18} />
            <span>Tu voto es secreto y definitivo. Asegúrate de que la lista elegida sea la correcta.</span>
          </div>
          {error && (
            <div className="future-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}
          <div className="future-actions">
            <button type="button" className="future-btn future-btn-ghost" onClick={() => setStep('ballot')} disabled={busy}>
              Cambiar
            </button>
            <button type="button" className="future-btn" onClick={submitVote} disabled={busy}>
              {busy ? 'Registrando…' : <><Vote size={18} /> Emitir mi voto</>}
            </button>
          </div>
        </div>
      );
    }

    if (step === 'success') {
      return (
        <div className="future-success">
          <Confetti />
          <div className="ring-wrap">
            <span className="core">
              <CheckCircle2 size={42} />
            </span>
          </div>
          <h1>¡Voto registrado!</h1>
          <p className="future-lede" style={{ marginBottom: 6 }}>
            Gracias por participar, {firstName(student?.name)}. Tu voto fue guardado de forma segura.
          </p>
          <div className="future-receipt">
            <span>Comprobante de votación</span>
            <strong>{receipt?.receipt}</strong>
            <small>{receipt?.at ? formatDateTime(receipt.at) : ''}</small>
          </div>
          <p style={{ color: '#8fb8a8', fontSize: 13.5, fontFamily: 'ui-sans-system, sans-serif' }}>
            Guarda o fotografía este comprobante. En {countdown} s la terminal volverá automáticamente a pedir el
            DNI del siguiente estudiante.
          </p>
          <div className="future-count">
            <span style={{ width: `${(countdown / COUNTDOWN_START) * 100}%` }} />
          </div>
          <button type="button" className="future-btn future-btn-ghost" onClick={reset} style={{ width: 'auto', padding: '12px 22px' }}>
            <RotateCcw size={16} /> Finalizar ahora
          </button>
        </div>
      );
    }

    return null;
  }

  return (
    <div className="future-stage">
      <div className="future-grid-bg" aria-hidden="true" />
      <div className="cb-mote" style={{ '--i': 3 }} aria-hidden="true" />
      <div className="cb-mote" style={{ '--i': 9 }} aria-hidden="true" />
      <div className="cb-mote" style={{ '--i': 13 }} aria-hidden="true" />
      <div className="future-scanlines" aria-hidden="true" />
      <div className="future-shell">
        <div className="future-topbar">
          <span className="dot" />
          <span>JP-Terminal · {meta[1]}</span>
          <span className="clk">{clock}</span>
        </div>

        <main ref={panelRef} className="future-panel" onMouseMove={onPanelMove}>
          <span className="future-corner fc-tl" />
          <span className="future-corner fc-tr" />
          <span className="future-corner fc-bl" />
          <span className="future-corner fc-br" />
          <div className="future-brand">
            <span className="crest-ring crest-float">
              <InstitutionLogo logo={config?.logo} size={62} />
            </span>
            <div>
              <h2>{config?.institutionName || 'I.E. Jiménez Pimentel'}</h2>
              <p>{config?.electionName || 'Elecciones de Alcalde Escolar'}</p>
            </div>
          </div>
          <FutureSteps step={step} />
          <div key={step} style={{ position: 'relative', zIndex: 1 }}>
            {renderContent()}
          </div>
        </main>

        <p className="future-foot">Sistema de votación estudiantil · {new Date().getFullYear()}</p>
      </div>
    </div>
  );
}
