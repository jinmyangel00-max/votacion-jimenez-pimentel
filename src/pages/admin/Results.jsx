import { useCallback, useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Clock,
  Crown,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  LockKeyhole,
  Printer,
  Trophy,
  Users,
  Vote
} from 'lucide-react';
import {
  api,
  formatDateTime,
  formatNumber,
  formatPct
} from '../../api.js';
import { useLiveVersion } from '../../live.jsx';
import { useToast } from '../../components/Toast.jsx';
import InstitutionLogo from '../../components/InstitutionLogo.jsx';
import Confetti from '../../components/Confetti.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import StatusPill from '../../components/StatusPill.jsx';
import Spinner from '../../components/Spinner.jsx';

function mayorOf(list) {
  return (
    list.candidates?.find((candidate) => /alcalde/i.test(candidate.role) && !/vice/i.test(candidate.role))?.name ||
    list.candidates?.find((candidate) => candidate.name)?.name ||
    'Sin candidato registrado'
  );
}

function ChartTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const item = payload[0].payload;
  return (
    <div className="chart-tip">
      <strong>{item.fullName}</strong>
      <span>Votos: <b>{formatNumber(item.votos)}</b></span>
      <span>Porcentaje: <b>{formatPct(item.pct)}</b></span>
    </div>
  );
}

export default function Results() {
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [confirmClose, setConfirmClose] = useState(false);
  const [busy, setBusy] = useState(false);
  const liveVersion = useLiveVersion();
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      const data = await api('/admin/results');
      setResults(data.results);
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

  async function closeElection() {
    setBusy(true);
    try {
      await api('/admin/election/close', { method: 'POST' });
      toast.success('Votación cerrada', 'Los resultados oficiales ya están disponibles.');
      setConfirmClose(false);
      load();
    } catch (err) {
      toast.error('No se pudo cerrar la votación', err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !results) {
    return (
      <div className="page-loading">
        <Spinner size={24} /> Cargando resultados…
      </div>
    );
  }

  if (error && !results) {
    return (
      <div className="card empty-state">
        <Trophy size={26} />
        <h2>No se pudieron cargar los resultados</h2>
        <p className="muted">{error}</p>
        <button type="button" className="btn btn-primary" onClick={load}>
          Reintentar
        </button>
      </div>
    );
  }

  const isClosed = results.status === 'closed';
  const winners = results.lists.filter((list) => results.winnerIds.includes(list.id));
  const chartData = results.lists.map((list) => ({
    name: list.name.length > 18 ? `${list.name.slice(0, 17)}…` : list.name,
    fullName: list.name,
    votos: list.votes,
    pct: list.pct,
    color: list.color
  }));

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Escrutinio</p>
          <h1>Resultados</h1>
          <p className="page-sub">Conteo de la elección escolar, actualizado en vivo.</p>
        </div>
        <div className="head-actions">
          <a className="btn btn-secondary btn-sm" href="/resultados" target="_blank" rel="noreferrer">
            <ExternalLink size={15} /> Pantalla pública
          </a>
          <a className="btn btn-secondary btn-sm" href="/api/admin/export/results.xlsx">
            <FileSpreadsheet size={15} /> Excel
          </a>
          <a className="btn btn-secondary btn-sm" href="/api/admin/export/results.csv">
            <FileText size={15} /> CSV
          </a>
          {isClosed && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
              <Printer size={15} /> Acta PDF
            </button>
          )}
        </div>
      </div>

      {!isClosed && (
        <div className="results-banner">
          <div className="results-banner-copy">
            <Clock size={20} />
            <div>
              <strong>Escrutinio en curso</strong>
              <span>Los resultados son preliminares hasta que se cierre la votación.</span>
            </div>
          </div>
          <div className="results-banner-actions">
            <StatusPill status={results.status} live />
            <button type="button" className="btn btn-secondary" onClick={() => setConfirmClose(true)}>
              <LockKeyhole size={16} /> Cerrar votación
            </button>
          </div>
        </div>
      )}

      {results.totalVotes > 0 ? (
        <section className={`winner-card ${isClosed ? '' : 'is-preliminary'}`}>
          {isClosed && <Confetti count={60} />}
          <div className="winner-copy">
            <span className="winner-eyebrow">
              <Trophy size={15} />
              {isClosed
                ? winners.length > 1
                  ? 'Empate en el primer lugar'
                  : 'Lista ganadora'
                : winners.length > 1
                  ? 'Empate parcial'
                  : 'Va liderando'}
            </span>
            {winners.map((winner) => (
              <div className="winner-item" key={winner.id}>
                <h2>{winner.name}</h2>
                <p>{mayorOf(winner)}</p>
              </div>
            ))}
            {winners[0] && (
              <span className="winner-meta">
                {formatNumber(winners[0].votes)} votos · {formatPct(winners[0].pct)} de participación
              </span>
            )}
          </div>
          <div className="winner-emblem" aria-hidden="true">
            <Trophy size={44} />
          </div>
        </section>
      ) : (
        <section className="winner-card winner-card-empty">
          <Trophy size={34} />
          <div>
            <h2>Aún no hay votos</h2>
            <p>Cuando los estudiantes comiencen a votar, el conteo aparecerá aquí.</p>
          </div>
        </section>
      )}

      <div className="mini-stats">
        <div>
          <Users size={17} />
          <span>Padrón</span>
          <strong>{formatNumber(results.totalStudents)}</strong>
        </div>
        <div>
          <Vote size={17} />
          <span>Votos</span>
          <strong>{formatNumber(results.totalVotes)}</strong>
        </div>
        <div>
          <Crown size={17} />
          <span>Participación</span>
          <strong>{formatPct(results.participation)}</strong>
        </div>
        <div>
          <Clock size={17} />
          <span>Pendientes</span>
          <strong>{formatNumber(results.remaining)}</strong>
        </div>
      </div>

      <div className="grid-2">
        <section className="card">
          <header className="card-head">
            <div>
              <h2>Votación por lista</h2>
              <p>Comparación del total de votos</p>
            </div>
          </header>
          <div className="card-body">
            <div className="chart-box">
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="4 6" vertical={false} stroke="#e6dfd2" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6f7c76' }} tickLine={false} axisLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#6f7c76' }} tickLine={false} axisLine={false} />
                  <Tooltip content={<ChartTip />} cursor={{ fill: 'rgba(14, 90, 75, .05)' }} />
                  <Bar dataKey="votos" name="Votos" radius={[8, 8, 0, 0]} maxBarSize={70}>
                    {results.lists.map((list) => (
                      <Cell key={list.id} fill={list.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        <section className="card">
          <header className="card-head">
            <div>
              <h2>Participación por grado</h2>
              <p>Estudiantes que ya votaron</p>
            </div>
          </header>
          <div className="card-body">
            {results.byGrade.length === 0 && <p className="muted small">Sin grados registrados en el padrón.</p>}
            {results.byGrade.map((grade) => (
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
      </div>

      <section className="card">
        <header className="card-head">
          <div>
            <h2>Detalle del conteo</h2>
            <p>{isClosed ? 'Resultado oficial de la elección' : 'Resultado preliminar'}</p>
          </div>
          <StatusPill status={results.status} />
        </header>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Puesto</th>
                <th>Lista</th>
                <th className="hide-sm">Candidato a alcalde</th>
                <th>Votos</th>
                <th>Porcentaje</th>
              </tr>
            </thead>
            <tbody>
              {results.lists.map((list) => (
                <tr key={list.id} className={isClosed && results.winnerIds.includes(list.id) ? 'is-winner' : ''}>
                  <td>
                    <span className={`rank rank-${list.rank}`}>{list.rank}°</span>
                  </td>
                  <td>
                    <div className="list-cell">
                      <span className="list-cell-dot" style={{ background: list.color }} />
                      <strong>{list.name}</strong>
                    </div>
                  </td>
                  <td className="hide-sm">{mayorOf(list)}</td>
                  <td className="num">
                    <strong>{formatNumber(list.votes)}</strong>
                  </td>
                  <td>
                    <div className="pct-cell">
                      <span>{formatPct(list.pct)}</span>
                      <div className="mini-bar">
                        <span style={{ width: `${list.pct}%`, background: list.color }} />
                      </div>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {isClosed && (
        <>
          <div className="acta-toolbar">
            <div>
              <h2>Acta oficial</h2>
              <p className="muted small">Documento listo para imprimir o guardar como PDF.</p>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
              <Printer size={15} /> Imprimir acta
            </button>
          </div>

          <section className="acta">
            <header className="acta-head">
              <InstitutionLogo logo={results.logo} size={64} />
              <div className="acta-title">
                <p>{results.institutionName}</p>
                <h2>Acta oficial de escrutinio</h2>
                <span>{results.electionName}</span>
              </div>
            </header>

            <div className="acta-meta-grid">
              <div>
                <span>Apertura</span>
                <strong>{formatDateTime(results.openedAt)}</strong>
              </div>
              <div>
                <span>Cierre</span>
                <strong>{formatDateTime(results.closedAt)}</strong>
              </div>
              <div>
                <span>Padrón habilitado</span>
                <strong>{formatNumber(results.totalStudents)} estudiantes</strong>
              </div>
              <div>
                <span>Votos emitidos</span>
                <strong>{formatNumber(results.totalVotes)}</strong>
              </div>
              <div>
                <span>Participación</span>
                <strong>{formatPct(results.participation)}</strong>
              </div>
              <div>
                <span>Acta generada</span>
                <strong>{formatDateTime(results.generatedAt)}</strong>
              </div>
            </div>

            <p className="acta-text">
              El comité electoral de la {results.institutionName}, en ejercicio de sus funciones, deja
              constancia de los resultados del proceso de elección de Alcalde Escolar, realizado el{' '}
              {formatDateTime(results.closedAt)}, con la participación de {formatNumber(results.totalVotes)}{' '}
              estudiantes de un padrón habilitado de {formatNumber(results.totalStudents)}.
            </p>

            <table className="acta-table">
              <thead>
                <tr>
                  <th>Puesto</th>
                  <th>Lista</th>
                  <th>Candidato a alcalde</th>
                  <th>Votos</th>
                  <th>%</th>
                </tr>
              </thead>
              <tbody>
                {results.lists.map((list) => (
                  <tr key={list.id}>
                    <td>{list.rank}°</td>
                    <td>{list.name}</td>
                    <td>{mayorOf(list)}</td>
                    <td className="num">{formatNumber(list.votes)}</td>
                    <td className="num">{formatPct(list.pct)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <p className="acta-text">
              {results.totalVotes === 0
                ? 'No se registraron votos durante el proceso.'
                : winners.length > 1
                  ? `Como resultado del escrutinio, se declara empate en el primer lugar entre ${winners
                      .map((winner) => winner.name)
                      .join(' y ')}, por lo que el comité electoral deberá definir el procedimiento correspondiente.`
                  : `Habiendo obtenido la mayor votación, se proclama como lista ganadora a ${winners[0]?.name}, con ${formatNumber(
                      winners[0]?.votes
                    )} votos, equivalente al ${formatPct(winners[0]?.pct)} del total emitido.`}
            </p>

            <div className="acta-signatures">
              <div>
                <span className="signature-line" />
                <strong>Presidente del Comité Electoral</strong>
              </div>
              <div>
                <span className="signature-line" />
                <strong>Secretario(a)</strong>
              </div>
              <div>
                <span className="signature-line" />
                <strong>Miembro / Director(a)</strong>
              </div>
            </div>

            <footer className="acta-footer">
              <span>{results.institutionName}</span>
              <span>Documento generado por el sistema de votación · {formatDateTime(results.generatedAt)}</span>
            </footer>
          </section>
        </>
      )}

      <ConfirmDialog
        open={confirmClose}
        onClose={() => setConfirmClose(false)}
        onConfirm={closeElection}
        title="Cerrar la votación"
        confirmLabel="Cerrar votación"
        tone="danger"
        busy={busy}
      >
        <p>
          Se cerrará la votación y los resultados se publicarán como oficiales en la pantalla pública.
          Si fue un error, podrás reabrirla desde el panel con confirmación adicional.
        </p>
      </ConfirmDialog>
    </>
  );
}
