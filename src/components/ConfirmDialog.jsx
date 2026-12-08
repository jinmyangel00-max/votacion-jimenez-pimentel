import { useEffect, useState } from 'react';
import Modal from './Modal.jsx';

export default function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  children,
  confirmLabel = 'Confirmar',
  tone = 'primary',
  requireText,
  busy = false
}) {
  const [text, setText] = useState('');

  useEffect(() => {
    if (open) setText('');
  }, [open]);

  const canConfirm = !requireText || text.trim() === requireText;

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title={title}
      size="sm"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancelar
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
            disabled={!canConfirm || busy}
            onClick={onConfirm}
          >
            {busy ? 'Procesando…' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="confirm-body">{children}</div>
      {requireText && (
        <div className="field" style={{ marginTop: 18 }}>
          <label htmlFor="confirm-text">
            Escribe <strong>{requireText}</strong> para confirmar
          </label>
          <input
            id="confirm-text"
            className="input"
            value={text}
            onChange={(event) => setText(event.target.value)}
            autoFocus
            autoComplete="off"
          />
        </div>
      )}
    </Modal>
  );
}
