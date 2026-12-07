// AI chat panel on the dashboard. The conversation lives in this browser tab (sessionStorage) and is sent
// to /api/chat with each question. Replies are rendered from a tiny, escape-first Markdown subset.
(() => {
  const STORE_KEY = 'email-sender-chat';
  const SUGGESTIONS = [
    'How many submissions did each form get this week?',
    'Which form recipients are still pending verification?',
    'Who have I emailed the most?',
    'Give me tips to keep my emails out of spam.',
  ];

  const $ = (id) => document.getElementById(id);
  const toggle = $('chat-toggle');
  const panel = $('chat-panel');
  const log = $('chat-log');
  const form = $('chat-form');
  const input = $('chat-input');
  const sendBtn = $('chat-send');

  let messages = load();
  let busy = false;

  function load() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(STORE_KEY) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }
  function save() {
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify(messages.slice(-40)));
    } catch {
      /* storage unavailable: the chat still works for this page view */
    }
  }

  // Escape everything first, then add a few safe tags. No raw HTML from the reply can get through.
  function renderMarkdown(text) {
    const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const inline = (s) =>
      esc(s)
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');

    const out = [];
    let list = null; // 'ul' | 'ol'
    const closeList = () => {
      if (list) out.push(`</${list}>`);
      list = null;
    };
    for (const line of text.split('\n')) {
      const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
      const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
      const heading = line.match(/^\s*#{1,6}\s+(.*)$/);
      if (bullet || numbered) {
        const type = bullet ? 'ul' : 'ol';
        if (list !== type) {
          closeList();
          out.push(`<${type}>`);
          list = type;
        }
        out.push(`<li>${inline((bullet || numbered)[1])}</li>`);
      } else {
        closeList();
        if (heading) out.push(`<p><strong>${inline(heading[1])}</strong></p>`);
        else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
      }
    }
    closeList();
    return out.join('');
  }

  function bubble(role, text, extra) {
    const div = document.createElement('div');
    div.className = `chat-msg ${role}`;
    if (role === 'assistant') div.innerHTML = renderMarkdown(text);
    else div.textContent = text;
    if (extra) div.append(extra);
    log.append(div);
    log.scrollTop = log.scrollHeight;
    return div;
  }

  function renderAll() {
    log.replaceChildren();
    if (!messages.length) {
      const intro = document.createElement('div');
      intro.className = 'chat-intro';
      const p = document.createElement('p');
      p.textContent = 'Ask me about your forms, submissions, recipients or CC lists, or any email question.';
      const chips = document.createElement('div');
      chips.className = 'chat-suggestions';
      for (const s of SUGGESTIONS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chat-chip';
        b.textContent = s;
        b.addEventListener('click', () => ask(s));
        chips.append(b);
      }
      intro.append(p, chips);
      log.append(intro);
      return;
    }
    for (const m of messages) bubble(m.role, m.content);
  }

  async function ask(question) {
    question = question.trim();
    if (!question || busy) return;
    if (!messages.length) log.replaceChildren();
    busy = true;
    sendBtn.disabled = true;
    input.value = '';
    autosize();

    messages.push({ role: 'user', content: question });
    save();
    bubble('user', question);
    const thinking = bubble('assistant', '');
    thinking.classList.add('typing');
    thinking.innerHTML = '<span></span><span></span><span></span>';

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Request failed (HTTP ${res.status})`);
      thinking.remove();
      messages.push({ role: 'assistant', content: data.reply });
      save();
      let note;
      const bits = [];
      if (data.toolsUsed?.length) bits.push(`Looked up: ${data.toolsUsed.map((t) => t.replace(/_/g, ' ')).join(', ')}`);
      if (data.model) bits.push(`Answered by ${data.model}`);
      if (bits.length) {
        note = document.createElement('div');
        note.className = 'chat-tools';
        note.textContent = bits.join(' · ');
      }
      bubble('assistant', data.reply, note);
    } catch (err) {
      thinking.remove();
      // Drop the unanswered question so the next request doesn't send two user turns in a row.
      messages.pop();
      save();
      const div = bubble('error', err.message);
      div.title = question;
      input.value = question;
    } finally {
      busy = false;
      sendBtn.disabled = false;
      input.focus();
    }
  }

  function autosize() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      log.scrollTop = log.scrollHeight;
      input.focus();
    }
  }

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  $('chat-close').addEventListener('click', () => setOpen(false));
  $('chat-clear').addEventListener('click', () => {
    messages = [];
    save();
    renderAll();
    input.focus();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    ask(input.value);
  });
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      ask(input.value);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) setOpen(false);
  });

  fetch('/api/chat/status')
    .then((r) => r.json())
    .then(({ configured, label }) => {
      if (!configured) $('chat-note').hidden = false;
      else if (label) $('chat-sub').textContent = `${label} · read-only`;
    })
    .catch(() => {});

  renderAll();
})();
