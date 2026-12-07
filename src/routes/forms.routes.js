// /api/forms: manage forms and each form's recipient list (behind the login).
import { Router } from 'express';
import { listForms, getForm, createForm, updateForm, deleteForm } from '../db/forms.repository.js';
import { listRecipients, createRecipient, getRecipient } from '../db/recipients.repository.js';
import { normalizeFields, FieldError, STARTER_FIELDS } from '../services/forms/fields.js';
import { parseRecipientBody, trySendVerification, isDuplicate } from './recipients.routes.js';
import { isValidEmail, parseAddressList } from '../utils/email.js';

const router = Router();
const MAX_CC = 50;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const slugify = (s) =>
  String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

class BadRequest extends Error {}

function text(value, label, max, { required = false } = {}) {
  const s = String(value ?? '').trim();
  if (required && !s) throw new BadRequest(`${label} is required.`);
  if (s.length > max) throw new BadRequest(`${label} must be at most ${max} characters.`);
  return s;
}

function checkSlug(slug) {
  if (!SLUG_RE.test(slug) || slug.length > 60) {
    throw new BadRequest('The link name may use lowercase letters, numbers and single dashes (max 60).');
  }
  return slug;
}

// Picks the fields present in a PUT body and checks each one.
function parseChanges(body) {
  const c = {};
  if ('name' in body) c.name = text(body.name, 'Name', 100, { required: true });
  if ('slug' in body) c.slug = checkSlug(String(body.slug ?? '').trim());
  if ('description' in body) c.description = text(body.description, 'Description', 1000);
  if ('email_subject' in body) c.email_subject = text(body.email_subject, 'Email subject', 200);
  if ('success_message' in body) {
    c.success_message = text(body.success_message, 'Success message', 500, { required: true });
  }
  if ('accepting' in body) {
    if (typeof body.accepting !== 'boolean') throw new BadRequest('"accepting" must be true or false.');
    c.accepting = body.accepting;
  }
  if ('fields' in body) c.fields = normalizeFields(body.fields);
  if ('cc' in body) {
    const cc = parseAddressList(body.cc);
    const invalid = cc.filter((a) => !isValidEmail(a));
    if (invalid.length) throw new BadRequest(`Invalid CC address: ${invalid.join(', ')}`);
    if (cc.length > MAX_CC) throw new BadRequest(`At most ${MAX_CC} CC addresses are allowed.`);
    c.cc = cc;
  }
  return c;
}

// Turns validation problems into 400s and a taken slug into 409; anything else goes to the error handler.
function handle(fn) {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof BadRequest || err instanceof FieldError) return res.status(400).json({ error: err.message });
      if (isDuplicate(err)) return res.status(409).json({ error: 'Another form already uses this link name.' });
      throw err;
    }
  };
}

// Loads the form named by :id or answers 400/404.
async function loadForm(req, res) {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid form id.' });
    return null;
  }
  const form = await getForm(id);
  if (!form) res.status(404).json({ error: 'Form not found.' });
  return form;
}

router.get('/forms', async (req, res) => {
  res.json(await listForms());
});

router.post(
  '/forms',
  handle(async (req, res) => {
    const name = text(req.body?.name, 'Name', 100, { required: true });
    const slug = checkSlug(req.body?.slug ? String(req.body.slug).trim() : slugify(name) || 'form');
    res.status(201).json(await createForm({ name, slug, fields: STARTER_FIELDS }));
  }),
);

router.get('/forms/:id', async (req, res) => {
  const form = await loadForm(req, res);
  if (form) res.json(form);
});

router.put(
  '/forms/:id',
  handle(async (req, res) => {
    const form = await loadForm(req, res);
    if (!form) return;
    res.json(await updateForm(form.id, parseChanges(req.body ?? {})));
  }),
);

router.delete('/forms/:id', async (req, res) => {
  const form = await loadForm(req, res);
  if (!form) return;
  await deleteForm(form.id);
  res.status(204).end();
});

router.get('/forms/:id/recipients', async (req, res) => {
  const form = await loadForm(req, res);
  if (form) res.json(await listRecipients(form.id));
});

router.post('/forms/:id/recipients', async (req, res) => {
  const form = await loadForm(req, res);
  if (!form) return;
  const body = parseRecipientBody(req, res);
  if (!body) return;
  let recipient;
  try {
    recipient = await createRecipient({ formId: form.id, ...body });
  } catch (err) {
    if (isDuplicate(err)) return res.status(409).json({ error: 'This email is already on this form.' });
    throw err;
  }
  const verificationError = await trySendVerification(recipient);
  res.status(201).json({ recipient: await getRecipient(recipient.id), verificationError });
});

export default router;
