const STATUS = {
  setup: { label: 'En preparación', tone: 'warning' },
  open: { label: 'Votación abierta', tone: 'success' },
  closed: { label: 'Votación finalizada', tone: 'neutral' }
};

export default function StatusPill({ status, live = false }) {
  const item = STATUS[status] || STATUS.setup;
  return (
    <span className={`badge badge-${item.tone} status-pill`}>
      <span className={`status-dot ${status === 'open' && live ? 'is-live' : ''}`} />
      {item.label}
    </span>
  );
}
