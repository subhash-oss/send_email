// Submission history table, used on the dashboard (all forms) and on each form's page.
// createHistory(container, options) builds search, filters, table and paging inside `container`.
//   form:   show one form's submissions (its fields give the labels in the detail view)
//   forms:  dashboard mode, adds a Form column and a form filter
//   onRefresh: called when the Refresh button is pressed (e.g. to reload stats)
// Returns { reload }.
function createHistory(container, { form = null, forms = null, onRefresh = null } = {}) {
  const formId = form?.id ?? null;
  const PAGE = 50;
  let offset = 0;
  let total = 0;
  let debounce;
  const showForm = Array.isArray(forms);
  const list = (arr) => (arr && arr.length ? arr.join(', ') : '—');

  const q = el('input', { type: 'search', placeholder: 'Search subject, message or addresses…' });
  q.setAttribute('aria-label', 'Search');
  const status = el(
    'select',
    {},
    el('option', { value: '', textContent: 'All statuses' }),
    el('option', { value: 'sent', textContent: 'Sent' }),
    el('option', { value: 'failed', textContent: 'Failed' }),
  );
  status.setAttribute('aria-label', 'Status filter');
  const formSel = showForm
    ? el('select', {}, el('option', { value: '', textContent: 'All forms' }), ...forms.map((f) => el('option', { value: f.id, textContent: f.name })))
    : null;
  formSel?.setAttribute('aria-label', 'Form filter');
  const refresh = el('button', { className: 'btn', type: 'button', textContent: 'Refresh' });

  const headers = ['Time', ...(showForm ? ['Form'] : []), 'To', 'Subject', 'Status'];
  const tbody = el('tbody');
  const empty = el('div', { className: 'empty', hidden: true });
  const range = el('span');
  const prev = el('button', { className: 'btn', type: 'button', textContent: '← Previous' });
  const next = el('button', { className: 'btn', type: 'button', textContent: 'Next →' });

  container.replaceChildren(
    el('div', { className: 'controls' }, q, ...(formSel ? [formSel] : []), status, refresh),
    el('div', { className: 'table-wrap' },
      el('table', {}, el('thead', {}, el('tr', {}, ...headers.map((h) => el('th', { textContent: h })))), tbody)),
    empty,
    el('div', { className: 'table-footer' }, range, el('span', {}, prev, ' ', next)),
  );

  function detailRow(e, form) {
    const dl = el('dl');
    const add = (label, value, cls) => dl.append(el('dt', { textContent: label }), el('dd', { textContent: value, className: cls || '' }));
    add('Time', fmtTime(e.created_at));
    if (showForm) add('Form', e.form_name ?? '(deleted form)');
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

    // Submitted values as a table; older emails without data show the plain body.
    let content;
    if (e.data && typeof e.data === 'object') {
      // In the form's field order (the database doesn't keep key order); keys of removed fields come last.
      const fields = (form?.fields ?? []).filter((f) => f.key in e.data);
      const known = new Set(fields.map((f) => f.key));
      const entries = [
        ...fields.map((f) => [f.label, e.data[f.key]]),
        ...Object.keys(e.data).filter((k) => !known.has(k)).map((k) => [k, e.data[k]]),
      ];
      const values = el('dl', { className: 'values' });
      for (const [label, value] of entries) {
        values.append(el('dt', { textContent: label }), el('dd', { textContent: value || '—' }));
      }
      content = values;
    } else {
      content = el('pre', { textContent: e.body });
    }
    return el('tr', { className: 'detail' }, el('td', { colSpan: headers.length }, el('div', { className: 'detail' }, dl, content)));
  }

  // Field labels for a row, from the forms list (dashboard) or the current form (form page).
  const formFor = (e) => (forms ? forms.find((f) => String(f.id) === String(e.form_id)) : form);

  function render(rows) {
    tbody.replaceChildren();
    empty.hidden = rows.length > 0;
    empty.textContent = 'No submissions yet.';
    for (const e of rows) {
      const cells = [el('td', { className: 'time', textContent: fmtTime(e.created_at) })];
      if (showForm) cells.push(el('td', { className: 'form-cell', textContent: e.form_name ?? '(deleted form)' }));
      cells.push(
        el('td', { className: 'to', textContent: list(e.recipients), title: list(e.recipients) }),
        el('td', { className: 'subject', textContent: e.subject, title: e.subject }),
        el('td', {}, el('span', { className: `badge ${e.status}`, textContent: e.status === 'sent' ? 'Sent' : 'Failed' })),
      );
      const tr = el('tr', { className: 'row', tabIndex: 0 }, ...cells);
      let detail = null;
      const toggle = () => {
        if (detail) {
          detail.remove();
          detail = null;
        } else {
          detail = detailRow(e, formFor(e));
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
    range.textContent = `Showing ${from}–${Math.min(offset + rows.length, total)} of ${total}`;
    prev.disabled = offset === 0;
    next.disabled = offset + PAGE >= total;
  }

  async function load() {
    const params = new URLSearchParams({ limit: PAGE, offset });
    const fid = formId ?? formSel?.value;
    if (fid) params.set('formId', fid);
    if (q.value.trim()) params.set('q', q.value.trim());
    if (status.value) params.set('status', status.value);
    try {
      const data = await api('GET', `/api/emails?${params}`);
      total = data.total;
      render(data.rows);
    } catch (err) {
      tbody.replaceChildren();
      empty.hidden = false;
      empty.textContent = `Could not load submissions: ${err.message}`;
    }
  }

  const restart = () => {
    offset = 0;
    load();
  };
  q.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(restart, 300);
  });
  status.addEventListener('change', restart);
  formSel?.addEventListener('change', restart);
  refresh.addEventListener('click', () => {
    onRefresh?.();
    load();
  });
  prev.addEventListener('click', () => {
    offset = Math.max(0, offset - PAGE);
    load();
  });
  next.addEventListener('click', () => {
    offset += PAGE;
    load();
  });

  load();
  return { reload: load };
}
