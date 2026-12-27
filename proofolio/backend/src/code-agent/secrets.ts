// Masks anything that looks like a secret before a snippet is stored or shown.
// Errs on the side of masking: a hidden harmless string is better than a leaked key.

const MASK = "[secret]";

// Known token formats.
const TOKEN_PATTERNS: RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, // GitHub tokens
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}\b/g, // Stripe
  /\bAIza[0-9A-Za-z_-]{30,}\b/g, // Google
  /\bgsk_[A-Za-z0-9]{20,}\b/g, // Groq
  /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/g, // OpenAI / Anthropic style
  /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{10,}\b/g, // Supabase
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, // Slack
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, // JWT
];

// scheme://user:PASSWORD@host -> keep user and host, mask the password.
const CONNECTION_STRING = /\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@'"]*:)([^\s@'"]+)(@)/gi;

// name = "value" / name: 'value' / "name": "value" where name looks secret.
// The value must be a literal (quoted, or a bare token) - not process.env.X or a variable call.
const SECRET_NAME = String.raw`[A-Za-z0-9_.-]*(?:password|passwd|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|auth|credential)[A-Za-z0-9_.-]*`;
const ASSIGNMENT = new RegExp(
  String.raw`(["']?${SECRET_NAME}["']?\s*[:=]\s*)(?:"([^"\n]{3,})"|'([^'\n]{3,})'|([A-Za-z0-9_\-+/=.]{4,}(?=\s*(?:[,;}\n]|$))))`,
  "gi",
);

function maskAssignment(match: string, prefix: string, dq?: string, sq?: string, bare?: string) {
  if (dq !== undefined) return `${prefix}"${MASK}"`;
  if (sq !== undefined) return `${prefix}'${MASK}'`;
  // Bare values: leave obvious code references alone (process.env.X, true, null, numbers-only ids are rare secrets).
  if (bare !== undefined && /^(?:process\.env\.|env\.|true$|false$|null$|undefined$)/.test(bare)) return match;
  return `${prefix}${MASK}`;
}

export function maskSecrets(text: string): string {
  let out = text;
  for (const re of TOKEN_PATTERNS) out = out.replace(re, MASK);
  out = out.replace(CONNECTION_STRING, `$1${MASK}$3`);
  out = out.replace(ASSIGNMENT, maskAssignment);
  return out;
}
