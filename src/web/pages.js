// Trang cho NGƯỜI: /approve (plan chờ duyệt), /approve/:id (duyệt và chạy plan), /halt (dừng khẩn cấp).
// Đăng nhập Google, chỉ email trong ALLOWED_EMAILS. Giao diện ưu tiên điện thoại; ghim được ra màn hình chính.
// Bảng trên trang duyệt dựng từ chính bản ghi trong kho: người duyệt đúng cái server sẽ chạy.
// Bấm "Duyệt và chạy" = người duyệt kích hoạt apply ngay trên server (cùng mọi kiểm tra của applyPlan).

import express from 'express';
import { signToken, verifyToken } from '../auth/tokens.js';
import { escapeHtml, formatTimeVN, startOfDayVN } from '../format.js';
import { planHtmlInfo, planHtmlSections, planSummary, STATUS_VI } from '../core/render.js';
import { approvePlan, rejectPlan, effectiveStatus, STATUS } from '../core/plans.js';
import { applyPlan } from '../core/apply.js';
import { setHalt, pauseAiObjects } from '../core/emergency.js';
import { redact } from '../redact.js';

export const SESSION_COOKIE = 'mfa_session';
// Phiên dài để mở link duyệt trên điện thoại không phải đăng nhập lại. Mỗi lần duyệt vẫn cần CSRF + hash của plan.
export const SESSION_TTL_SEC = 30 * 24 * 3600;
// Đủ dài để mở trang rồi bấm duyệt trong thời hạn của plan (mặc định 5 phút).
const CSRF_TTL_SEC = 6 * 3600;

export function sessionCookie(cfg, email) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  return signToken({ typ: 'session', sub: email, exp }, cfg.signingKey);
}

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

export function setSessionCookie(res, cfg, email) {
  const secure = cfg.publicUrl.startsWith('https://') ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(sessionCookie(cfg, email))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${secure}`);
}

function currentUser(req, cfg) {
  const p = verifyToken(readCookie(req, SESSION_COOKIE), cfg.signingKey, { typ: 'session' });
  return p && cfg.allowedEmails.includes(p.sub) ? p.sub : null;
}

function csrfToken(cfg, email, action) {
  return signToken({ typ: 'csrf', sub: email, act: action, exp: Math.floor(Date.now() / 1000) + CSRF_TTL_SEC }, cfg.signingKey);
}
function checkCsrf(cfg, email, action, token) {
  const p = verifyToken(token, cfg.signingKey, { typ: 'csrf' });
  return !!p && p.sub === email && p.act === action;
}

// Giao diện theo tông công cụ quảng cáo quen thuộc: nền xám nhạt, thẻ trắng viền mảnh, xanh dương chủ đạo. Không dùng logo hay tên thương hiệu của bên thứ ba.
const BLUE = '#1877f2';
const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${BLUE}"/><path d="M144 268l76 76 148-168" fill="none" stroke="#fff" stroke-width="44" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const MANIFEST = JSON.stringify({
  name: 'Duyệt quảng cáo',
  short_name: 'Duyệt QC',
  start_url: '/approve',
  scope: '/',
  display: 'standalone',
  background_color: '#f0f2f5',
  theme_color: BLUE,
  icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
});

const CSS = `
*{box-sizing:border-box}
:root{--bg:#f0f2f5;--card:#fff;--line:#dadde1;--line2:#e4e6eb;--text:#1c2b33;--muted:#65676b;--blue:${BLUE};--blue-d:#166fe5;--blue-bg:#e7f0fd;
--green:#31a24c;--green-bg:#e6f4ea;--amber:#b37400;--amber-bg:#fff4d6;--red:#e41e3f;--red-bg:#fdebec;--gray-bg:#f0f2f5}
html{background:var(--bg)}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;margin:0;color:var(--text);background:var(--bg);font-size:15px;line-height:1.4;-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:rgba(24,119,242,.12)}
a{color:var(--blue);text-decoration:none}a:hover{text-decoration:underline}
.top{position:sticky;top:0;z-index:5;background:var(--card);border-bottom:1px solid var(--line);box-shadow:0 1px 2px rgba(0,0,0,.06);padding-top:env(safe-area-inset-top)}
.top-in{max-width:760px;margin:0 auto;padding:10px 16px;display:flex;align-items:center;gap:12px}
.brand{display:flex;align-items:center;gap:8px;font-weight:700;font-size:16px;color:var(--text)}
.brand img{width:28px;height:28px;border-radius:8px}
.nav{display:flex;gap:4px;margin-left:auto}
.nav a{padding:8px 12px;border-radius:6px;color:var(--text);font-weight:600;font-size:14px}
.nav a:hover{background:var(--gray-bg);text-decoration:none}.nav a.on{background:var(--blue-bg);color:var(--blue)}
main{max-width:760px;margin:0 auto;padding:12px 16px 24px}
.envbar{background:var(--amber-bg);border:1px solid #f5c56b;color:#5c3d00;border-radius:8px;padding:10px 12px;margin:0 0 10px;font-size:14px}
.ctx{color:var(--muted);font-size:13px;margin:0 0 12px;display:flex;align-items:center;gap:6px}
.ctx b{color:var(--text);font-weight:600}
.panel{background:var(--card);border:1px solid var(--line);border-radius:8px;box-shadow:0 1px 2px rgba(0,0,0,.05);padding:16px;margin:0 0 12px}
.panel h2{font-size:15px;font-weight:700;margin:0 0 10px}
h1{font-size:20px;font-weight:700;margin:8px 0 6px;line-height:1.3;overflow-wrap:anywhere}
.meta,.muted{color:var(--muted);font-size:13px}
.chips{display:flex;flex-wrap:wrap;gap:6px}
.chip{display:inline-flex;align-items:center;gap:6px;border-radius:999px;padding:3px 10px;font-size:13px;font-weight:600;background:var(--gray-bg);color:var(--text)}
.chip i{width:8px;height:8px;border-radius:50%;background:currentColor;display:inline-block}
.st-pending_approval{background:var(--amber-bg);color:var(--amber)}.st-approved,.st-applying{background:var(--blue-bg);color:var(--blue)}
.st-done{background:var(--green-bg);color:var(--green)}.st-stopped,.st-rejected{background:var(--red-bg);color:var(--red)}.st-expired{background:var(--gray-bg);color:var(--muted)}
.alert{border-radius:8px;padding:10px 12px;margin:0 0 12px;font-size:14px;border:1px solid}
.alert.warn{background:var(--amber-bg);border-color:#f5c56b;color:#5c3d00}
.alert.bad{background:var(--red-bg);border-color:#f3a5b1;color:#8a0f25}
.alert.ok{background:var(--green-bg);border-color:#a8d8b5;color:#1d5f2e}
.op{border:1px solid var(--line2);border-radius:8px;padding:12px;margin:0 0 8px;background:#fff}
.op:last-child{margin-bottom:0}
.op-h{display:flex;align-items:center;gap:8px;margin-bottom:6px}
.lvl{font-size:12px;font-weight:700;padding:2px 8px;border-radius:4px}
.lvl-campaign{background:#e7f0fd;color:#0b5cc5}.lvl-adset{background:#efe7fd;color:#6b3fc1}.lvl-creative{background:#e6f6f4;color:#0f766e}.lvl-ad{background:#fdf0e6;color:#b4530b}.lvl-other{background:var(--gray-bg);color:var(--muted)}
.act{font-weight:600;font-size:13px}.n{margin-left:auto;color:var(--muted);font-size:12px}
.op-name{font-weight:600;overflow-wrap:anywhere}.id{color:var(--muted);font-weight:400;font-size:12px}
.op-c{margin-top:6px;font-size:15px;display:flex;flex-wrap:wrap;align-items:baseline;gap:6px}
.field{color:var(--muted);font-size:12px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;background:var(--gray-bg);padding:1px 6px;border-radius:4px}
.old{color:var(--muted);text-decoration:line-through}.arrow{color:var(--muted)}
.tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.tag{font-size:12px;background:var(--gray-bg);color:#444950;border-radius:4px;padding:2px 8px}
details.panel summary{cursor:pointer;font-weight:600;font-size:14px}details.panel ul{margin:10px 0 0;padding-left:18px}details.panel li{margin:4px 0;font-size:14px;color:#444950}
.row{display:block;color:inherit}.row:hover{text-decoration:none;border-color:#b0b3b8}
.row .op-name{margin:6px 0 4px}
.kv{display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;font-size:12px;color:var(--muted)}.kv b{font-weight:600;color:#444950}
code{word-break:break-all;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
.bar{position:sticky;bottom:0;background:var(--card);border-top:1px solid var(--line);box-shadow:0 -1px 3px rgba(0,0,0,.06);padding:12px 16px calc(12px + env(safe-area-inset-bottom))}
.bar-in{max-width:760px;margin:0 auto;display:flex;gap:8px;align-items:center}
.bar .hint{color:var(--muted);font-size:12px;margin-right:auto;max-width:50%}
.bar button{white-space:nowrap}
button,.btn{font:inherit;font-size:15px;font-weight:600;padding:0 16px;min-height:40px;border-radius:6px;border:0;cursor:pointer;background:var(--line2);color:var(--text)}
button:hover{filter:brightness(.96)}
.primary{background:var(--blue);color:#fff}.primary:hover{background:var(--blue-d);filter:none}
.danger{background:var(--red);color:#fff}
.bar .primary{min-height:44px;padding:0 22px}
input[type=text]{font:inherit;font-size:15px;padding:10px 12px;width:100%;border:1px solid var(--line);border-radius:6px}
input[type=text]:focus{outline:2px solid var(--blue);border-color:transparent}
.stack{display:flex;flex-wrap:wrap;gap:8px}
.empty{text-align:center;padding:28px 16px;color:var(--muted)}
.sec h2{display:flex;align-items:center;gap:8px}.sec h2 .lvl{font-size:14px;padding:3px 10px}.cnt{font-size:13px;font-weight:400;color:var(--muted)}
.grp{font-size:13px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.03em;margin:14px 0 8px}.sec h2+.grp{margin-top:4px}
.none{color:var(--muted);font-size:14px;overflow-wrap:anywhere}
.soft{background:var(--amber-bg);color:var(--amber);border-radius:6px;padding:8px 10px;font-size:14px}
.info .kv{margin-top:0;font-size:14px}
/* Điện thoại: phần lớn thao tác duyệt diễn ra ở đây */
@media (max-width:600px){
body{font-size:16px}
.top-in{padding:8px 12px;gap:8px}
.brand span{display:none}.brand img{width:32px;height:32px}
.nav{gap:2px}.nav a{padding:0 12px;min-height:44px;display:flex;align-items:center;font-size:15px}
main{padding:8px 0 16px}
.envbar,.ctx,.alert,main>.muted{margin-left:12px;margin-right:12px}
.panel{border-radius:0;border-left:0;border-right:0;padding:14px 12px;margin-bottom:8px}
h1{font-size:18px}
.op{padding:12px 10px}
.op-c{font-size:16px}
.tag{font-size:13px;padding:3px 8px}
.chip{font-size:13px;padding:4px 10px}
.kv{grid-template-columns:1fr;gap:2px}.kv span{margin-top:6px}
.row{min-height:64px}
.bar{padding:10px 12px calc(10px + env(safe-area-inset-bottom))}
.bar-in{flex-wrap:wrap;gap:8px}
.bar .hint{max-width:none;width:100%;margin:0;text-align:center}
.bar button{min-height:52px;font-size:16px;border-radius:8px}
.bar button:not(.primary){flex:1}
.bar .primary{flex:2;padding:0 12px}
.stack{flex-direction:column}.stack button{width:100%;min-height:52px}
button,.btn{min-height:48px}
input[type=text]{font-size:16px;min-height:48px}
details.panel summary{min-height:32px;display:flex;align-items:center}
label{display:flex;gap:10px;align-items:flex-start;font-size:16px}
input[type=checkbox]{width:22px;height:22px;flex:none;margin-top:1px}
}
`;

function page(title, body) {
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="${BLUE}"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icon.svg" type="image/svg+xml">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Duyệt QC">
<title>${escapeHtml(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;
}

function sendPage(res, status, title, body) {
  res
    .status(status)
    .set({
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    })
    .send(page(title, body));
}

/** Thanh trên cùng: tên công cụ và hai trang. `on` = trang đang mở. */
function topBar(on) {
  const link = (href, label, key) => `<a href="${href}"${on === key ? ' class="on"' : ''}>${label}</a>`;
  return `<header class="top"><div class="top-in"><a class="brand" href="/approve"><img src="/icon.svg" alt=""><span>Duyệt quảng cáo</span></a>
<nav class="nav">${link('/halt', 'Dừng khẩn cấp', 'halt')}</nav></div></header>`;
}

/** Chip trạng thái plan, màu theo trạng thái. */
function statusChip(st) {
  return `<span class="chip st-${escapeHtml(st)}"><i></i>${escapeHtml(STATUS_VI[st] ?? st)}</span>`;
}

function applyMessage(r) {
  if (r.ok) return { kind: 'ok', text: `Đã chạy xong ${r.done.length}/${r.total} thao tác trên Meta.` };
  return { kind: 'bad', text: `DỪNG ở thao tác #${r.failedAt}/${r.total}: ${r.error}. Đã làm ${r.done.length} thao tác, các thao tác còn lại KHÔNG được thực hiện.` };
}

export function createWebRouter({ cfg, store, client }) {
  const r = express.Router();
  // Môi trường thử: dải cảnh báo đầu mọi trang và tiền tố tiêu đề, để người duyệt không nhầm với tài khoản thật.
  const isTest = cfg.environment && cfg.environment !== 'prod';
  const envTag = isTest ? escapeHtml(cfg.environment.toUpperCase()) : '';
  const banner = isTest ? `<div class="envbar"><b>[${envTag}]</b> Môi trường thử (${escapeHtml(cfg.accountLabel ?? cfg.label ?? '')}), không phải tài khoản thật.</div>` : '';
  // Mọi trang ghi ngữ cảnh của service (company · department · account): người duyệt biết plan chạy trên tài khoản nào.
  const ctxLine = cfg.label ? `<div class="ctx">Tài khoản quảng cáo: <b>${escapeHtml(cfg.label)}</b>${cfg.accountLabel ? ` · ${escapeHtml(cfg.accountLabel)}` : ''}</div>` : '';
  // on = mục đang mở trên thanh trên cùng; bar = thanh nút dính đáy màn hình (nằm ngoài <main>).
  const send = (res, status, title, body, { on, bar = '' } = {}) =>
    sendPage(res, status, isTest ? `[${envTag}] ${title}` : title, `${topBar(on)}<main>${banner}${ctxLine}${body}</main>${bar}`);
  r.use(express.urlencoded({ extended: false, limit: '20kb' }));

  // Tên tài khoản quảng cáo cho phần "Tài khoản quảng cáo" của trang duyệt; đọc từ Meta, giữ 10 phút, lỗi thì để trống.
  let acctCache = null;
  const accountInfo = async () => {
    if (acctCache && acctCache.exp > Date.now()) return acctCache.value;
    let name = null;
    try {
      name = (await client.get(`/act_${cfg.accountId}`, { fields: 'name' }))?.name ?? null;
    } catch {
      name = null;
    }
    const value = { id: cfg.accountId, name };
    if (name) acctCache = { value, exp: Date.now() + 600_000 };
    return value;
  };

  const requireUser = (req, res, next) => {
    const email = currentUser(req, cfg);
    if (!email) return res.redirect(302, `/login?return=${encodeURIComponent(req.originalUrl)}`);
    req.userEmail = email;
    next();
  };

  // ---------- ghim ra màn hình chính (công khai, không chứa dữ liệu) ----------
  r.get('/manifest.webmanifest', (_req, res) => res.type('application/manifest+json').set('Cache-Control', 'public, max-age=86400').send(MANIFEST));
  r.get('/icon.svg', (_req, res) => res.type('image/svg+xml').set('Cache-Control', 'public, max-age=86400').send(ICON_SVG));
  r.get('/', (_req, res) => res.redirect(302, '/approve'));

  // ---------- không có trang danh sách: mỗi plan một link riêng, hết hạn sau cfg.planTtlMinutes phút ----------
  r.get('/approve', requireUser, (req, res) => {
    send(
      res,
      200,
      'Duyệt plan',
      `<section class="panel"><h1>Mỗi plan có một link duyệt riêng</h1>
<p>Claude gửi link duyệt ngay khi lập plan. Mở đúng link đó để xem và duyệt. Link chỉ dùng được trong <b>${cfg.planTtlMinutes} phút</b> kể từ lúc tạo; quá hạn thì nhờ Claude lập plan mới.</p></section>
<p class="muted">Đăng nhập: ${escapeHtml(req.userEmail)}</p>`,
      { on: 'approve' }
    );
  });

  // ---------- xem và duyệt một plan ----------
  r.get('/approve/:id', requireUser, async (req, res) => {
    const plan = await store.getPlan(req.params.id);
    if (!plan) return send(res, 404, 'Không có plan', '<section class="panel"><h1>Không có plan này</h1><p>Kiểm tra lại link Claude đã gửi.</p></section>', { on: 'approve' });
    const st = effectiveStatus(plan);
    const warnings = [
      ...(plan.ops.some((o) => o.force) ? ['Plan có thao tác FORCE (vượt bước tăng ngân sách).'] : []),
      ...(plan.warnings || []),
    ];
    const csrf = csrfToken(cfg, req.userEmail, `approve:${plan.plan_id}`);
    const hidden = `<input type="hidden" name="sha256" value="${escapeHtml(plan.sha256)}"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}">`;
    let bar = '';
    const blockers = [];
    const form = (hint, buttons) =>
      `<form class="bar" method="post" action="/approve/${encodeURIComponent(plan.plan_id)}">${hidden}<div class="bar-in"><span class="hint">${hint}</span>${buttons}</div></form>`;
    if (st === STATUS.PENDING) {
      bar = form('Bấm "Duyệt và chạy" là server gửi đúng các thay đổi trên lên Meta ngay.', '<button name="decision" value="reject">Từ chối</button><button class="primary" name="decision" value="approve">Duyệt và chạy</button>');
    } else if (st === STATUS.APPROVED) {
      const h = await store.getHalt();
      if (h?.on) blockers.push('Đang DỪNG KHẨN CẤP: tắt trên trang Dừng khẩn cấp trước khi chạy.');
      const applied = await store.countApplyStartsSince(startOfDayVN(Date.now()));
      if (applied >= cfg.maxAppliesPerDay) blockers.push(`Hôm nay đã apply ${applied} plan, chạm giới hạn ${cfg.maxAppliesPerDay}/ngày.`);
      bar = form('Plan đã duyệt nhưng chưa chạy được.', '<button name="decision" value="reject">Huỷ plan</button><button class="primary" name="decision" value="apply">Chạy</button>');
    }
    const resultBox = plan.result
      ? st === STATUS.DONE
        ? `<div class="alert ok">✓ Đã chạy xong ${plan.result.done?.length ?? 0}/${plan.ops.length} thao tác trên Meta.</div>`
        : `<div class="alert bad">Kết quả: <code>${escapeHtml(redact(JSON.stringify(plan.result)))}</code></div>`
      : '';
    send(
      res,
      200,
      `Duyệt plan ${plan.plan_id}`,
      `<section class="panel">
<div class="chips">${statusChip(st)}<span class="chip">${escapeHtml(planSummary(plan))}</span></div>
<h1>${escapeHtml(plan.description)}</h1>
<div class="meta">Hết hạn ${escapeHtml(formatTimeVN(plan.expires_at))} · ${plan.ops.length} thao tác · tiền VND (1 đơn vị API = 1 ₫)</div>
</section>
${warnings.map((w) => `<div class="alert warn">⚠️ ${escapeHtml(w)}</div>`).join('')}
${blockers.map((b) => `<div class="alert bad">${escapeHtml(b)}</div>`).join('')}
${resultBox}
${plan.approval ? `<div class="alert ok">Duyệt bởi ${escapeHtml(plan.approval.by)} lúc ${escapeHtml(formatTimeVN(plan.approval.at))}</div>` : ''}
${planHtmlInfo(plan, await accountInfo())}
${planHtmlSections(plan)}
${plan.notes?.length ? `<details class="panel"><summary>Mặc định đã áp theo rule (${plan.notes.length})</summary><ul>${plan.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul></details>` : ''}
<details class="panel"><summary>Thông tin kỹ thuật</summary><div class="kv" style="margin-top:10px">
<span>Plan</span><code>${escapeHtml(plan.plan_id)}</code>
<span>Tạo</span><b>${escapeHtml(formatTimeVN(plan.created_at))} bởi ${escapeHtml(plan.requested_by ?? '?')}</b>
<span>Bộ rule</span><code>${escapeHtml(plan.policy_version)}</code>
<span>SHA-256</span><code>${escapeHtml(plan.sha256)}</code>
<span>Đăng nhập</span><b>${escapeHtml(req.userEmail)}</b></div></details>`,
      { on: 'approve', bar }
    );
  });

  r.post('/approve/:id', requireUser, async (req, res) => {
    const id = req.params.id;
    const back = `/approve/${encodeURIComponent(id)}`;
    const fail = (status, title, msg) =>
      send(res, status, title, `<section class="panel"><h1>${escapeHtml(title)}</h1><div class="alert bad">${escapeHtml(redact(msg))}</div><a href="${back}">← Quay lại plan</a></section>`, { on: 'approve' });
    if (!checkCsrf(cfg, req.userEmail, `approve:${id}`, req.body.csrf)) return fail(403, 'Phiên duyệt không hợp lệ', 'Tải lại trang và thử lại.');
    const decision = req.body.decision;
    try {
      if (decision === 'reject') {
        await rejectPlan(store, id, { by: req.userEmail });
        return res.redirect(303, back);
      }
      if (decision !== 'approve' && decision !== 'apply') throw new Error('Thiếu quyết định.');
      const plan = await store.getPlan(id);
      if (!plan) return fail(404, 'Không có plan', 'Không có plan này.');
      const st = effectiveStatus(plan);
      if (decision === 'approve') {
        // Bấm hai lần (mạng chậm trên điện thoại): plan đã qua bước duyệt thì chỉ hiện trạng thái hiện tại.
        if (st !== STATUS.PENDING) return res.redirect(303, back);
        await approvePlan(store, id, { by: req.userEmail, sha256: req.body.sha256 });
      } else if (st !== STATUS.APPROVED) {
        return res.redirect(303, back);
      }
    } catch (e) {
      return fail(409, 'Không thực hiện được', e.message);
    }
    // Plan đã được người này duyệt: chạy ngay. applyPlan tự kiểm tra kill switch, giới hạn/ngày, hash, hạn, preflight.
    try {
      const result = await applyPlan(store, client, cfg, id, { by: req.userEmail });
      if (!result.ok) return fail(200, 'Dừng giữa chừng', applyMessage(result).text);
      return res.redirect(303, back);
    } catch (e) {
      return fail(409, 'Đã duyệt nhưng chưa chạy', `${e.message}\nPlan vẫn ở trạng thái hiện tại; mở lại plan để xem và chạy lại khi đã xử lý xong.`);
    }
  });

  // ---------- dừng khẩn cấp ----------
  r.get('/halt', requireUser, async (req, res) => {
    const h = await store.getHalt();
    const csrf = csrfToken(cfg, req.userEmail, 'halt');
    const msg = req.query.msg ? `<div class="alert ok">${escapeHtml(String(req.query.msg).slice(0, 300))}</div>` : '';
    send(
      res,
      200,
      'Dừng khẩn cấp',
      `${msg}<section class="panel"><h1>Dừng khẩn cấp</h1>
${h.on ? `<div class="alert bad">ĐANG DỪNG từ ${escapeHtml(formatTimeVN(h.at))}, bởi ${escapeHtml(h.by ?? '?')}${h.reason ? `. Lý do: ${escapeHtml(h.reason)}` : ''}. Không plan nào được lập hay apply.</div>` : '<div class="alert ok">● Đang hoạt động bình thường.</div>'}
<form method="post" action="/halt"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}">
${h.on
  ? `<p><label><input type="checkbox" name="confirm" value="yes" required> Tôi đã kiểm tra xong, cho agent hoạt động lại</label></p><button class="primary" name="action" value="off">Tắt dừng khẩn cấp</button>`
  : `<p><input type="text" name="reason" placeholder="Lý do (không bắt buộc)" maxlength="200"></p>
<div class="stack"><button class="danger" name="action" value="on">Bật dừng khẩn cấp</button>
<button class="danger" name="action" value="on_and_pause">Bật dừng + tắt mọi ad ${escapeHtml(cfg.namePrefix)} đang chạy</button></div>`}
</form></section>
<p class="muted">Dừng mạnh hơn: tắt service Cloud Run, hoặc disable version của secret token Meta trên Console. Đăng nhập: ${escapeHtml(req.userEmail)}</p>`,
      { on: 'halt' }
    );
  });

  r.post('/halt', requireUser, async (req, res) => {
    if (!checkCsrf(cfg, req.userEmail, 'halt', req.body.csrf)) return send(res, 403, 'Từ chối', '<section class="panel"><h1>Phiên không hợp lệ</h1><p>Tải lại trang và thử lại.</p></section>', { on: 'halt' });
    const by = req.userEmail;
    const reason = String(req.body.reason || '').slice(0, 200);
    try {
      if (req.body.action === 'on') {
        await setHalt(store, { on: true, by, reason });
        return res.redirect(303, '/halt?msg=' + encodeURIComponent('Đã bật dừng khẩn cấp.'));
      }
      if (req.body.action === 'on_and_pause') {
        await setHalt(store, { on: true, by, reason });
        const r2 = await pauseAiObjects(store, client, cfg, { by });
        const m = `Đã bật dừng khẩn cấp. Tắt được ${r2.paused.length} đối tượng${r2.failed.length ? `, ${r2.failed.length} CHƯA tắt được: tắt tay trên Ads Manager ngay` : ''}.`;
        return res.redirect(303, '/halt?msg=' + encodeURIComponent(m));
      }
      if (req.body.action === 'off') {
        if (req.body.confirm !== 'yes') throw new Error('Cần đánh dấu xác nhận.');
        await setHalt(store, { on: false, by, reason: '' });
        return res.redirect(303, '/halt?msg=' + encodeURIComponent('Đã tắt dừng khẩn cấp.'));
      }
      throw new Error('Thao tác không hợp lệ.');
    } catch (e) {
      return send(res, 500, 'Lỗi', `<section class="panel"><h1>Lỗi</h1><div class="alert bad">${escapeHtml(redact(e.message))}</div><a href="/halt">← Quay lại</a></section>`, { on: 'halt' });
    }
  });

  return r;
}
