// Dựng các thao tác tạo mới từ template JSON có biến {{ten_bien}}.
// Biến có sẵn: {{PREFIX}} (META_NAME_PREFIX), {{PAGE_ID}} (default_page trong pages.json),
// {{URL_TAGS}}, {{TRACKING_SPECS}} (ad-defaults.json, dùng nguyên giá trị: Meta tự thay {{…}} bên trong url_tags).
// Tham chiếu giữa các bước: "$ref:<ref>" sẽ được thay bằng ID thật khi apply.

const VAR_RE = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}/g;
const WHOLE_VAR_RE = /^\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}$/;

export function renderValue(value, vars, missing) {
  if (typeof value === 'string') {
    const whole = value.match(WHOLE_VAR_RE);
    if (whole) {
      if (!(whole[1] in vars)) missing.add(whole[1]);
      return vars[whole[1]];
    }
    return value.replace(VAR_RE, (_, k) => {
      if (!(k in vars)) {
        missing.add(k);
        return '';
      }
      return String(vars[k]);
    });
  }
  if (Array.isArray(value)) return value.map((v) => renderValue(v, vars, missing));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, renderValue(v, vars, missing)]));
  }
  return value;
}

function prefixRefs(value, ns) {
  if (typeof value === 'string' && value.startsWith('$ref:')) return `$ref:${ns}.${value.slice(5)}`;
  if (Array.isArray(value)) return value.map((v) => prefixRefs(v, ns));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, prefixRefs(v, ns)]));
  return value;
}

function coerce(name, spec, raw) {
  const type = spec?.type || 'string';
  if (type === 'number') {
    const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
    if (!Number.isFinite(n)) throw new Error(`Biến ${name}: "${raw}" không phải số.`);
    if (spec.min !== undefined && n < spec.min) throw new Error(`Biến ${name}: ${n} < ${spec.min}.`);
    if (spec.max !== undefined && n > spec.max) throw new Error(`Biến ${name}: ${n} > ${spec.max}.`);
    return n;
  }
  if (type === 'integer') {
    const n = Number(raw);
    if (!Number.isInteger(n)) throw new Error(`Biến ${name}: "${raw}" không phải số nguyên.`);
    if (spec.min !== undefined && n < spec.min) throw new Error(`Biến ${name}: ${n} < ${spec.min}.`);
    if (spec.max !== undefined && n > spec.max) throw new Error(`Biến ${name}: ${n} > ${spec.max}.`);
    return n;
  }
  if (type === 'vnd') return String(raw).trim(); // guard sẽ kiểm tra (parseVnd)
  if (type === 'digits') {
    const s = String(raw).trim();
    if (!/^\d+$/.test(s)) throw new Error(`Biến ${name}: "${raw}" phải chỉ gồm chữ số.`);
    return s;
  }
  const s = String(raw);
  if (!s.trim()) throw new Error(`Biến ${name}: trống.`);
  return s;
}

/**
 * Trả về danh sách ops { ref, edge, params, label } cho một hoặc nhiều bộ biến.
 */
export function buildOpsFromTemplate(template, varsList, builtins) {
  if (!template || !Array.isArray(template.ops) || template.ops.length === 0) throw new Error('Template không có ops.');
  const list = Array.isArray(varsList) ? varsList : [varsList];
  if (list.length === 0) throw new Error('File vars rỗng.');
  if (list.length > 50) throw new Error('Tối đa 50 bộ biến trong một plan.');
  const specs = template.variables || {};
  const ops = [];

  list.forEach((rawVars, i) => {
    const ns = `b${i + 1}`;
    const vars = { ...builtins };
    for (const [name, spec] of Object.entries(specs)) {
      const raw = rawVars?.[name] ?? spec.default;
      if (raw === undefined || raw === null || raw === '') throw new Error(`Bộ biến #${i + 1}: thiếu biến "${name}".`);
      vars[name] = coerce(name, spec, raw);
    }
    for (const k of Object.keys(rawVars || {})) {
      if (!(k in specs)) throw new Error(`Bộ biến #${i + 1}: biến lạ "${k}" (template không khai báo).`);
    }
    const seen = new Set();
    for (const op of template.ops) {
      if (!op.ref || !op.edge || !op.params) throw new Error('Mỗi op trong template cần ref, edge, params.');
      if (seen.has(op.ref)) throw new Error(`Template trùng ref "${op.ref}".`);
      seen.add(op.ref);
      const missing = new Set();
      const params = prefixRefs(renderValue(op.params, vars, missing), ns);
      if (missing.size) throw new Error(`Bộ biến #${i + 1}: thiếu giá trị cho ${[...missing].join(', ')}.`);
      ops.push({ ref: `${ns}.${op.ref}`, edge: op.edge, params, label: vars.chi_nhanh ?? ns });
    }
  });
  return ops;
}

/** Thay "$ref:x" bằng ID đã tạo. Ném lỗi nếu ref chưa có. */
export function resolveRefs(value, refs) {
  if (typeof value === 'string' && value.startsWith('$ref:')) {
    const k = value.slice(5);
    if (!(k in refs)) throw new Error(`Tham chiếu ${value} chưa được tạo.`);
    return refs[k];
  }
  if (Array.isArray(value)) return value.map((v) => resolveRefs(v, refs));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveRefs(v, refs)]));
  return value;
}

/** Liệt kê các "$ref:x" trong một giá trị. */
export function collectRefs(value, out = new Set()) {
  if (typeof value === 'string' && value.startsWith('$ref:')) out.add(value.slice(5));
  else if (Array.isArray(value)) value.forEach((v) => collectRefs(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectRefs(v, out));
  return out;
}
