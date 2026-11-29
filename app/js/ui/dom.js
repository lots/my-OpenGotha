const ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

export function inputValue(value) {
  return escapeHtml(value ?? '');
}

export function formatDate(value) {
  return value ? escapeHtml(value) : '<span class="faint">—</span>';
}
