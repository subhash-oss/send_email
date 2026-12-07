// Public form pages (no login): /f/<slug> shows the form, POST submits it.
// Plain HTML forms, so they work without JavaScript and inside an iframe on another site.
import { Router } from 'express';
import express from 'express';
import { getFormBySlug } from '../db/forms.repository.js';
import { submitForm } from '../services/forms/submit.js';
import { validateSubmission } from '../services/forms/fields.js';
import { allowFormSubmit as allow } from '../middleware/rate-limit.js';
import { page, escapeHtml } from '../views/public-page.js';

const router = Router();
const MIN_FILL_MS = 3000; // real people take longer than this to fill in a form

const closedPage = page(
  'Form not available',
  '<div class="center"><h1>This form is not accepting responses</h1><p>It may have been closed or the link is wrong.</p></div>',
);

function inputFor(f, value, error) {
  const id = `f_${f.key}`;
  const cls = error ? ' class="invalid"' : '';
  const req = f.required ? ' required' : '';
  const ph = f.placeholder ? ` placeholder="${escapeHtml(f.placeholder)}"` : '';
  const aria = error ? ` aria-invalid="true" aria-describedby="${id}_err"` : '';
  const attrs = `id="${id}" name="${escapeHtml(f.key)}"${cls}${req}${aria}`;
  const star = f.required ? ' <span class="req" aria-hidden="true">*</span>' : '';
  const err = error ? `<p class="field-err" id="${id}_err">${escapeHtml(error)}</p>` : '';

  if (f.type === 'checkbox') {
    const checked = value === 'Yes' ? ' checked' : '';
    return `<label class="check"><input type="checkbox" ${attrs}${checked}> <span>${escapeHtml(f.label)}${star}</span></label>${err}`;
  }
  const label = `<label for="${id}">${escapeHtml(f.label)}${star}</label>`;
  if (f.type === 'textarea') {
    return `${label}<textarea ${attrs}${ph} maxlength="5000">${escapeHtml(value)}</textarea>${err}`;
  }
  if (f.type === 'select') {
    const opts = [`<option value="">${escapeHtml(f.placeholder || 'Choose…')}</option>`]
      .concat(f.options.map((o) => `<option${o === value ? ' selected' : ''}>${escapeHtml(o)}</option>`))
      .join('');
    return `${label}<select ${attrs}>${opts}</select>${err}`;
  }
  const extra = f.type === 'number' ? ' step="any"' : f.type === 'email' ? ' autocomplete="email"' : '';
  return `${label}<input type="${f.type}" ${attrs}${ph}${extra} maxlength="500" value="${escapeHtml(value)}">${err}`;
}

function formPage(form, { values = {}, errors = {}, alert = '' } = {}) {
  const fields = form.fields.map((f) => inputFor(f, values[f.key] ?? '', errors[f.key])).join('');
  return page(
    form.name,
    `<h1>${escapeHtml(form.name)}</h1>
     ${form.description ? `<p>${escapeHtml(form.description)}</p>` : ''}
     ${alert ? `<p class="alert" role="alert">${escapeHtml(alert)}</p>` : ''}
     <form class="fields" method="post" action="/f/${escapeHtml(form.slug)}" novalidate>
       ${fields}
       <div class="hp" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>
       <input type="hidden" name="_t" value="${Date.now()}">
       <button type="submit">Send</button>
     </form>`,
    { wide: true },
  );
}

const thanksPage = (form) =>
  page(form.name, `<div class="center"><h1>${escapeHtml(form.name)}</h1><p>${escapeHtml(form.success_message)}</p></div>`);

async function loadOpenForm(req, res) {
  const form = /^[a-z0-9-]{1,60}$/.test(req.params.slug) ? await getFormBySlug(req.params.slug) : null;
  if (!form || !form.accepting) {
    res.status(404).type('html').send(closedPage);
    return null;
  }
  return form;
}

router.get('/:slug', async (req, res) => {
  const form = await loadOpenForm(req, res);
  if (form) res.type('html').send(formPage(form));
});

router.post('/:slug', express.urlencoded({ extended: false, limit: '50kb' }), async (req, res) => {
  const form = await loadOpenForm(req, res);
  if (!form) return;
  const body = req.body ?? {};

  // Bots: a filled honeypot or an instant submit gets a normal-looking thank-you page and nothing is sent.
  const elapsed = Date.now() - Number(body._t);
  if (body.website || !(elapsed >= MIN_FILL_MS)) return res.type('html').send(thanksPage(form));

  const { values, errors } = validateSubmission(form.fields, body);
  if (Object.keys(errors).length) {
    return res.status(400).type('html').send(formPage(form, { values, errors, alert: 'Please fix the highlighted fields.' }));
  }

  if (!allow(`${req.ip}|${form.id}`)) {
    return res
      .status(429)
      .type('html')
      .send(formPage(form, { values, alert: 'Too many submissions from your connection. Please try again in a few minutes.' }));
  }

  await submitForm(form, values);
  res.type('html').send(thanksPage(form));
});

export default router;
