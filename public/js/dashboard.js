// Dashboard (dashboard.html): overall stats, the forms list, and the history of all forms.
const formsStatus = (text, cls) => setStatus($('forms-status'), text, cls);

async function loadStats() {
  try {
    const s = await api('GET', '/api/stats');
    for (const k of ['total', 'sent', 'failed', 'today']) $(`s-${k}`).textContent = s[k];
  } catch (err) {
    console.error(err);
  }
}

function formRow(f, appUrl) {
  const href = `/form.html?id=${f.id}`;
  const link = `${appUrl}/f/${f.slug}`;
  const copy = el('button', { className: 'btn small', type: 'button', textContent: 'Copy' });
  copy.addEventListener('click', () => copyText(link, copy));

  const recipients = el('td', { textContent: `${f.active_recipients} active` });
  if (f.recipients > f.active_recipients) recipients.append(el('div', { className: 'hint', textContent: `${f.recipients} total` }));
  if (f.active_recipients === 0) recipients.classList.add('err');

  const tr = el(
    'tr',
    { className: 'row' },
    el('td', {}, el('a', { href, className: 'form-name', textContent: f.name })),
    el('td', { className: 'link-cell' }, el('a', { href: link, target: '_blank', rel: 'noopener', textContent: `/f/${f.slug}` }), ' ', copy),
    el('td', {}, el('span', { className: `badge ${f.accepting ? 'sent' : 'pending'}`, textContent: f.accepting ? 'Accepting' : 'Closed' })),
    recipients,
    el('td', { textContent: f.failed ? `${f.submissions} (${f.failed} failed)` : String(f.submissions) }),
    el('td', { textContent: String(f.today) }),
  );
  // Clicking anywhere on the row (except links and buttons) opens the form.
  tr.addEventListener('click', (e) => {
    if (!e.target.closest('a, button')) location.href = href;
  });
  return tr;
}

async function loadForms() {
  const [forms, appUrl] = await Promise.all([api('GET', '/api/forms'), getAppUrl()]);
  $('forms-rows').replaceChildren(...forms.map((f) => formRow(f, appUrl)));
  $('forms-empty').hidden = forms.length > 0;
  return forms;
}

$('new-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('new-name').value.trim();
  if (!name) return;
  const btn = e.submitter;
  btn.disabled = true;
  try {
    const form = await api('POST', '/api/forms', { name });
    location.href = `/form.html?id=${form.id}&new=1`;
  } catch (err) {
    formsStatus(err.message, 'err');
    btn.disabled = false;
  }
});

api('GET', '/api/health')
  .then((h) => {
    if (!h.smtpConfigured) setStatus($('smtp'), 'SMTP not configured: emails cannot be sent. Fill in .env and restart.', 'err');
  })
  .catch(() => {});

(async () => {
  loadStats();
  try {
    const forms = await loadForms();
    createHistory($('history'), {
      forms,
      onRefresh: () => {
        loadStats();
        loadForms().catch(() => {});
      },
    });
  } catch (err) {
    formsStatus(`Could not load forms: ${err.message}`, 'err');
    createHistory($('history'), { forms: [] });
  }
})();
