import { Delete, CornerDownLeft } from 'lucide-react';

/* Teclado numérico en pantalla: sirve con clic/tap y con el teclado físico (el input conserva foco). */
export default function DniKeypad({ onKey, onDelete, onSubmit, disabled = false }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  return (
    <div className="keypad" aria-label="Teclado numérico">
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          className="keypad-key"
          disabled={disabled}
          onClick={() => onKey(k)}
          aria-label={`Tecla ${k}`}
        >
          {k}
        </button>
      ))}
      <button type="button" className="keypad-key keypad-del" disabled={disabled} onClick={onDelete} aria-label="Borrar último dígito">
        <Delete size={20} />
      </button>
      <button type="button" className="keypad-key" disabled={disabled} onClick={() => onKey('0')} aria-label="Tecla 0">
        0
      </button>
      <button type="button" className="keypad-key keypad-go" disabled={disabled} onClick={onSubmit} aria-label="Buscar">
        <CornerDownLeft size={20} />
      </button>
    </div>
  );
}
