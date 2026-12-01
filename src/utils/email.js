// Shared helpers for email addresses.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isValidEmail = (s) => EMAIL_RE.test(s);

// Accepts "a@x.com, b@y.com" (commas, semicolons or new lines) or an array. Returns trimmed, de-duplicated addresses.
export function parseAddressList(input) {
  const items = Array.isArray(input) ? input : String(input ?? '').split(/[,;\n]/);
  const seen = new Set();
  const out = [];
  for (const raw of items) {
    const addr = String(raw).trim();
    if (addr && !seen.has(addr.toLowerCase())) {
      seen.add(addr.toLowerCase());
      out.push(addr);
    }
  }
  return out;
}
