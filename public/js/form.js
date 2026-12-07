// One form's page (form.html?id=N): submissions, field builder, recipients, CC list and settings.
const params = new URLSearchParams(location.search);
const FORM_ID = Number(params.get('id'));
let form = null;
let appUrl = location.origin;

const FIELD_TYPES = [
  ['text', 'Short text'],
  ['textarea', 'Long text'],
  ['email', 'Email'],
  ['tel', 'Phone'],
  ['number', 'Number'],
  ['date', 'Date'],
  ['select', 'Dropdown'],
  ['checkbox', 'Checkbox'],
];

/* ======================= Header and tabs ======================= */
function renderHeader() {
  document.title = `${form.name} · Form`;
  $('form-title').textContent = form.name;
  const link = `${appUrl}/f/${form.slug}`;
  $('public-link').href = link;
  $('public-link').textContent = link;
  $('preview-link').href = link;
  $('slug-prefix').textContent = `${appUrl}/f/`;
  const badge = $('accepting-badge');
  badge.className = `badge ${form.accepting ? 'sent' : 'pending'}`;
  badge.textContent = form.accepting ? 'Accepting responses' : 'Closed';
  $('form-links').hidden = false;
}

$('copy-link').addEventListener('click', (e) => copyText(`${appUrl}/f/${form.slug}`, e.currentTarget));
$('copy-embed').addEventListener('click', (e) =>
  copyText(
    `<iframe src="${appUrl}/f/${form.slug}" title="${form.name.replace(/"/g, '&quot;')}" style="width:100%;max-width:640px;height:720px;border:0"></iframe>`,
    e.currentTarget,
  ),
);

// A ready-to-paste fetch() call for posting this form from a custom UI, using its current field keys.
function apiExample() {
  const sample = { text: 'Jane Doe', email: 'jane@example.com', tel: '+1 555 0100', number: '1', date: '2026-01-31', textarea: 'Hello…', checkbox: true };
  const body = Object.fromEntries(form.fields.map((f) => [f.key, f.type === 'select' ? f.options[0] : sample[f.type] ?? '']));
  return `// Fields: ${form.fields.map((f) => `${f.key} (${f.type}${f.required ? ', required' : ''})`).join(', ')}
const res = await fetch('${appUrl}/api/public/forms/${form.slug}', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(${JSON.stringify(body, null, 2).replace(/\n/g, '\n  ')}),
});
const result = await res.json();
// 200 → { ok: true, message }
// 400 → { ok: false, error, errors: { fieldKey: 'message' } }
// 404 form closed or missing · 429 too many submissions
`;
}
$('copy-api').addEventListener('click', (e) => copyText(apiExample(), e.currentTarget));

function showTab(name) {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  if (!tabs.some((t) => t.dataset.tab === name)) name = 'submissions';
  for (const t of tabs) t.setAttribute('aria-selected', String(t.dataset.tab === name));
  for (const p of document.querySelectorAll('.tab-panel')) p.hidden = p.dataset.panel !== name;
  history.replaceState(null, '', `#${name}`);
}
for (const t of document.querySelectorAll('[role="tab"]')) t.addEventListener('click', () => showTab(t.dataset.tab));

/* ======================= Submissions ======================= */
async function loadStats() {
  try {
    const s = await api('GET', `/api/stats?formId=${FORM_ID}`);
    for (const k of ['total', 'sent', 'failed', 'today']) $(`s-${k}`).textContent = s[k];
  } catch (err) {
    console.error(err);
  }
}

/* ======================= Fields ======================= */
let fields = [];
let savedFieldsJson = '';
const fieldsStatus = (text, cls) => setStatus($('fields-status'), text, cls);
const fieldsDirty = () => JSON.stringify(fields) !== savedFieldsJson;

function setSavedFields(list) {
  fields = list.map((f) => ({ ...f, options: [...(f.options ?? [])] }));
  savedFieldsJson = JSON.stringify(fields);
}

function onFieldsChanged() {
  $('save-fields').disabled = !fieldsDirty();
  fieldsStatus(fieldsDirty() ? 'Unsaved changes' : '');
}

function fieldRow(f, i) {
  const label = el('input', { type: 'text', value: f.label, maxLength: 100, placeholder: 'Label, e.g. Phone number', className: 'cell-input' });
  label.setAttribute('aria-label', `Field ${i + 1} label`);
  label.addEventListener('input', () => {
    f.label = label.value;
    onFieldsChanged();
  });

  const type = el('select', { className: 'cell-input' }, ...FIELD_TYPES.map(([v, t]) => el('option', { value: v, textContent: t, selected: v === f.type })));
  type.setAttribute('aria-label', `Field ${i + 1} type`);
  type.addEventListener('change', () => {
    f.type = type.value;
    renderFields();
    onFieldsChanged();
  });

  const required = el('input', { type: 'checkbox', checked: f.required });
  required.addEventListener('change', () => {
    f.required = required.checked;
    onFieldsChanged();
  });

  const placeholder = el('input', {
    type: 'text',
    value: f.placeholder ?? '',
    maxLength: 200,
    placeholder: f.type === 'select' ? 'First choice text, e.g. Choose…' : 'Placeholder (optional)',
    className: 'cell-input',
  });
  placeholder.setAttribute('aria-label', `Field ${i + 1} placeholder`);
  placeholder.addEventListener('input', () => {
    f.placeholder = placeholder.value;
    onFieldsChanged();
  });

  const move = (delta) => {
    const j = i + delta;
    if (j < 0 || j >= fields.length) return;
    [fields[i], fields[j]] = [fields[j], fields[i]];
    renderFields();
    onFieldsChanged();
  };
  const up = el('button', { className: 'btn small', type: 'button', textContent: '↑', disabled: i === 0, title: 'Move up' });
  const down = el('button', { className: 'btn small', type: 'button', textContent: '↓', disabled: i === fields.length - 1, title: 'Move down' });
  const remove = el('button', { className: 'btn small danger', type: 'button', textContent: 'Remove' });
  up.addEventListener('click', () => move(-1));
  down.addEventListener('click', () => move(1));
  remove.addEventListener('click', () => {
    fields.splice(i, 1);
    renderFields();
    onFieldsChanged();
  });

  const row = el(
    'div',
    { className: 'field-row' },
    el('div', { className: 'field-main' },
      label,
      type,
      f.type === 'checkbox' ? el('span') : placeholder,
      el('label', { className: 'check-row small' }, required, f.type === 'checkbox' ? 'Must tick' : 'Required'),
      el('div', { className: 'row-actions' }, up, down, remove)),
  );

  if (f.type === 'select') {
    const options = el('textarea', { className: 'cell-input', rows: 3, value: f.options.join('\n'), placeholder: 'One option per line' });
    options.setAttribute('aria-label', `Field ${i + 1} options`);
    options.addEventListener('input', () => {
      f.options = options.value.split('\n').map((s) => s.trim()).filter(Boolean);
      onFieldsChanged();
    });
    row.append(el('div', { className: 'field-options' }, el('span', { className: 'hint', textContent: 'Options (one per line)' }), options));
  }
  return row;
}

function renderFields() {
  $('field-list').replaceChildren(
    ...(fields.length ? fields.map(fieldRow) : [el('p', { className: 'muted', textContent: 'No fields. Add at least one.' })]),
  );
  $('subject-hint').textContent =
    `Empty = "New submission: ${form.name}". Insert a field value with {{key}}: ` +
    (fields.filter((f) => f.key).map((f) => `{{${f.key}}}`).join(', ') || 'save fields first to see their keys') + '.';
}

$('add-field').addEventListener('click', () => {
  fields.push({ label: '', type: 'text', required: false, placeholder: '', options: [] });
  renderFields();
  onFieldsChanged();
  $('field-list').lastElementChild?.querySelector('input')?.focus();
});

$('save-fields').addEventListener('click', async () => {
  $('save-fields').disabled = true;
  fieldsStatus('Saving…');
  try {
    form = await api('PUT', `/api/forms/${FORM_ID}`, { fields });
    setSavedFields(form.fields);
    renderFields();
    fieldsStatus('Saved', 'ok');
  } catch (err) {
    fieldsStatus(err.message, 'err');
    $('save-fields').disabled = false;
  }
});

/* ======================= Recipients ======================= */
let recipients = [];
let editingId = null;
const rcptStatus = (text, cls) => setStatus($('rcpt-status'), text, cls);

function afterSave(result, verb) {
  if (result.verificationError) {
    rcptStatus(`${verb}, but the verification email failed: ${result.verificationError}. Use "Resend" to try again.`, 'err');
  } else if (result.recipient.status === 'pending') {
    rcptStatus(`${verb}. A verification email was sent to ${result.recipient.email}.`, 'ok');
  } else {
    rcptStatus(`${verb}.`, 'ok');
  }
}

const statusBadge = (r) =>
  r.status === 'verified'
    ? el('span', { className: 'badge sent', textContent: 'Verified' })
    : el('span', { className: 'badge pending', textContent: 'Pending' });

function activeCell(r) {
  const cb = el('input', { type: 'checkbox', checked: r.active });
  cb.setAttribute('aria-label', `Send submissions to ${r.email}`);
  cb.addEventListener('change', async () => {
    cb.disabled = true;
    try {
      await api('PATCH', `/api/recipients/${r.id}/active`, { active: cb.checked });
      rcptStatus(`${r.email} ${cb.checked ? 'will' : 'will no longer'} receive submissions.`, 'ok');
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
    if (!confirm(`Delete ${r.email}? They will no longer receive this form's submissions.`)) return;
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
    statusCell.append(el('div', { className: 'hint', textContent: `sent ${fmtTime(r.verification_sent_at)}` }));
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

function editRow(r) {
  const name = el('input', { type: 'text', value: r.name, maxLength: 100, className: 'cell-input' });
  const email = el('input', { type: 'email', value: r.email, className: 'cell-input' });
  name.setAttribute('aria-label', 'Name');
  email.setAttribute('aria-label', 'Email');
  const save = el('button', { className: 'btn small primary', type: 'button', textContent: 'Save' });
  const cancel = el('button', { className: 'btn small', type: 'button', textContent: 'Cancel' });
  const stopEditing = () => {
    editingId = null;
    renderRecipients();
  };

  const doSave = async () => {
    const newEmail = email.value.trim();
    if (!EMAIL_RE.test(newEmail)) return rcptStatus('Enter a valid email address.', 'err');
    if (newEmail.toLowerCase() !== r.email.toLowerCase() && !confirm(`Change the address to ${newEmail}? It will need to be verified again.`)) return;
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
  cancel.addEventListener('click', stopEditing);
  for (const input of [name, email]) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        doSave();
      }
      if (e.key === 'Escape') stopEditing();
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
  $('rcpt-rows').replaceChildren(...recipients.map((r) => (r.id === editingId ? editRow(r) : viewRow(r))));
  $('rcpt-empty').hidden = recipients.length > 0;
}

async function loadRecipients() {
  try {
    recipients = await api('GET', `/api/forms/${FORM_ID}/recipients`);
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
  const btn = e.submitter;
  btn.disabled = true;
  rcptStatus('Adding and sending verification email…');
  try {
    const result = await api('POST', `/api/forms/${FORM_ID}/recipients`, { name, email });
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
let savedCc = [];
let cc = [];
const ccStatus = (text, cls) => setStatus($('cc-status'), text, cls);
const sameList = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

function renderCc() {
  $('cc-list').replaceChildren(
    ...cc.map((addr) => {
      const remove = el('button', { type: 'button', className: 'chip-remove', textContent: '×' });
      remove.setAttribute('aria-label', `Remove ${addr}`);
      remove.addEventListener('click', () => {
        cc = cc.filter((a) => a !== addr);
        renderCc();
      });
      return el('li', { className: 'chip' }, addr, remove);
    }),
  );
  $('cc-empty').hidden = cc.length > 0;
  const dirty = !sameList(cc, savedCc);
  $('save-cc').disabled = !dirty;
  ccStatus(dirty ? 'Unsaved changes' : '');
}

$('cc-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const parts = $('cc-input').value.split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
  const bad = parts.filter((p) => !EMAIL_RE.test(p));
  if (bad.length) return ccStatus(`Not a valid address: ${bad.join(', ')}`, 'err');
  const have = new Set(cc.map((a) => a.toLowerCase()));
  for (const p of parts) {
    if (!have.has(p.toLowerCase())) {
      cc.push(p);
      have.add(p.toLowerCase());
    }
  }
  $('cc-input').value = '';
  renderCc();
});

$('save-cc').addEventListener('click', async () => {
  $('save-cc').disabled = true;
  ccStatus('Saving…');
  try {
    form = await api('PUT', `/api/forms/${FORM_ID}`, { cc });
    savedCc = [...form.cc];
    cc = [...form.cc];
    renderCc();
    ccStatus('Saved', 'ok');
  } catch (err) {
    ccStatus(err.message, 'err');
    $('save-cc').disabled = false;
  }
});

/* ======================= Settings ======================= */
const settingsStatus = (text, cls) => setStatus($('settings-status'), text, cls);

function fillSettings() {
  $('set-name').value = form.name;
  $('set-slug').value = form.slug;
  $('set-description').value = form.description;
  $('set-subject').value = form.email_subject;
  $('set-subject').placeholder = `New submission: ${form.name}`;
  $('set-success').value = form.success_message;
  $('set-accepting').checked = form.accepting;
}

$('settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const slug = $('set-slug').value.trim();
  if (slug !== form.slug && !confirm(`Change the link to ${appUrl}/f/${slug}? The old link and any embeds using it will stop working.`)) return;
  const btn = e.submitter;
  btn.disabled = true;
  settingsStatus('Saving…');
  try {
    form = await api('PUT', `/api/forms/${FORM_ID}`, {
      name: $('set-name').value,
      slug,
      description: $('set-description').value,
      email_subject: $('set-subject').value,
      success_message: $('set-success').value,
      accepting: $('set-accepting').checked,
    });
    renderHeader();
    fillSettings();
    renderFields();
    settingsStatus('Saved', 'ok');
  } catch (err) {
    settingsStatus(err.message, 'err');
  } finally {
    btn.disabled = false;
  }
});

$('delete-form').addEventListener('click', async () => {
  const typed = prompt(`This deletes "${form.name}" and its recipients. Past submissions stay in the history.\n\nType the form name to confirm:`);
  if (typed === null) return;
  if (typed.trim() !== form.name) return alert('The name did not match. Nothing was deleted.');
  try {
    await api('DELETE', `/api/forms/${FORM_ID}`);
    leaving = true;
    location.href = '/dashboard.html';
  } catch (err) {
    alert(err.message);
  }
});

/* ======================= Start ======================= */
let leaving = false;
window.addEventListener('beforeunload', (e) => {
  if (!leaving && form && (fieldsDirty() || !sameList(cc, savedCc) || editingId !== null)) e.preventDefault();
});

(async () => {
  if (!Number.isSafeInteger(FORM_ID) || FORM_ID <= 0) {
    $('form-title').textContent = 'Form not found';
    return;
  }
  try {
    [form, appUrl] = await Promise.all([api('GET', `/api/forms/${FORM_ID}`), getAppUrl()]);
  } catch (err) {
    $('form-title').textContent = 'Form not found';
    setStatus($('load-error'), err.message, 'err');
    $('load-error').hidden = false;
    return;
  }
  renderHeader();
  setSavedFields(form.fields);
  renderFields();
  savedCc = [...form.cc];
  cc = [...form.cc];
  renderCc();
  fillSettings();
  $('form-body').hidden = false;
  showTab(params.get('new') ? 'fields' : location.hash.slice(1));
  if (params.get('new')) history.replaceState(null, '', `?id=${FORM_ID}#fields`);

  loadStats();
  createHistory($('history'), { form, onRefresh: loadStats });
  loadRecipients();
})();
