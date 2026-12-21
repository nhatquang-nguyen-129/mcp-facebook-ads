// Che token trong mọi output/log.
const secrets = new Set();

export function registerSecret(s) {
  if (typeof s === 'string' && s.length >= 8) secrets.add(s);
}

const PATTERNS = [
  [/(access_token|appsecret_proof|client_secret)(["']?\s*[:=]\s*["']?)[^&\s"',}]+/gi, '$1$2***'],
  [/(Bearer|OAuth)\s+[A-Za-z0-9._\-]+/g, '$1 ***'],
  [/\bEAA[A-Za-z0-9]{20,}\b/g, 'EAA***'],
];

export function redact(input) {
  if (input === undefined || input === null) return input;
  let s = typeof input === 'string' ? input : safeStringify(input);
  for (const sec of secrets) s = s.split(sec).join('***');
  for (const [re, rep] of PATTERNS) s = s.replace(re, rep);
  return s;
}

/** Che token trong một object (trả bản sao đã che). */
export function redactObject(obj) {
  return JSON.parse(redact(safeStringify(obj)));
}

function safeStringify(v) {
  try {
    return typeof v === 'string' ? v : JSON.stringify(v);
  } catch {
    return String(v);
  }
}

/** Bọc console để mọi thứ in ra đều đi qua redact. */
export function installConsoleRedaction() {
  for (const m of ['log', 'error', 'warn', 'info']) {
    const orig = console[m].bind(console);
    console[m] = (...args) => orig(...args.map((a) => (typeof a === 'string' ? redact(a) : a instanceof Error ? redact(a.stack || a.message) : redact(a))));
  }
}
