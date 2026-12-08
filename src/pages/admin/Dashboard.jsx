import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Activity,
  CalendarClock,
  Crown,
  LockKeyhole,
  Play,
  RefreshCw,
  TrendingUp,
  Trophy,
  Users,
  Vote
} from 'lucide-react';
import { api, formatDateTime, formatNumber, formatPct, formatTime, gradeText, relativeTime } from '../../api.js';
import { useLiveVersion } from '../../live.jsx';
import { useToast } from '../../components/Toast.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import Spinner from '../../components/Spinner.jsx';
import AnimatedNumber from '../../components/AnimatedNumber.jsx';

function Kpi({ icon, label, value, numeric, hint, tone = 'primary', ring, index = 0 }) {
  return (
    <div className="kpi" style={{ '--idx': index }}>
      <span className={`kpi-icon kpi-icon-${tone}`}>{icon}</span>
      <div className="kpi-copy">
        <span className="kpi-label">{label}</span>
        <strong className="kpi-value">
          {numeric !== undefined ? <AnimatedNumber value={numeric} /> : value}
        </strong>
        {hint && <span className="kpi-hint">{hint}</span>}
      </div>
      {ring !== undefined && (
        <div className="ring" style={{ '--p': `${Math.min(100, ring) * 3.6}deg` }}>
          <span>{Math.round(ring)}%</span>
        </div>
      )}
    </div>
  );
}

function ChartTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tip">
      <strong>{label}</strong>
      {payload.map((item) => (
        <span key={item.dataKey}>
          {item.name}: <b>{formatNumber(item.value)}</b>
        </span>
      ))}
    </div>
  );
}

const ACTIONS = {
  open: {
    title: 'Abrir la votación',
    label: 'Abrir votación',
    tone: 'primary',
    body: 'Los estudiantes podrán emitir su voto desde este momento. Asegúrate de haber cargado el padrón y revisado las listas.'
  },
  close: {
    title: 'Cerrar la votación',
    label: 'Cerrar votación',
    tone: 'primary',
    body: 'Se cerrará la votación y los resultados quedarán publicados como oficiales. Si fue un error, podrás reabrirla con confirmación adicional.'
  },
  reopen: {
    title: 'Reabrir la votación',
    label: 'Reabrir votación',
    tone: 'danger',
    requireText: 'REABRIR',
    body: 'Reabrir una votación cerrada puede afectar la confianza del proceso. Hazlo solo si el comité electoral lo autoriza.'
  }
};

export default function Dashboard() {
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [confirmAction, setConfirmAction] = useState(null);
  const [busy, setBusy] = useState(false);
  const liveVersion = useLiveVersion();
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      const data = await api('/admin/overview');
      setOverview(data.overview);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, liveVersion]);

  async function runAction() {
    if (!confirmAction) return;
    setBusy(true);
    try {
      if (confirmAction === 'open') await api('/admin/election/open', { method: 'POST' });
      if (confirmAction === 'close') await api('/admin/election/close', { method: 'POST' });
      if (confirmAction === 'reopen')
        await api('/admin/election/reopen', { method: 'POST', body: { confirm: 'REABRIR' } });
      toast.success(
        confirmAction === 'open'
          ? 'Votación abierta'
          : confirmAction === 'close'
            ? 'Votación cerrada'
            : 'Votación reabierta',
        'Los cambios ya son visibles para todos.'
      );
      setConfirmAction(null);
      load();
    } catch (err) {
      toast.error('No se pudo completar la acción', err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !overview) {
    return (
      <div className="page-loading">
        <Spinner size={24} /> Cargando panel…
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="card empty-state">
        <h2>No se pudo cargar el panel</h2>
        <p className="muted">{error}</p>
        <button type="button" className="btn btn-primary" onClick={load}>
          <RefreshCw size={16} /> Reintentar
        </button>
      </div>
    );
  }

  const data = overview;
  const chartData = (data.series || []).map((point) => ({
    label: formatTime(point.t),
    acumulado: point.cumulative,
    votos: point.votes
  }));
  const maxPct = Math.max(1, ...data.lists.map((list) => list.pct));
  const statusText =
    data.status === 'open'
      ? { title: 'Votación abierta', sub: `Inició ${formatDateTime(data.openedAt)}` }
      : data.status === 'closed'
        ? { title: 'Votación finalizada', sub: `Cerrada ${formatDateTime(data.closedAt)}` }
        : { title: 'Elección en preparación', sub: 'Carga el padrón y revisa las listas para comenzar.' };

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Panel de control</p>
          <h1>Resumen de la votación</h1>
          <p className="page-sub">Seguimiento en vivo de la elección escolar.</p>
        </div>
        <div className="head-actions">
          <StatusPill status={data.status} live />
          <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
            <RefreshCw size={15} /> Actualizar
          </button>
        </div>
      </div>

      <section className={`election-strip election-strip-${data.status}`}>
        <div className="election-status">
          <span className="election-dot" />
          <div>
            <strong>{statusText.title}</strong>
            <span>{statusText.sub}</span>
          </div>
        </div>
        <div className="election-actions">
          {data.status === 'setup' && (
            <button type="button" className="btn btn-primary" onClick={() => setConfirmAction('open')}>
              <Play size={16} /> Abrir votación
            </button>
          )}
          {data.status === 'open' && (
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmAction('close')}>
              <LockKeyhole size={16} /> Cerrar votación
            </button>
          )}
          {data.status === 'closed' && (
            <>
              <Link className="btn btn-secondary" to="/admin/resultados">
                <Trophy size={16} /> Ver resultados
              </Link>
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmAction('reopen')}>
                Reabrir
              </button>
            </>
          )}
          <Link className="btn btn-ghost" to="/admin/estudiantes">
            Gestionar padrón
          </Link>
        </div>
      </section>

      <div className="kpi-grid">
        <Kpi
          index={0}
          icon={<Users size={20} />}
          label="Estudiantes habilitados"
          numeric={data.totalStudents}
          hint="Padrón electoral"
        />
        <Kpi
          index={1}
          icon={<Vote size={20} />}
          label="Votos emitidos"
          numeric={data.totalVotes}
          hint={data.lastVoteAt ? `Último voto ${relativeTime(data.lastVoteAt)}` : 'Sin votos aún'}
          tone="gold"
        />
        <Kpi
          index={2}
          icon={<Activity size={20} />}
          label="Faltan votar"
          numeric={data.remaining}
          hint="Estudiantes pendientes"
          tone="info"
        />
        <Kpi
          index={3}
          icon={<TrendingUp size={20} />}
          label="Participación"
          value={formatPct(data.participation)}
          hint="Avance del proceso"
          tone="success"
          ring={data.participation}
        />
      </div>

      <div className="grid-2">
        <section className="card">
          <header className="card-head">
            <div>
              <h2>Intención de voto</h2>
              <p>{formatNumber(data.totalVotes)} votos contabilizados</p>
            </div>
            <span className="badge badge-neutral">
              <Crown size={13} /> {data.leaderIds.length > 1 ? 'Empate' : 'Lidera'}
            </span>
          </header>
          <div className="card-body">
            {data.lists.map((list) => {
              const isLeader = data.leaderIds.includes(list.id) && data.totalVotes > 0;
              const mayor = list.candidates?.find(
                (candidate) => /alcalde/i.test(candidate.role) && !/vice/i.test(candidate.role)
              );
              return (
                <div className="standing" key={list.id}>
                  <div className="standing-top">
                    <span className="standing-swatch" style={{ background: list.color }} />
                    <div className="standing-name">
                      <strong>{list.name}</strong>
                      <span>{mayor?.name || list.slogan || 'Sin candidato registrado'}</span>
                    </div>
                    {isLeader && (
                      <span className="badge badge-gold">
                        <Crown size={12} /> Lidera
                      </span>
                    )}
                    <div className="standing-numbers">
                      <strong>{formatNumber(list.votes)}</strong>
                      <span>{formatPct(list.pct)}</span>
                    </div>
                  </div>
                  <div className="standing-bar">
                    <span
                      style={{
                        width: `${data.totalVotes ? Math.max(2, (list.pct / maxPct) * 100) : 0}%`,
                        background: list.color
                      }}
                    />
                  </div>
                </div>
              );
            })}
            {data.totalVotes === 0 && (
              <p className="muted small" style={{ marginTop: 12 }}>
                Aún no se registraron votos. Las barras se actualizarán automáticamente.
              </p>
            )}
          </div>
        </section>

        <section className="card">
          <header className="card-head">
            <div>
              <h2>Avance de participación</h2>
              <p>Votos acumulados en el tiempo</p>
            </div>
            <span className="badge badge-neutral">
              <CalendarClock size={13} /> En vivo
            </span>
          </header>
          <div className="card-body">
            {chartData.length > 1 ? (
              <div className="chart-box">
                <ResponsiveContainer width="100%" height={266}>
                  <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="turnoutFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0E5A4B" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#0E5A4B" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="4 6" vertical={false} stroke="#e6dfd2" />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#6f7c76' }}
                      tickLine={false}
                      axisLine={false}
                      minTickGap={30}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#6f7c76' }}
                      tickLine={false}
                      axisLine={false}
                      allowDecimals={false}
                    />
                    <Tooltip content={<ChartTip />} />
                    <Area
                      type="monotone"
                      dataKey="acumulado"
                      name="Votos acumulados"
                      stroke="#0E5A4B"
                      strokeWidth={2.5}
                      fill="url(#turnoutFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="chart-empty">
                <Activity size={26} />
                <strong>Sin datos todavía</strong>
                <span>El gráfico aparecerá cuando la votación esté abierta y se registren votos.</span>
              </div>
            )}
          </div>
        </section>
      </div>

      <div className="grid-2">
        <section className="card">
          <header className="card-head">
            <div>
              <h2>Participación por grado</h2>
              <p>Avance de cada grado del colegio</p>
            </div>
          </header>
          <div className="card-body">
            {data.byGrade.length === 0 && <p className="muted small">Carga el padrón para ver la participación por grado.</p>}
            {data.byGrade.map((grade) => (
              <div className="grade-row" key={grade.grade}>
                <div className="grade-label">
                  <strong>{grade.grade}</strong>
                  <span>
                    {grade.voted}/{grade.total}
                  </span>
                </div>
                <div className="grade-bar">
                  <span style={{ width: `${grade.pct}%` }} />
                </div>
                <span className="grade-pct">{formatPct(grade.pct)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <header className="card-head">
            <div>
              <h2>Últimos votos</h2>
              <p>Actividad reciente en las mesas</p>
            </div>
          </header>
          <div className="card-body">
            {data.recent.length === 0 ? (
              <p className="muted small">Todavía no hay votos registrados.</p>
            ) : (
              <ul className="feed">
                {data.recent.map((vote, index) => (
                  <li key={`${vote.at}-${index}`}>
                    <span className="feed-dot" />
                    <div>
                      <strong>{vote.studentName}</strong>
                      <span>
                        {gradeText(vote)} · {relativeTime(vote.at)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        onConfirm={runAction}
        title={confirmAction ? ACTIONS[confirmAction].title : ''}
        confirmLabel={confirmAction ? ACTIONS[confirmAction].label : ''}
        tone={confirmAction ? ACTIONS[confirmAction].tone : 'primary'}
        requireText={confirmAction ? ACTIONS[confirmAction].requireText : undefined}
        busy={busy}
      >
        <p>{confirmAction ? ACTIONS[confirmAction].body : ''}</p>
      </ConfirmDialog>
    </>
  );
}
