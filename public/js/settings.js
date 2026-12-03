// Settings page: recipients (add / edit / delete / resend), CC list, and read-only configuration.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const n = document.createElement(tag);
  Object.assign(n, props);
  for (const c of children) n.append(c);
  return n;
};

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

function setStatusEl(node, text, cls = '') {
  node.textContent = text;
  node.className = `${node.className.split(' ').filter((c) => c !== 'ok' && c !== 'err').join(' ')} ${cls}`.trim();
}

/* ======================= Recipients ======================= */
let recipients = [];
let editingId = null;
const rcptStatus = (text, cls) => setStatusEl($('rcpt-status'), text, cls);

function afterSave(result, verb) {
  if (result.verificationError) {
    rcptStatus(`${verb}, but the verification email failed: ${result.verificationError}. Use "Resend" to try again.`, 'err');
  } else if (result.recipient.status === 'pending') {
    rcptStatus(`${verb}. A verification email was sent to ${result.recipient.email}.`, 'ok');
  } else {
    rcptStatus(`${verb}.`, 'ok');
  }
}

function statusBadge(r) {
  return r.status === 'verified'
    ? el('span', { className: 'badge sent', textContent: 'Verified' })
    : el('span', { className: 'badge pending', textContent: 'Pending' });
}

function viewRow(r) {
  const actions = el('div', { className: 'row-actions' });
  if (r.status === 'pending') {
    const resend = el('button', { className: 'btn small', type: 'button', textContent: 'Resend' });
    resend.addEventListener('click', async () => {
      resend.disabled = true;
      try {
        await api('POST', `/api/recipients/${r.id}/resend`);
        rcptStatus(`Verification email sent again to ${r.email}.`, 'ok');
        await loadRecipients();
      } catch (err) {
        rcptStatus(err.message, 'err');
        resend.disabled = false;
      }
    });
    actions.append(resend);
  }
  const edit = el('button', { className: 'btn small', type: 'button', textContent: 'Edit' });
  edit.addEventListener('click', () => {
    editingId = r.id;
    renderRecipients();
  });
  const del = el('button', { className: 'btn small danger', type: 'button', textContent: 'Delete' });
  del.addEventListener('click', async () => {
    if (!confirm(`Delete ${r.email}? They will no longer receive emails.`)) return;
    try {
      await api('DELETE', `/api/recipients/${r.id}`);
      rcptStatus(`Deleted ${r.email}.`, 'ok');
      await loadRecipients();
    } catch (err) {
      rcptStatus(err.message, 'err');
    }
  });
  actions.append(edit, del);

  const statusCell = el('td', {}, statusBadge(r));
  if (r.status === 'pending' && r.verification_sent_at) {
    statusCell.append(el('div', { className: 'hint', textContent: `sent ${new Date(r.verification_sent_at).toLocaleString()}` }));
  }

  return el(
    'tr',
    {},
    el('td', { textContent: r.name || '—' }),
    el('td', { className: 'email-cell', textContent: r.email }),
    statusCell,
    activeCell(r),
    el('td', { className: 'actions-col' }, actions),
  );
}

// Checkbox that switches whether the recipient receives emails from the send page.
function activeCell(r) {
  const cb = el('input', { type: 'checkbox', checked: r.active });
  cb.setAttribute('aria-label', `Send emails to ${r.email}`);
  cb.addEventListener('change', async () => {
    cb.disabled = true;
    try {
      await api('PATCH', `/api/recipients/${r.id}/active`, { active: cb.checked });
      rcptStatus(`${r.email} ${cb.checked ? 'will' : 'will no longer'} receive emails.`, 'ok');
      await loadRecipients();
    } catch (err) {
      rcptStatus(err.message, 'err');
      cb.checked = !cb.checked;
      cb.disabled = false;
    }
  });
  const cell = el('td', {}, cb);
  if (r.active && r.status === 'pending') cell.append(el('div', { className: 'hint', textContent: 'after verifying' }));
  return cell;
}

function editRow(r) {
  const name = el('input', { type: 'text', value: r.name, maxLength: 100, ariaLabel: 'Name', className: 'cell-input' });
  const email = el('input', { type: 'email', value: r.email, ariaLabel: 'Email', className: 'cell-input' });
  const save = el('button', { className: 'btn small primary', type: 'button', textContent: 'Save' });
  const cancel = el('button', { className: 'btn small', type: 'button', textContent: 'Cancel' });

  const doSave = async () => {
    const newEmail = email.value.trim();
    if (!EMAIL_RE.test(newEmail)) return rcptStatus('Enter a valid email address.', 'err');
    if (newEmail.toLowerCase() !== r.email.toLowerCase() &&
        !confirm(`Change the address to ${newEmail}? It will need to be verified again.`)) return;
    save.disabled = true;
    try {
      const result = await api('PUT', `/api/recipients/${r.id}`, { name: name.value.trim(), email: newEmail });
      editingId = null;
      afterSave(result, 'Saved');
      await loadRecipients();
    } catch (err) {
      rcptStatus(err.message, 'err');
      save.disabled = false;
    }
  };
  save.addEventListener('click', doSave);
  cancel.addEventListener('click', () => {
    editingId = null;
    renderRecipients();
  });
  for (const input of [name, email]) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); doSave(); }
      if (e.key === 'Escape') { editingId = null; renderRecipients(); }
    });
  }
  setTimeout(() => name.focus(), 0);

  return el(
    'tr',
    { className: 'editing' },
    el('td', {}, name),
    el('td', {}, email),
    el('td', {}, statusBadge(r)),
    el('td', {}, el('input', { type: 'checkbox', checked: r.active, disabled: true })),
    el('td', { className: 'actions-col' }, el('div', { className: 'row-actions' }, save, cancel)),
  );
}

function renderRecipients() {
  const tbody = $('rcpt-rows');
  tbody.replaceChildren(...recipients.map((r) => (r.id === editingId ? editRow(r) : viewRow(r))));
  $('rcpt-empty').hidden = recipients.length > 0;
}

async function loadRecipients() {
  try {
    recipients = await api('GET', '/api/recipients');
    renderRecipients();
  } catch (err) {
    rcptStatus(`Could not load recipients: ${err.message}`, 'err');
  }
}

$('rcpt-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('rcpt-email').value.trim();
  const name = $('rcpt-name').value.trim();
  if (!EMAIL_RE.test(email)) return rcptStatus('Enter a valid email address.', 'err');
  const btn = e.submitter || $('rcpt-form').querySelector('button');
  btn.disabled = true;
  rcptStatus('Adding and sending verification email…');
  try {
    const result = await api('POST', '/api/recipients', { name, email });
    $('rcpt-form').reset();
    afterSave(result, 'Added');
    await loadRecipients();
  } catch (err) {
    rcptStatus(err.message, 'err');
  } finally {
    btn.disabled = false;
  }
});

/* ======================= CC list ======================= */
let saved = [];   // what the server has
let current = []; // what is shown (may include unsaved changes)
const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const ccStatus = (text, cls) => setStatusEl($('status'), text, cls);

function renderCc() {
  const list = $('cc-list');
  list.replaceChildren();
  for (const addr of current) {
    const remove = el('button', { type: 'button', className: 'chip-remove', textContent: '×' });
    remove.setAttribute('aria-label', `Remove ${addr}`);
    remove.addEventListener('click', () => {
      current = current.filter((a) => a !== addr);
      renderCc();
    });
    list.append(el('li', { className: 'chip' }, addr, remove));
  }
  $('cc-empty').hidden = current.length > 0;
  const dirty = !sameList(current, saved);
  $('save').disabled = !dirty;
  if (dirty) ccStatus('Unsaved changes');
}

async function loadCc() {
  try {
    saved = (await api('GET', '/api/settings')).cc;
    current = [...saved];
    renderCc();
    ccStatus('');
  } catch (err) {
    ccStatus(`Could not load settings: ${err.message}`, 'err');
  }
}

$('add-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const parts = $('cc-input').value.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
  const bad = parts.filter((p) => !EMAIL_RE.test(p));
  if (bad.length) return ccStatus(`Not a valid address: ${bad.join(', ')}`, 'err');
  const have = new Set(current.map((a) => a.toLowerCase()));
  for (const p of parts) {
    if (!have.has(p.toLowerCase())) {
      current.push(p);
      have.add(p.toLowerCase());
    }
  }
  $('cc-input').value = '';
  renderCc();
});

$('save').addEventListener('click', async () => {
  $('save').disabled = true;
  ccStatus('Saving…');
  try {
    saved = (await api('PUT', '/api/settings', { cc: current })).cc;
    current = [...saved];
    renderCc();
    ccStatus('Saved', 'ok');
  } catch (err) {
    ccStatus(err.message, 'err');
    $('save').disabled = false;
  }
});

window.addEventListener('beforeunload', (e) => {
  if (!sameList(current, saved) || editingId !== null) e.preventDefault();
});

/* ======================= Configuration (read-only) ======================= */
function configGroup(title, rows) {
  const dl = el('dl', { className: 'config-list' });
  for (const [label, value, cls] of rows) {
    dl.append(el('dt', { textContent: label }), el('dd', { textContent: value ?? '—', className: cls || '' }));
  }
  return el('div', { className: 'config-group' }, el('h3', { textContent: title }), dl);
}

async function loadConfig() {
  const box = $('config');
  try {
    const c = await api('GET', '/api/config');
    const set = (b) => (b ? ['Set', 'ok'] : ['Not set', 'err']);
    const [smtpPass, smtpPassCls] = set(c.smtp.passwordSet);
    const [loginPass, loginPassCls] = set(c.login.passwordSet);
    const local = /\/\/(localhost|127\.0\.0\.1)\b/.test(c.app.appUrl);
    box.replaceChildren(
      configGroup('Email server (SMTP)', [
        ['Status', c.smtp.configured ? 'Configured' : 'Not configured', c.smtp.configured ? 'ok' : 'err'],
        ['Host', c.smtp.host],
        ['Port', String(c.smtp.port)],
        ['Secure (TLS)', c.smtp.secure ? 'Yes' : 'No'],
        ['Username', c.smtp.user],
        ['From address', c.smtp.from],
        ['Password', smtpPass, smtpPassCls],
      ]),
      configGroup('Database', c.database
        ? [['Host', c.database.host], ['Port', c.database.port], ['Database', c.database.database], ['User', c.database.user]]
        : [['Status', 'Not configured', 'err']]),
      configGroup('App', [
        ['Port', String(c.app.port)],
        ['Link address (APP_URL)', c.app.appUrl + (local ? ' (only works on this computer)' : ''), local ? 'warn' : ''],
        ['Login username', c.login.user],
        ['Login password', loginPass, loginPassCls],
      ]),
    );
  } catch (err) {
    box.replaceChildren(el('p', { className: 'err', textContent: `Could not load configuration: ${err.message}` }));
  }
}

loadRecipients();
loadCc();
loadConfig();
