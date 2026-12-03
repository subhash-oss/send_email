// Send-email form (index.html). Recipients and CC are managed in Settings, not here.
const form = document.getElementById('form');
const status = document.getElementById('status');
const btn = form.querySelector('button[type="submit"]');

fetch('/api/health')
  .then((r) => r.json())
  .then((d) => {
    document.getElementById('smtp').textContent = d.smtpConfigured
      ? 'SMTP configured. Ready to send.'
      : 'SMTP not configured: copy .env.example to .env and fill it in.';
  });

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  btn.disabled = true;
  status.className = '';
  status.textContent = 'Sending…';
  try {
    const res = await fetch('/api/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: form.subject.value, text: form.text.value }),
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
