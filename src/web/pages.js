// Trang cho NGƯỜI: /approve (plan chờ duyệt), /approve/:id (duyệt và chạy plan), /halt (dừng khẩn cấp).
// Đăng nhập Google, chỉ email trong ALLOWED_EMAILS. Giao diện ưu tiên điện thoại; ghim được ra màn hình chính.
// Bảng trên trang duyệt dựng từ chính bản ghi trong kho: người duyệt đúng cái server sẽ chạy.
// Bấm "Duyệt và chạy" = người duyệt kích hoạt apply ngay trên server (cùng mọi kiểm tra của applyPlan).

import express from 'express';
import { signToken, verifyToken } from '../auth/tokens.js';
import { escapeHtml, formatTimeVN, startOfDayVN } from '../format.js';
import { planHtmlCards, planSummary, STATUS_VI } from '../core/render.js';
import { approvePlan, rejectPlan, effectiveStatus, STATUS } from '../core/plans.js';
import { applyPlan } from '../core/apply.js';
import { setHalt, pauseAiObjects } from '../core/emergency.js';
import { redact } from '../redact.js';

export const SESSION_COOKIE = 'mfa_session';
// Phiên dài để mở link duyệt trên điện thoại không phải đăng nhập lại. Mỗi lần duyệt vẫn cần CSRF + hash của plan.
export const SESSION_TTL_SEC = 30 * 24 * 3600;
// Đủ dài để mở trang rồi bấm duyệt trong thời hạn của plan (mặc định 4 giờ).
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

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#1a7f37"/><path d="M140 270l78 78 154-176" fill="none" stroke="#fff" stroke-width="48" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const MANIFEST = JSON.stringify({
  name: 'Duyệt quảng cáo',
  short_name: 'Duyệt QC',
  start_url: '/approve',
  scope: '/',
  display: 'standalone',
  background_color: '#ffffff',
  theme_color: '#1a7f37',
  icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
});

function page(title, body) {
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#1a7f37"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/icon.svg" type="image/svg+xml">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Duyệt QC">
<title>${escapeHtml(title)}</title><style>
*{box-sizing:border-box}
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0 auto;padding:16px 16px 0;color:#1f2328;background:#fff;max-width:640px;font-size:16px}
h1{font-size:19px;margin:4px 0 8px;line-height:1.35}p,li{line-height:1.5}.muted{color:#59636e;font-size:13px}
a{color:#0969da}nav{display:flex;gap:16px;font-size:14px;margin-bottom:8px}
.summary{font-size:17px;font-weight:600;background:#f6f8fa;border-radius:10px;padding:12px;margin:8px 0}
.card{border:1px solid #d1d9e0;border-radius:10px;padding:10px 12px;margin:8px 0}
.card-h{font-weight:600}.card-o{margin:2px 0;word-break:break-word}.card-c{margin:4px 0;font-size:17px}
.row{display:block;text-decoration:none;color:inherit}
.warn{background:#fff8c5;border:1px solid #d4a72c;padding:10px 12px;border-radius:10px;margin:8px 0}
.bad{background:#ffebe9;border:1px solid #cf222e;padding:10px 12px;border-radius:10px;margin:8px 0}
.ok{background:#dafbe1;border:1px solid #1a7f37;padding:10px 12px;border-radius:10px;margin:8px 0}
.bar{position:sticky;bottom:0;background:#fff;border-top:1px solid #d1d9e0;padding:12px 0 calc(12px + env(safe-area-inset-bottom));margin-top:16px;display:flex;gap:8px}
button{font-size:16px;padding:12px 18px;border-radius:10px;border:1px solid #d1d9e0;background:#fff;cursor:pointer;min-height:48px}
.bar .primary{flex:1;font-size:18px;font-weight:600;min-height:56px}
.primary{background:#1a7f37;color:#fff;border-color:#1a7f37}.danger{background:#cf222e;color:#fff;border-color:#cf222e}
code{word-break:break-all;font-size:12px}input[type=text]{font-size:16px;padding:10px;width:100%}
.foot{padding-bottom:calc(16px + env(safe-area-inset-bottom))}
</style></head><body>${body}</body></html>`;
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

const NAV = '<nav><a href="/approve">Plan chờ duyệt</a><a href="/halt">Dừng khẩn cấp</a></nav>';

function applyMessage(r) {
  if (r.ok) return { kind: 'ok', text: `Đã chạy xong ${r.done.length}/${r.total} thao tác trên Meta.` };
  return { kind: 'bad', text: `DỪNG ở thao tác #${r.failedAt}/${r.total}: ${r.error}. Đã làm ${r.done.length} thao tác, các thao tác còn lại KHÔNG được thực hiện.` };
}

export function createWebRouter({ cfg, store, client }) {
  const r = express.Router();
  // Môi trường thử: dải cảnh báo đầu mọi trang và tiền tố tiêu đề, để người duyệt không nhầm với tài khoản thật.
  const isTest = cfg.environment && cfg.environment !== 'prod';
  const envTag = isTest ? escapeHtml(cfg.environment.toUpperCase()) : '';
  const banner = isTest ? `<div class="warn"><b>[${envTag}]</b> Môi trường thử (${escapeHtml(cfg.accountLabel ?? cfg.label ?? '')}), không phải tài khoản thật.</div>` : '';
  // Mọi trang ghi ngữ cảnh của service (company · department · account): người duyệt biết plan chạy trên tài khoản nào.
  const ctxLine = cfg.label ? `<p class="muted">Tài khoản: ${escapeHtml(cfg.label)}${cfg.accountLabel ? ` (${escapeHtml(cfg.accountLabel)})` : ''}</p>` : '';
  const send = (res, status, title, body) => sendPage(res, status, isTest ? `[${envTag}] ${title}` : title, banner + ctxLine + body);
  r.use(express.urlencoded({ extended: false, limit: '20kb' }));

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

  // ---------- danh sách plan chờ duyệt ----------
  r.get('/approve', requireUser, async (req, res) => {
    const now = Date.now();
    const pending = (await store.listPlans(STATUS.PENDING, 50)).filter((p) => effectiveStatus(p, now) === STATUS.PENDING);
    const approved = (await store.listPlans(STATUS.APPROVED, 20)).filter((p) => effectiveStatus(p, now) === STATUS.APPROVED);
    const item = (p) => `<a class="row card" href="/approve/${encodeURIComponent(p.plan_id)}"><div class="card-h">${escapeHtml(planSummary(p))}</div>
<div class="card-o">${escapeHtml(p.description)}</div><div class="muted">${escapeHtml(formatTimeVN(p.created_at))} · hết hạn ${escapeHtml(formatTimeVN(p.expires_at))}</div></a>`;
    send(
      res,
      200,
      'Plan chờ duyệt',
      `${NAV}<h1>Plan chờ duyệt (${pending.length})</h1>
${pending.length ? pending.map(item).join('') : '<p class="muted">Không có plan nào đang chờ. Nhờ Claude lập plan rồi quay lại đây.</p>'}
${approved.length ? `<h1>Đã duyệt, chưa chạy được (${approved.length})</h1>${approved.map(item).join('')}` : ''}
<p class="muted foot">Đăng nhập: ${escapeHtml(req.userEmail)}</p>`
    );
  });

  // ---------- xem và duyệt một plan ----------
  r.get('/approve/:id', requireUser, async (req, res) => {
    const plan = await store.getPlan(req.params.id);
    if (!plan) return send(res, 404, 'Không có plan', `${NAV}<h1>Không có plan này</h1>`);
    const st = effectiveStatus(plan);
    const warnings = [
      ...(plan.ops.some((o) => o.force) ? ['Plan có thao tác FORCE (vượt bước tăng ngân sách).'] : []),
      ...(plan.warnings || []),
    ];
    const csrf = csrfToken(cfg, req.userEmail, `approve:${plan.plan_id}`);
    const hidden = `<input type="hidden" name="sha256" value="${escapeHtml(plan.sha256)}"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}">`;
    let actions = '';
    const blockers = [];
    if (st === STATUS.PENDING) {
      actions = `<form class="bar" method="post" action="/approve/${encodeURIComponent(plan.plan_id)}">${hidden}
<button name="decision" value="reject">Từ chối</button><button class="primary" name="decision" value="approve">Duyệt và chạy</button></form>`;
    } else if (st === STATUS.APPROVED) {
      const h = await store.getHalt();
      if (h?.on) blockers.push('Đang DỪNG KHẨN CẤP: tắt trên trang Dừng khẩn cấp trước khi chạy.');
      const applied = await store.countApplyStartsSince(startOfDayVN(Date.now()));
      if (applied >= cfg.maxAppliesPerDay) blockers.push(`Hôm nay đã apply ${applied} plan, chạm giới hạn ${cfg.maxAppliesPerDay}/ngày.`);
      actions = `<form class="bar" method="post" action="/approve/${encodeURIComponent(plan.plan_id)}">${hidden}
<button name="decision" value="reject">Huỷ plan</button><button class="primary" name="decision" value="apply">Chạy</button></form>`;
    }
    const resultBox = plan.result
      ? st === STATUS.DONE
        ? `<div class="ok">✓ Đã chạy xong ${plan.result.done?.length ?? 0}/${plan.ops.length} thao tác trên Meta.</div>`
        : `<div class="bad">Kết quả: <code>${escapeHtml(redact(JSON.stringify(plan.result)))}</code></div>`
      : '';
    send(
      res,
      200,
      `Duyệt plan ${plan.plan_id}`,
      `${NAV}<div class="summary">${escapeHtml(planSummary(plan))}</div>
<h1>${escapeHtml(plan.description)}</h1>
<p>Trạng thái: <b>${escapeHtml(STATUS_VI[st] ?? st)}</b> · hết hạn ${escapeHtml(formatTimeVN(plan.expires_at))}</p>
${warnings.map((w) => `<div class="warn">⚠️ ${escapeHtml(w)}</div>`).join('')}
${plan.notes?.length ? `<details class="muted"><summary>Mặc định đã áp theo rule (${plan.notes.length})</summary><ul>${plan.notes.map((n) => `<li>ℹ️ ${escapeHtml(n)}</li>`).join('')}</ul></details>` : ''}
${blockers.map((b) => `<div class="bad">${escapeHtml(b)}</div>`).join('')}
${planHtmlCards(plan)}
${plan.approval ? `<div class="ok">Duyệt bởi ${escapeHtml(plan.approval.by)} lúc ${escapeHtml(formatTimeVN(plan.approval.at))}</div>` : ''}
${resultBox}
<p class="muted">Tiền VND (1 đơn vị API = 1 ₫). Plan <code>${escapeHtml(plan.plan_id)}</code> · tạo ${escapeHtml(formatTimeVN(plan.created_at))} bởi ${escapeHtml(plan.requested_by ?? '?')} · bộ rule ${escapeHtml(plan.policy_version)} · SHA-256 <code>${escapeHtml(plan.sha256)}</code> · đăng nhập ${escapeHtml(req.userEmail)}</p>
${st === STATUS.PENDING ? '<p class="muted">Bấm "Duyệt và chạy" là server gửi đúng các thay đổi trên lên Meta ngay. Không cần nhắn lại Claude.</p>' : ''}
${actions || '<div class="foot"></div>'}`
    );
  });

  r.post('/approve/:id', requireUser, async (req, res) => {
    const id = req.params.id;
    const back = `/approve/${encodeURIComponent(id)}`;
    const fail = (status, title, msg) => send(res, status, title, `${NAV}<h1>${escapeHtml(title)}</h1><div class="bad">${escapeHtml(redact(msg))}</div><p><a href="${back}">Quay lại plan</a></p>`);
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
    const msg = req.query.msg ? `<div class="ok">${escapeHtml(String(req.query.msg).slice(0, 300))}</div>` : '';
    send(
      res,
      200,
      'Dừng khẩn cấp',
      `${NAV}<h1>Dừng khẩn cấp</h1>${msg}
${h.on ? `<div class="bad">ĐANG DỪNG từ ${escapeHtml(formatTimeVN(h.at))}, bởi ${escapeHtml(h.by ?? '?')}${h.reason ? `. Lý do: ${escapeHtml(h.reason)}` : ''}. Không plan nào được lập hay apply.</div>` : '<div class="ok">Đang hoạt động bình thường.</div>'}
<form method="post" action="/halt"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}">
${h.on
  ? `<p><label><input type="checkbox" name="confirm" value="yes" required> Tôi đã kiểm tra xong, cho agent hoạt động lại</label></p><button name="action" value="off">Tắt dừng khẩn cấp</button>`
  : `<p><input type="text" name="reason" placeholder="Lý do (không bắt buộc)" maxlength="200"></p>
<button class="danger" name="action" value="on">Bật dừng khẩn cấp</button>
<button class="danger" name="action" value="on_and_pause">Bật dừng + tắt mọi ad ${escapeHtml(cfg.namePrefix)} đang chạy</button>`}
</form>
<p class="muted">Dừng mạnh hơn: tắt service Cloud Run, hoặc disable version của secret token Meta trên Console. Đăng nhập: ${escapeHtml(req.userEmail)}</p>`
    );
  });

  r.post('/halt', requireUser, async (req, res) => {
    if (!checkCsrf(cfg, req.userEmail, 'halt', req.body.csrf)) return send(res, 403, 'Từ chối', '<h1>Phiên không hợp lệ</h1><p>Tải lại trang và thử lại.</p>');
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
      return send(res, 500, 'Lỗi', `<h1>Lỗi</h1><div class="bad">${escapeHtml(redact(e.message))}</div><p><a href="/halt">Quay lại</a></p>`);
    }
  });

  return r;
}
