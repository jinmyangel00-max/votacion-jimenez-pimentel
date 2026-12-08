import { useEffect, useState } from 'react';
import { Camera, Check, ImagePlus, ListChecks, Plus, Save, Trash2 } from 'lucide-react';
import { api } from '../../api.js';
import { useToast } from '../../components/Toast.jsx';
import Notice from '../../components/Notice.jsx';
import Spinner from '../../components/Spinner.jsx';

const COLOR_PRESETS = ['#2F6FED', '#D64545', '#1F9D63', '#E08A1E', '#7C3AED', '#0891B2', '#C026D3', '#4B5563'];

/* Lee una imagen, la recorta cuadrada (para fotos) o la ajusta (para símbolos) y devuelve dataURL JPEG/PNG. */
function processImage(file, { square = false, max = 480 } = {}) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) return reject(new Error('El archivo debe ser una imagen.'));
    if (file.size > 8 * 1024 * 1024) return reject(new Error('La imagen supera los 8 MB.'));
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (square) {
          const side = Math.min(image.width, image.height);
          const size = Math.min(side, max);
          canvas.width = size;
          canvas.height = size;
          const sx = (image.width - side) / 2;
          const sy = (image.height - side) / 2;
          ctx.drawImage(image, sx, sy, side, side, 0, 0, size, size);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
        } else {
          const scale = Math.min(1, max / Math.max(image.width, image.height));
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
          const isPng = file.type === 'image/png';
          resolve(canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.92));
        }
      };
      image.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      image.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
}

export default function Lists() {
  const [lists, setLists] = useState([]);
  const [original, setOriginal] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const toast = useToast();

  useEffect(() => {
    let alive = true;
    api('/admin/lists')
      .then((data) => {
        if (!alive) return;
        setLists(data.lists);
        setOriginal(data.lists);
      })
      .catch((err) => toast.error('No se pudieron cargar las listas', err.message))
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [toast]);

  function update(index, patch) {
    setLists((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function updateCandidate(listIndex, candidateIndex, patch) {
    setLists((current) =>
      current.map((item, i) =>
        i === listIndex
          ? {
              ...item,
              candidates: item.candidates.map((candidate, ci) =>
                ci === candidateIndex ? { ...candidate, ...patch } : candidate
              )
            }
          : item
      )
    );
  }

  function addCandidate(listIndex) {
    setLists((current) =>
      current.map((item, i) =>
        i === listIndex ? { ...item, candidates: [...item.candidates, { role: '', name: '' }] } : item
      )
    );
  }

  function removeCandidate(listIndex, candidateIndex) {
    setLists((current) =>
      current.map((item, i) =>
        i === listIndex
          ? { ...item, candidates: item.candidates.filter((_, ci) => ci !== candidateIndex) }
          : item
      )
    );
  }

  async function handleCandidatePhoto(listIndex, candidateIndex, file) {
    if (!file) return;
    try {
      const photo = await processImage(file, { square: true, max: 420 });
      updateCandidate(listIndex, candidateIndex, { photo });
    } catch (err) {
      toast.error('No se pudo subir la foto', err.message);
    }
  }

  async function handleSymbol(listIndex, file) {
    if (!file) return;
    try {
      const symbol = await processImage(file, { square: false, max: 360 });
      update(listIndex, { symbol });
    } catch (err) {
      toast.error('No se pudo subir el símbolo', err.message);
    }
  }

  async function saveList(list) {
    setSavingId(list.id);
    try {
      await api(`/admin/lists/${list.id}`, {
        method: 'PUT',
        body: {
          name: list.name,
          slogan: list.slogan,
          color: list.color,
          symbol: list.symbol || '',
          number: list.number ?? null,
          candidates: list.candidates
        }
      });
      setOriginal((current) => current.map((item) => (item.id === list.id ? list : item)));
      toast.success('Lista guardada', `Los datos de ${list.name} se actualizaron.`);
    } catch (err) {
      toast.error('No se pudo guardar la lista', err.message);
    } finally {
      setSavingId(null);
    }
  }

  if (loading) {
    return (
      <div className="page-loading">
        <Spinner size={24} /> Cargando listas…
      </div>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Configuración electoral</p>
          <h1>Listas y candidatos</h1>
          <p className="page-sub">Personaliza las 3 listas que aparecerán en la boleta.</p>
        </div>
      </div>

      <Notice tone="info">
        Los cambios de nombre, lema o color no afectan los votos ya emitidos. Cada voto queda asociado a la lista elegida.
      </Notice>

      <div className="lists-grid">
        {lists.map((list, index) => {
          const base = original.find((item) => item.id === list.id);
          const dirty = base ? JSON.stringify(base) !== JSON.stringify(list) : false;
          const candidateCount = list.candidates.filter((candidate) => candidate.name).length;
          return (
            <article className="card list-editor" key={list.id} style={{ '--list-color': list.color }}>
              <header className="list-editor-head">
                <span className="list-number" style={{ background: list.color }}>
                  {index + 1}
                </span>
                <div className="list-editor-title">
                  <h3>{list.name || `Lista ${index + 1}`}</h3>
                  <p>{candidateCount} candidato{candidateCount === 1 ? '' : 's'} con nombre</p>
                </div>
                {dirty && <span className="badge badge-warning">Sin guardar</span>}
              </header>

              <div className="card-body form-stack">
                <div className="field">
                  <label htmlFor={`list-name-${list.id}`}>Nombre de la lista</label>
                  <input
                    id={`list-name-${list.id}`}
                    className="input"
                    value={list.name}
                    onChange={(event) => update(index, { name: event.target.value })}
                    maxLength={60}
                  />
                </div>

                <div className="field">
                  <label htmlFor={`list-slogan-${list.id}`}>Lema o eslogan</label>
                  <input
                    id={`list-slogan-${list.id}`}
                    className="input"
                    value={list.slogan}
                    onChange={(event) => update(index, { slogan: event.target.value })}
                    placeholder="Opcional"
                    maxLength={160}
                  />
                </div>

                <div className="form-row">
                  <div className="field">
                    <label htmlFor={`list-number-${list.id}`}>Número de lista</label>
                    <input
                      id={`list-number-${list.id}`}
                      className="input"
                      type="number"
                      min="1"
                      max="99"
                      value={list.number ?? ''}
                      onChange={(event) => {
                        const v = event.target.value === '' ? null : Number(event.target.value);
                        update(index, { number: v });
                      }}
                      placeholder={String(index + 1)}
                    />
                    <small className="muted">Es el número que verá el alumno en la boleta.</small>
                  </div>
                  <div className="field">
                    <span className="field-label">Símbolo de la lista</span>
                    <div className="symbol-box">
                      {list.symbol ? (
                        <img src={list.symbol} alt="Símbolo de la lista" className="symbol-preview" />
                      ) : (
                        <span className="symbol-empty"><ImagePlus size={18} /></span>
                      )}
                      <div className="row-wrap">
                        <label className="btn btn-secondary btn-sm">
                          <ImagePlus size={15} /> Subir símbolo
                          <input
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(event) => {
                              handleSymbol(index, event.target.files?.[0]);
                              event.target.value = '';
                            }}
                          />
                        </label>
                        {list.symbol && (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => update(index, { symbol: '' })}>
                            Quitar
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="field">
                  <span className="field-label">Color de la lista</span>
                  <div className="color-row">
                    {COLOR_PRESETS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        className={`color-swatch ${list.color.toLowerCase() === color.toLowerCase() ? 'is-active' : ''}`}
                        style={{ background: color }}
                        onClick={() => update(index, { color })}
                        aria-label={`Usar color ${color}`}
                      >
                        {list.color.toLowerCase() === color.toLowerCase() && <Check size={13} />}
                      </button>
                    ))}
                    <label className="color-custom" title="Color personalizado">
                      <input type="color" value={list.color} onChange={(event) => update(index, { color: event.target.value })} />
                      <Plus size={14} />
                    </label>
                  </div>
                </div>

                <div className="field">
                  <span className="field-label">Candidatos</span>
                  <div className="candidate-list">
                    {list.candidates.map((candidate, candidateIndex) => (
                      <div className="candidate-row candidate-row-photo" key={candidateIndex}>
                        <div className="candidate-photo-cell">
                          {candidate.photo ? (
                            <img src={candidate.photo} alt={candidate.name || 'Foto del candidato'} className="candidate-photo-preview" />
                          ) : (
                            <span className="candidate-photo-empty"><Camera size={18} /></span>
                          )}
                          <label className="btn btn-secondary btn-sm candidate-photo-btn">
                            <Camera size={14} /> {candidate.photo ? 'Cambiar' : 'Foto'}
                            <input
                              type="file"
                              accept="image/*"
                              hidden
                              onChange={(event) => {
                                handleCandidatePhoto(index, candidateIndex, event.target.files?.[0]);
                                event.target.value = '';
                              }}
                            />
                          </label>
                          {candidate.photo && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              onClick={() => updateCandidate(index, candidateIndex, { photo: '' })}
                            >
                              Quitar
                            </button>
                          )}
                        </div>
                        <input
                          className="input"
                          value={candidate.role}
                          onChange={(event) => updateCandidate(index, candidateIndex, { role: event.target.value })}
                          placeholder="Cargo (Alcalde)"
                          maxLength={60}
                        />
                        <input
                          className="input"
                          value={candidate.name}
                          onChange={(event) => updateCandidate(index, candidateIndex, { name: event.target.value })}
                          placeholder="Nombre completo"
                          maxLength={80}
                        />
                        <button
                          type="button"
                          className="icon-btn danger"
                          onClick={() => removeCandidate(index, candidateIndex)}
                          aria-label="Quitar candidato"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                    {list.candidates.length === 0 && <p className="muted small">Aún no hay candidatos en esta lista.</p>}
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => addCandidate(index)}
                    disabled={list.candidates.length >= 10}
                  >
                    <Plus size={15} /> Agregar candidato
                  </button>
                </div>

                <footer className="list-editor-foot">
                  <span className="muted small">Los votos ya emitidos se mantienen.</span>
                  <button type="button" className="btn btn-primary" disabled={!dirty || savingId === list.id} onClick={() => saveList(list)}>
                    {savingId === list.id ? <Spinner size={16} /> : <Save size={16} />} Guardar lista
                  </button>
                </footer>
              </div>
            </article>
          );
        })}
      </div>

      {lists.length === 0 && (
        <div className="empty-state card">
          <ListChecks size={26} />
          <strong>No hay listas configuradas</strong>
        </div>
      )}
    </>
  );
}
