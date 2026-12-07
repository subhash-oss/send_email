// Self-contained HTML shell for the public pages (verification links and forms).
// The app's stylesheet is behind the login, so the styles are inline.
import { escapeHtml } from '../utils/html.js';

export { escapeHtml };

export function page(title, bodyHtml, { wide = false } = {}) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { --bg:#f5f6f8; --card:#fff; --text:#1d2026; --muted:#666; --accent:#2563eb; --border:#d6d9df; --err:#dc2626; --ok:#16a34a; }
  @media (prefers-color-scheme: dark) { :root { --bg:#14161a; --card:#1e2127; --text:#e8eaee; --muted:#9aa0aa; --border:#343842; --err:#f87171; --ok:#4ade80; } }
  * { box-sizing:border-box; }
  body { margin:0; font-family:system-ui,sans-serif; background:var(--bg); color:var(--text); }
  main { max-width:${wide ? 600 : 460}px; margin:48px auto; padding:0 16px; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:28px; }
  .center { text-align:center; }
  h1 { font-size:1.3rem; margin:0 0 10px; } p { color:var(--muted); line-height:1.5; }
  strong { color:var(--text); word-break:break-all; }
  button { margin-top:12px; padding:12px 22px; border:0; border-radius:8px; background:var(--accent); color:#fff; font:inherit; font-weight:600; cursor:pointer; }
  form.fields label { display:block; font-size:.88rem; font-weight:600; margin:16px 0 6px; }
  form.fields .req { color:var(--err); }
  form.fields input, form.fields select, form.fields textarea { width:100%; padding:10px; border:1px solid var(--border); border-radius:8px;
    background:transparent; color:inherit; font:inherit; }
  form.fields select option { background:var(--card); }
  form.fields textarea { min-height:140px; resize:vertical; }
  form.fields .check { display:flex; gap:8px; align-items:flex-start; font-weight:400; }
  form.fields .check input { width:auto; margin-top:3px; }
  form.fields .invalid { border-color:var(--err); }
  form.fields .field-err { color:var(--err); font-size:.82rem; margin:5px 0 0; }
  form.fields button { width:100%; margin-top:22px; }
  .hp { position:absolute; left:-10000px; width:1px; height:1px; overflow:hidden; }
  .alert { color:var(--err); font-size:.9rem; }
</style></head>
<body><main><div class="card">${bodyHtml}</div></main></body></html>`;
}
