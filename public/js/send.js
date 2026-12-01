// Send-email form (index.html)
const form = document.getElementById('form');
const status = document.getElementById('status');
const btn = form.querySelector('button[type="submit"]');
const picker = document.getElementById('rcpt-picker');

const el = (tag, props = {}, ...children) => {
  const n = document.createElement(tag);
  Object.assign(n, props);
  for (const c of children) n.append(c);
  return n;
};
const settingsLink = (text) => el('a', { href: '/settings.html', textContent: text });

fetch('/api/health')
  .then((r) => r.json())
  .then((d) => {
    document.getElementById('smtp').textContent = d.smtpConfigured
      ? 'SMTP configured. Ready to send.'
      : 'SMTP not configured: copy .env.example to .env and fill it in.';
  });

// Saved recipients: verified ones can be ticked; pending ones are only counted.
async function loadRecipients() {
  const hint = document.getElementById('rcpt-hint');
  try {
    const res = await fetch('/api/recipients');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const all = await res.json();
    const verified = all.filter((r) => r.status === 'verified');
    const pending = all.length - verified.length;

    picker.replaceChildren();
    if (verified.length === 0) {
      picker.append(el('p', { className: 'muted' }, 'No verified recipients yet. ', settingsLink('Add recipients'), '.'));
    } else {
      const selectAll = el('input', { type: 'checkbox' });
      selectAll.addEventListener('change', () => {
        picker.querySelectorAll('input[name="recipientIds"]').forEach((cb) => (cb.checked = selectAll.checked));
      });
      picker.append(el('label', { className: 'pick-all' }, selectAll, 'Select all'));
      for (const r of verified) {
        const cb = el('input', { type: 'checkbox', name: 'recipientIds', value: String(r.id) });
        const text = r.name
          ? [el('span', { textContent: r.name }), el('span', { className: 'pick-email', textContent: r.email })]
          : [el('span', { textContent: r.email })];
        picker.append(el('label', {}, cb, ...text));
      }
    }
    hint.replaceChildren();
    if (pending > 0) hint.append(`${pending} waiting for verification. `, settingsLink('Manage'));
  } catch (err) {
    picker.replaceChildren(el('p', { className: 'err', textContent: `Could not load recipients: ${err.message}` }));
  }
}

// Show which CC addresses (from Settings) will be added.
fetch('/api/settings')
  .then((r) => r.json())
  .then(({ cc }) => {
    if (!cc || !cc.length) return;
    const note = document.getElementById('cc-note');
    note.append(`CC: ${cc.join(', ')} (`, settingsLink('change'), ')');
    note.hidden = false;
  })
  .catch(() => {});

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const recipientIds = [...picker.querySelectorAll('input[name="recipientIds"]:checked')].map((cb) => Number(cb.value));
  const to = form.to.value.trim();
  if (recipientIds.length === 0 && !to) {
    status.className = 'err';
    status.textContent = 'Select at least one recipient or type an address.';
    return;
  }

  btn.disabled = true;
  status.className = '';
  status.textContent = 'Sending…';
  try {
    const res = await fetch('/api/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to, recipientIds, subject: form.subject.value, text: form.text.value }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Request failed');
    status.className = 'ok';
    status.textContent = `Sent! Message ID: ${data.messageId}`;
    form.reset();
  } catch (err) {
    status.className = 'err';
    status.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

loadRecipients();
