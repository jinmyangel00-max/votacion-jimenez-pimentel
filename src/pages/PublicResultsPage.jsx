import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Trophy, Users, Vote, TrendingUp } from 'lucide-react';
import { api, formatDateTime, formatNumber, formatPct } from '../api.js';
import InstitutionLogo from '../components/InstitutionLogo.jsx';
import CrestBackdrop from '../components/CrestBackdrop.jsx';
import AnimatedNumber from '../components/AnimatedNumber.jsx';
import Confetti from '../components/Confetti.jsx';
import Spinner from '../components/Spinner.jsx';

function mayorOf(list) {
  return (
    list.candidates?.find((candidate) => /alcalde/i.test(candidate.role) && !/vice/i.test(candidate.role))?.name ||
    list.candidates?.find((candidate) => candidate.name)?.name ||
    'Candidato por confirmar'
  );
}

function ResultStage({ results }) {
  const winners = results.lists.filter((list) => results.winnerIds.includes(list.id));
  return (
    <div className="public-results">
      <Confetti count={90} />
      <span className="public-kicker">
        <Trophy size={16} /> Resultados oficiales
      </span>
      <h1 className="public-title">{results.electionName}</h1>

      <div className="public-winner">
        <span className="public-winner-label">{winners.length > 1 ? 'Empate en el primer lugar' : 'Lista ganadora'}</span>
        {winners.length === 0 && <h2 className="public-winner-empty">Sin votos registrados</h2>}
        {winners.map((winner) => (
          <div className="public-winner-item" key={winner.id}>
            <h2 style={{ color: winner.color }}>{winner.name}</h2>
            <p>{mayorOf(winner)}</p>
          </div>
        ))}
      </div>

      <div className="public-bars">
        {results.lists.map((list) => (
          <div className="public-bar-row" key={list.id}>
            <div className="public-bar-head">
              <span className="public-dot" style={{ background: list.color }} />
              <strong>{list.name}</strong>
              <span className="public-bar-pct">{formatPct(list.pct)}</span>
              <span className="public-bar-votes">{formatNumber(list.votes)} votos</span>
            </div>
            <div className="public-bar">
              <span style={{ width: `${list.pct > 0 ? Math.max(1.5, list.pct) : 0}%`, background: list.color }} />
            </div>
          </div>
        ))}
      </div>

      <div className="public-stats">
        <div>
          <Users size={18} />
          <span>Padrón habilitado</span>
          <strong>{formatNumber(results.totalStudents)}</strong>
        </div>
        <div>
          <Vote size={18} />
          <span>Votos emitidos</span>
          <strong>{formatNumber(results.totalVotes)}</strong>
        </div>
        <div>
          <TrendingUp size={18} />
          <span>Participación</span>
          <strong>{formatPct(results.participation)}</strong>
        </div>
        <div>
          <Clock size={18} />
          <span>Cierre de votación</span>
          <strong>{formatDateTime(results.closedAt)}</strong>
        </div>
      </div>
    </div>
  );
}

function WaitingStage({ config }) {
  if (config?.status === 'open') {
    return (
      <div className="public-waiting">
        <div className="pulse-ring">
          <Vote size={40} />
        </div>
        <span className="public-kicker">Proceso electoral en curso</span>
        <h1>La votación está abierta</h1>
        <p>Los resultados oficiales se publicarán aquí en cuanto el comité electoral cierre la votación.</p>
        <span className="public-waiting-time">Inició {formatDateTime(config.openedAt)}</span>
      </div>
    );
  }
  if (config?.status === 'closed') {
    return (
      <div className="public-waiting">
        <Spinner size={30} />
        <h1>Preparando los resultados…</h1>
        <p>La votación finalizó. Esta pantalla se actualizará automáticamente.</p>
      </div>
    );
  }
  return (
    <div className="public-waiting">
      <div className="pulse-ring is-idle">
        <Clock size={38} />
      </div>
      <span className="public-kicker">Próximamente</span>
      <h1>El proceso electoral aún no comienza</h1>
      <p>Cuando el comité habilite la votación, esta pantalla mostrará el avance y los resultados finales.</p>
    </div>
  );
}

export default function PublicResultsPage() {
  const [config, setConfig] = useState(null);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState(null);

  const load = useCallback(async () => {
    try {
      const configData = await api('/config');
      setConfig(configData);
      if (configData.status === 'closed') {
        try {
          const data = await api('/results');
          setResults(data.results);
        } catch {
          setResults(null);
        }
      } else {
        setResults(null);
      }
      setLastUpdated(new Date().toISOString());
    } catch {
      /* mantiene la última vista disponible */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 12000);
    return () => window.clearInterval(timer);
  }, [load]);

  return (
    <div className="public-stage">
      <CrestBackdrop variant="dark" />
      <div className="public-glow" aria-hidden="true" />
      <header className="public-head anim-rise">
        <span className="crest-ring crest-float">
          <InstitutionLogo logo={config?.logo} size={54} />
        </span>
        <div className="public-head-text">
          <strong>{config?.institutionName || 'I.E. Jiménez Pimentel'}</strong>
          <span>{config?.electionName || 'Elecciones de Alcalde Escolar'}</span>
        </div>
        <span className={`public-status public-status-${config?.status || 'setup'}`}>
          <span className="status-dot" />
          {config?.status === 'open' ? 'En votación' : config?.status === 'closed' ? 'Finalizada' : 'Próximamente'}
        </span>
      </header>

      <main className="public-main">
        {loading ? (
          <div className="public-loading">
            <Spinner size={30} />
            <span>Cargando…</span>
          </div>
        ) : results ? (
          <ResultStage results={results} />
        ) : (
          <WaitingStage config={config} />
        )}
      </main>

      <footer className="public-foot">
        <Link to="/">Volver al inicio</Link>
        <span>Actualización automática{lastUpdated ? ` · ${formatDateTime(lastUpdated)}` : ''}</span>
      </footer>
    </div>
  );
}
