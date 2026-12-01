// Email history dashboard (dashboard.html). All values are inserted as text, never as HTML.
const PAGE = 100;
let offset = 0;
let total = 0;
let debounce;

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const n = document.createElement(tag);
  Object.assign(n, props);
  for (const c of children) n.append(c);
  return n;
};
const fmtTime = (iso) => new Date(iso).toLocaleString();
const list = (arr) => (arr && arr.length ? arr.join(', ') : '—');

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
  return res.json();
}

async function loadStats() {
  try {
    const s = await getJSON('/api/stats');
    $('s-total').textContent = s.total;
    $('s-sent').textContent = s.sent;
    $('s-failed').textContent = s.failed;
    $('s-today').textContent = s.today;
  } catch (err) {
    console.error(err);
  }
}

function detailRow(e) {
  const dl = el('dl');
  const add = (label, value, cls) =>
    dl.append(el('dt', { textContent: label }), el('dd', { textContent: value, className: cls || '' }));
  add('Sent at', fmtTime(e.created_at));
  add('To', list(e.recipients));
  add('CC', list(e.cc));
  add('Subject', e.subject);
  add('Status', e.status);
  if (e.message_id) add('Message ID', e.message_id);
  if (e.status === 'sent') {
    add('Accepted', list(e.accepted));
    add('Rejected', list(e.rejected));
  }
  if (e.error) add('Error', e.error, 'error');
  const td = el('td', { colSpan: 4 }, el('div', { className: 'detail' }, dl, el('pre', { textContent: e.body })));
  return el('tr', { className: 'detail' }, td);
}

function render(rows) {
  const tbody = $('rows');
  tbody.replaceChildren();
  $('empty').hidden = rows.length > 0;
  $('empty').textContent = 'No emails found.';
  for (const e of rows) {
    const tr = el(
      'tr',
      { className: 'row', tabIndex: 0 },
      el('td', { className: 'time', textContent: fmtTime(e.created_at) }),
      el('td', { className: 'to', textContent: list(e.recipients), title: list(e.recipients) }),
      el('td', { className: 'subject', textContent: e.subject, title: e.subject }),
      el('td', {}, el('span', { className: `badge ${e.status}`, textContent: e.status === 'sent' ? 'Sent' : 'Failed' })),
    );
    let detail = null;
    const toggle = () => {
      if (detail) {
        detail.remove();
        detail = null;
      } else {
        detail = detailRow(e);
        tr.after(detail);
      }
    };
    tr.addEventListener('click', toggle);
    tr.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        toggle();
      }
    });
    tbody.append(tr);
  }
  const from = total ? offset + 1 : 0;
  const to = Math.min(offset + rows.length, total);
  $('range').textContent = `Showing ${from}–${to} of ${total}`;
  $('prev').disabled = offset === 0;
  $('next').disabled = offset + PAGE >= total;
}

async function loadEmails() {
  const params = new URLSearchParams({ limit: PAGE, offset });
  const q = $('q').value.trim();
  const status = $('status').value;
  if (q) params.set('q', q);
  if (status) params.set('status', status);
  try {
    const data = await getJSON(`/api/emails?${params}`);
    total = data.total;
    render(data.rows);
  } catch (err) {
    $('rows').replaceChildren();
    $('empty').hidden = false;
    $('empty').textContent = `Could not load emails: ${err.message}`;
  }
}

function reload() {
  loadStats();
  loadEmails();
}

$('q').addEventListener('input', () => {
  clearTimeout(debounce);
  debounce = setTimeout(() => {
    offset = 0;
    loadEmails();
  }, 300);
});
$('status').addEventListener('change', () => {
  offset = 0;
  loadEmails();
});
$('refresh').addEventListener('click', reload);
$('prev').addEventListener('click', () => {
  offset = Math.max(0, offset - PAGE);
  loadEmails();
});
$('next').addEventListener('click', () => {
  offset += PAGE;
  loadEmails();
});

reload();
