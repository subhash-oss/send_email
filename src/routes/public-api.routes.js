// Public JSON API for forms (no login), so a form can be built with any custom UI on any website
// and posted here with fetch(). Same rules as the HTML form at /f/<slug>: field validation,
// honeypot, rate limit, emailing and history.
//
//   GET  /api/public/forms/:slug   → the form's fields, to build or check a custom UI
//   POST /api/public/forms/:slug   → submit; body is JSON or urlencoded, keys are the field keys
import { Router } from 'express';
import express from 'express';
import { config } from '../config.js';
import { getFormBySlug } from '../db/forms.repository.js';
import { submitForm } from '../services/forms/submit.js';
import { validateSubmission } from '../services/forms/fields.js';
import { allowFormSubmit } from '../middleware/rate-limit.js';

const router = Router();
const SLUG_RE = /^[a-z0-9-]{1,60}$/;
const anyOrigin = config.formOrigins.length === 0 || config.formOrigins.includes('*');

// CORS: browsers on other websites may call this API. No cookies or login are involved.
router.use((req, res, next) => {
  const origin = req.get('Origin');
  if (anyOrigin) {
    res.set('Access-Control-Allow-Origin', '*');
  } else if (origin && config.formOrigins.includes(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
    res.vary('Origin');
  } else if (origin) {
    return res.status(403).json({ ok: false, error: 'This website is not allowed to submit forms.' });
  }
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  res.set('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

async function loadOpenForm(req, res) {
  const form = SLUG_RE.test(req.params.slug) ? await getFormBySlug(req.params.slug) : null;
  if (!form || !form.accepting) {
    res.status(404).json({ ok: false, error: 'This form does not exist or is not accepting responses.' });
    return null;
  }
  return form;
}

router.get('/forms/:slug', async (req, res) => {
  const form = await loadOpenForm(req, res);
  if (!form) return;
  res.json({
    slug: form.slug,
    name: form.name,
    description: form.description,
    successMessage: form.success_message,
    fields: form.fields.map(({ key, label, type, required, placeholder, options }) => ({
      key,
      label,
      type,
      required,
      placeholder,
      ...(type === 'select' ? { options } : {}),
    })),
  });
});

router.post(
  '/forms/:slug',
  express.json({ limit: '50kb' }),
  express.urlencoded({ extended: false, limit: '50kb' }),
  async (req, res) => {
    const form = await loadOpenForm(req, res);
    if (!form) return;
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};

    // Optional honeypot: if the custom UI includes a hidden "website" input and a bot fills it,
    // answer as if it worked and send nothing.
    if (body.website) return res.json({ ok: true, message: form.success_message });

    const { values, errors } = validateSubmission(form.fields, body);
    if (Object.keys(errors).length) {
      return res.status(400).json({ ok: false, error: 'Please fix the highlighted fields.', errors });
    }

    if (!allowFormSubmit(`${req.ip}|${form.id}`)) {
      return res
        .status(429)
        .json({ ok: false, error: 'Too many submissions from your connection. Please try again in a few minutes.' });
    }

    await submitForm(form, values);
    res.json({ ok: true, message: form.success_message });
  },
);

router.use((req, res) => res.status(404).json({ ok: false, error: 'Not found' }));

// Bad JSON or a body that is too large: answer in JSON instead of the generic 500.
router.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ ok: false, error: 'The request body is not valid JSON.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ ok: false, error: 'The submission is too large.' });
  next(err);
});

export default router;
