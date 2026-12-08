import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import {
  ExternalLink,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Trophy,
  Users,
  X
} from 'lucide-react';
import { api } from '../../api.js';
import { LiveContext } from '../../live.jsx';
import InstitutionLogo from '../../components/InstitutionLogo.jsx';
import Spinner from '../../components/Spinner.jsx';
import AdminLogin from './AdminLogin.jsx';
import Dashboard from './Dashboard.jsx';
import Students from './Students.jsx';
import Lists from './Lists.jsx';
import Results from './Results.jsx';
import SettingsPage from './Settings.jsx';

const NAV = [
  { to: '/admin', label: 'Panel', icon: LayoutDashboard, end: true },
  { to: '/admin/estudiantes', label: 'Estudiantes', icon: Users },
  { to: '/admin/listas', label: 'Listas', icon: ListChecks },
  { to: '/admin/resultados', label: 'Resultados', icon: Trophy },
  { to: '/admin/configuracion', label: 'Configuración', icon: Settings }
];

export default function AdminApp() {
  const [auth, setAuth] = useState('checking');
  const [config, setConfig] = useState(null);
  const [version, setVersion] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    let alive = true;
    Promise.allSettled([api('/admin/me'), api('/config')]).then(([me, cfg]) => {
      if (!alive) return;
      setAuth(me.status === 'fulfilled' ? 'yes' : 'no');
      if (cfg.status === 'fulfilled') setConfig(cfg.value);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const handler = () => setAuth('no');
    window.addEventListener('jp:unauthorized', handler);
    return () => window.removeEventListener('jp:unauthorized', handler);
  }, []);

  useEffect(() => {
    const handler = (event) => setConfig((current) => ({ ...(current || {}), ...event.detail }));
    window.addEventListener('jp:config-updated', handler);
    return () => window.removeEventListener('jp:config-updated', handler);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  /* Actualización en vivo: SSE en local; polling cada 4 s en la nube (Vercel no mantiene SSE). */
  useEffect(() => {
    if (auth !== 'yes') return undefined;
    const timer = window.setInterval(() => setVersion((value) => value + 1), 4000);
    return () => window.clearInterval(timer);
  }, [auth]);

  useEffect(() => {
    if (auth !== 'yes') return undefined;
    const host = window.location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1') return undefined;
    let pending = 0;
    const source = new EventSource('/api/admin/events');
    const onRefresh = () => {
      if (pending) return;
      pending = window.setTimeout(() => {
        pending = 0;
        setVersion((value) => value + 1);
      }, 700);
    };
    source.addEventListener('refresh', onRefresh);
    return () => {
      source.removeEventListener('refresh', onRefresh);
      source.close();
      if (pending) window.clearTimeout(pending);
    };
  }, [auth]);

  async function logout() {
    try {
      await api('/admin/logout', { method: 'POST' });
    } catch {
      /* la sesión pudo expirar */
    }
    setAuth('no');
  }

  if (auth === 'checking') {
    return (
      <div className="admin-splash">
        <InstitutionLogo logo={config?.logo} size={64} />
        <Spinner size={22} />
        <span>Cargando panel…</span>
      </div>
    );
  }

  if (auth === 'no') {
    return <AdminLogin config={config} onLogin={() => setAuth('yes')} />;
  }

  return (
    <LiveContext.Provider value={version}>
      <div className="admin-shell">
        {menuOpen && <div className="sidebar-overlay" onClick={() => setMenuOpen(false)} />}
        <aside className={`sidebar ${menuOpen ? 'is-open' : ''}`}>
          <div className="sidebar-brand">
            <InstitutionLogo logo={config?.logo} size={40} />
            <div className="sidebar-brand-text">
              <strong>{config?.institutionName || 'I.E. Jiménez Pimentel'}</strong>
              <span>Panel electoral</span>
            </div>
            <button type="button" className="sidebar-close" onClick={() => setMenuOpen(false)} aria-label="Cerrar menú">
              <X size={18} />
            </button>
          </div>

          <nav className="sidebar-nav">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => `nav-item ${isActive ? 'is-active' : ''}`}
              >
                <item.icon size={18} />
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          <div className="sidebar-card">
            <span className="sidebar-card-label">
              <ShieldCheck size={13} /> Página pública
            </span>
            <a href="/resultados" target="_blank" rel="noreferrer" className="sidebar-link">
              Ver resultados <ExternalLink size={14} />
            </a>
          </div>

          <button type="button" className="sidebar-logout" onClick={logout}>
            <LogOut size={17} /> Cerrar sesión
          </button>
        </aside>

        <div className="admin-main">
          <header className="admin-topbar">
            <button type="button" className="icon-btn" onClick={() => setMenuOpen(true)} aria-label="Abrir menú">
              <Menu size={20} />
            </button>
            <div className="admin-topbar-brand">
              <InstitutionLogo logo={config?.logo} size={28} />
              <strong>Panel electoral</strong>
            </div>
            <span className="topbar-live"><span className="status-dot is-live" /> En vivo</span>
          </header>
          <main className="admin-content">
            <Routes>
              <Route index element={<Dashboard />} />
              <Route path="estudiantes" element={<Students />} />
              <Route path="listas" element={<Lists />} />
              <Route path="resultados" element={<Results />} />
              <Route path="configuracion" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Routes>
          </main>
        </div>
      </div>
    </LiveContext.Provider>
  );
}
