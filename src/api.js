export class ApiError extends Error {
  constructor(message, code, status) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export async function api(path, options = {}) {
  const { method = 'GET', body, signal } = options;
  const headers = {};
  let payload = body;
  if (body !== undefined && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const response = await fetch(`/api${path}`, {
    method,
    headers,
    body: payload,
    credentials: 'same-origin',
    signal
  });
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (response.status === 401 && path.startsWith('/admin') && path !== '/admin/login') {
    window.dispatchEvent(new Event('jp:unauthorized'));
  }
  if (!response.ok || data?.ok === false) {
    throw new ApiError(data?.message || 'No se pudo completar la operación.', data?.code || 'ERROR', response.status);
  }
  return data;
}

export async function uploadFile(path, file) {
  const form = new FormData();
  form.append('file', file);
  return api(path, { method: 'POST', body: form });
}

const numberFormatter = new Intl.NumberFormat('es-PE');

export function formatNumber(value) {
  return numberFormatter.format(Number(value) || 0);
}

export function formatPct(value) {
  return `${Number(value || 0).toLocaleString('es-PE', { maximumFractionDigits: 1 })}%`;
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDateLong(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('es-PE', { dateStyle: 'long' });
}

export function formatTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
}

export function relativeTime(value) {
  if (!value) return '';
  const diff = Date.now() - new Date(value).getTime();
  if (Number.isNaN(diff)) return '';
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'hace un momento';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `hace ${days} d`;
}

export function gradeText(student) {
  if (!student) return '';
  const grade = student.grade ? `${student.grade}°` : '';
  return [grade, student.section].filter(Boolean).join(' ') || 'Sin grado';
}

export function initials(name) {
  return String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toUpperCase();
}

export function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || '';
}
