// Small helpers shared by the dashboard pages. All values are inserted as text, never as HTML.
const $ = (id) => document.getElementById(id);

function el(tag, props = {}, ...children) {
  const n = document.createElement(tag);
  Object.assign(n, props);
  for (const c of children) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
}

// JSON request; throws an Error with the server's message on failure.
async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// Sets a status line's text and its ok/err colour.
function setStatus(node, text, cls = '') {
  node.textContent = text;
  node.classList.remove('ok', 'err');
  if (cls) node.classList.add(cls);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const fmtTime = (iso) => new Date(iso).toLocaleString();

// Public address of the app (APP_URL), used for form links and embed code.
let appUrlPromise;
function getAppUrl() {
  appUrlPromise ??= api('GET', '/api/health')
    .then((h) => h.appUrl || location.origin)
    .catch(() => location.origin);
  return appUrlPromise;
}

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
    const old = button.textContent;
    button.textContent = 'Copied ✓';
    setTimeout(() => (button.textContent = old), 1500);
  } catch {
    prompt('Copy this:', text);
  }
}
