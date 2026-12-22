// Trang cho NGƯỜI: /approve/:id (duyệt plan), /halt (dừng khẩn cấp). Đăng nhập Google, chỉ email trong ALLOWED_EMAILS.
// Bảng trên trang duyệt dựng từ chính bản ghi trong kho: người duyệt đúng cái server sẽ chạy.

import express from 'express';
import { signToken, verifyToken } from '../auth/tokens.js';
import { escapeHtml, formatTimeVN } from '../format.js';
import { planHtmlTable, STATUS_VI } from '../core/render.js';
import { approvePlan, rejectPlan, effectiveStatus, STATUS } from '../core/plans.js';
import { setHalt, pauseAiObjects } from '../core/emergency.js';
import { redact } from '../redact.js';

export const SESSION_COOKIE = 'mfa_session';
const SESSION_TTL_SEC = 12 * 3600;
const CSRF_TTL_SEC = 3600;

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

function page(title, body) {
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)}</title><style>
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;padding:16px;color:#1f2328;background:#fff;max-width:960px}
h1{font-size:20px;margin:0 0 8px}p,li{line-height:1.5}.muted{color:#59636e;font-size:13px}
table{border-collapse:collapse;width:100%;font-size:14px;margin:12px 0;display:block;overflow-x:auto}
th,td{border:1px solid #d1d9e0;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f6f8fa}td.r{text-align:right;white-space:nowrap}
.warn{background:#fff8c5;border:1px solid #d4a72c;padding:8px 10px;border-radius:6px;margin:8px 0}
.bad{background:#ffebe9;border:1px solid #cf222e;padding:8px 10px;border-radius:6px;margin:8px 0}
.ok{background:#dafbe1;border:1px solid #1a7f37;padding:8px 10px;border-radius:6px;margin:8px 0}
button{font-size:16px;padding:10px 18px;border-radius:6px;border:1px solid #d1d9e0;margin:4px 8px 4px 0;cursor:pointer}
.primary{background:#1a7f37;color:#fff;border-color:#1a7f37}.danger{background:#cf222e;color:#fff;border-color:#cf222e}
code{word-break:break-all;font-size:12px}input[type=text]{font-size:15px;padding:6px;width:100%;max-width:420px}
</style></head><body>${body}</body></html>`;
}

function send(res, status, title, body) {
  res
    .status(status)
    .set({
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    })
    .send(page(title, body));
}

export function createWebRouter({ cfg, store, client }) {
  const r = express.Router();
  r.use(express.urlencoded({ extended: false, limit: '20kb' }));

  const requireUser = (req, res, next) => {
    const email = currentUser(req, cfg);
    if (!email) return res.redirect(302, `/login?return=${encodeURIComponent(req.originalUrl)}`);
    req.userEmail = email;
    next();
  };

  // ---------- duyệt plan ----------
  r.get('/approve/:id', requireUser, async (req, res) => {
    const plan = await store.getPlan(req.params.id);
    if (!plan) return send(res, 404, 'Không có plan', '<h1>Không có plan này</h1>');
    const st = effectiveStatus(plan);
    const warnings = [
      ...(plan.ops.some((o) => o.force) ? ['Plan có thao tác FORCE (vượt bước tăng ngân sách).'] : []),
      ...(plan.warnings || []),
    ];
    let actions = '';
    if (st === STATUS.PENDING) {
      const csrf = csrfToken(cfg, req.userEmail, `approve:${plan.plan_id}`);
      actions = `<form method="post" action="/approve/${encodeURIComponent(plan.plan_id)}">
<input type="hidden" name="sha256" value="${escapeHtml(plan.sha256)}"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}">
<button class="primary" name="decision" value="approve">Duyệt</button><button name="decision" value="reject">Từ chối</button></form>
<p class="muted">Duyệt xong, nhắn Claude "đã duyệt" để apply. Duyệt chỉ có hiệu lực cho đúng plan và đúng nội dung này.</p>`;
    }
    send(
      res,
      200,
      `Duyệt plan ${plan.plan_id}`,
      `<h1>${escapeHtml(plan.description)}</h1>
<p>Trạng thái: <b>${escapeHtml(STATUS_VI[st] ?? st)}</b> · ${plan.ops.length} thao tác · tiền VND (1 đơn vị API = 1 ₫)</p>
<p class="muted">Plan <code>${escapeHtml(plan.plan_id)}</code> · tạo ${escapeHtml(formatTimeVN(plan.created_at))} bởi ${escapeHtml(plan.requested_by ?? '?')} · hết hạn ${escapeHtml(formatTimeVN(plan.expires_at))} · bộ rule ${escapeHtml(plan.policy_version)}</p>
${planHtmlTable(plan)}
${warnings.map((w) => `<div class="warn">⚠️ ${escapeHtml(w)}</div>`).join('')}
${plan.approval ? `<div class="ok">Đã duyệt bởi ${escapeHtml(plan.approval.by)} lúc ${escapeHtml(formatTimeVN(plan.approval.at))}</div>` : ''}
${plan.result ? `<div class="${st === STATUS.DONE ? 'ok' : 'bad'}">Kết quả: <code>${escapeHtml(JSON.stringify(plan.result))}</code></div>` : ''}
${actions}
<p class="muted">SHA-256: <code>${escapeHtml(plan.sha256)}</code> · đăng nhập: ${escapeHtml(req.userEmail)}</p>`
    );
  });

  r.post('/approve/:id', requireUser, async (req, res) => {
    const id = req.params.id;
    if (!checkCsrf(cfg, req.userEmail, `approve:${id}`, req.body.csrf)) return send(res, 403, 'Từ chối', '<h1>Phiên duyệt không hợp lệ</h1><p>Tải lại trang và thử lại.</p>');
    try {
      if (req.body.decision === 'approve') await approvePlan(store, id, { by: req.userEmail, sha256: req.body.sha256 });
      else if (req.body.decision === 'reject') await rejectPlan(store, id, { by: req.userEmail });
      else throw new Error('Thiếu quyết định.');
    } catch (e) {
      return send(res, 409, 'Không thực hiện được', `<h1>Không thực hiện được</h1><div class="bad">${escapeHtml(redact(e.message))}</div><p><a href="/approve/${encodeURIComponent(id)}">Quay lại plan</a></p>`);
    }
    res.redirect(303, `/approve/${encodeURIComponent(id)}`);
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
      `<h1>Dừng khẩn cấp</h1>${msg}
${h.on ? `<div class="bad">ĐANG DỪNG từ ${escapeHtml(formatTimeVN(h.at))}, bởi ${escapeHtml(h.by ?? '?')}${h.reason ? `. Lý do: ${escapeHtml(h.reason)}` : ''}. Không plan nào được lập hay apply.</div>` : '<div class="ok">Đang hoạt động bình thường.</div>'}
<form method="post" action="/halt"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}">
${h.on
  ? `<p><label><input type="checkbox" name="confirm" value="yes" required> Tôi đã kiểm tra xong, cho agent hoạt động lại</label></p><button name="action" value="off">Tắt dừng khẩn cấp</button>`
  : `<p><input type="text" name="reason" placeholder="Lý do (không bắt buộc)" maxlength="200"></p>
<button class="danger" name="action" value="on">Bật dừng khẩn cấp</button>
<button class="danger" name="action" value="on_and_pause">Bật dừng + tắt mọi ad ${escapeHtml(cfg.namePrefix)} đang chạy</button>`}
</form>
<p class="muted">Dừng mạnh hơn: tắt service Cloud Run, hoặc disable version của secret meta-access-token trên Console. Đăng nhập: ${escapeHtml(req.userEmail)}</p>`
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
