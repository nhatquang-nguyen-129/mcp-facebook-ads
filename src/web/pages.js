// Trang cho NGƯỜI: /approve (plan chờ duyệt), /approve/:id (duyệt và chạy plan), /halt (dừng khẩn cấp).
// Đăng nhập Google, chỉ email trong ALLOWED_EMAILS. Giao diện ưu tiên điện thoại; ghim được ra màn hình chính.
// Bảng trên trang duyệt dựng từ chính bản ghi trong kho: người duyệt đúng cái server sẽ chạy.
// Bấm "Duyệt và chạy" = người duyệt kích hoạt apply ngay trên server (cùng mọi kiểm tra của applyPlan).

import express from 'express';
import { randomBytes } from 'node:crypto';
import { signToken, verifyToken } from '../auth/tokens.js';
import { escapeHtml, formatTimeEN, startOfDayVN } from '../format.js';
import { planHeadline, planHtmlInfo, planHtmlSections, sheetPlanHtml, STATUS_EN } from '../core/render.js';
import { approvePlan, rejectPlan, effectiveStatus, STATUS } from '../core/plans.js';
import { applyPlan } from '../core/apply.js';
import { setHalt, pauseAiObjects } from '../core/emergency.js';
import { redact } from '../redact.js';

export const SESSION_COOKIE = 'mfa_session';
// Phiên dài để mở link duyệt trên điện thoại không phải đăng nhập lại. Mỗi lần duyệt vẫn cần CSRF + hash của plan.
// Số ngày theo SESSION_TTL_DAYS (mặc định 30). Kiểm tra theo lúc đăng nhập (iat), nên hạ số ngày là phiên cũ hết hạn theo ngay.
export const DEFAULT_SESSION_DAYS = 30;
const sessionTtlSec = (cfg) => (cfg.sessionTtlDays ?? DEFAULT_SESSION_DAYS) * 24 * 3600;
// Đủ dài để mở trang rồi bấm duyệt trong thời hạn của plan (mặc định 5 phút).
const CSRF_TTL_SEC = 6 * 3600;

export function sessionCookie(cfg, email) {
  const iat = Math.floor(Date.now() / 1000);
  return signToken({ typ: 'session', sub: email, iat, exp: iat + sessionTtlSec(cfg) }, cfg.signingKey);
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
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(sessionCookie(cfg, email))}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${sessionTtlSec(cfg)}${secure}`);
}

function currentUser(req, cfg) {
  const p = verifyToken(readCookie(req, SESSION_COOKIE), cfg.signingKey, { typ: 'session' });
  if (!p || !Number.isInteger(p.iat) || Math.floor(Date.now() / 1000) - p.iat > sessionTtlSec(cfg)) return null;
  return cfg.allowedEmails.includes(p.sub) ? p.sub : null;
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
const manifest = (hasLogo) => JSON.stringify({
  name: 'Ad Approvals',
  short_name: 'Approvals',
  start_url: '/approve',
  scope: '/',
  display: 'standalone',
  background_color: '#f0f2f5',
  theme_color: BLUE,
  icons: hasLogo ? [{ src: '/logo.png', sizes: '276x276', type: 'image/png', purpose: 'any' }] : [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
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

.op-name{font-weight:600;overflow-wrap:anywhere}.id{color:var(--muted);font-weight:400;font-size:12px}
.old{color:var(--muted);text-decoration:line-through}.arrow{color:var(--muted)}
.f{margin-top:12px}.fl{font-size:13px;font-weight:700;margin-bottom:4px}
.fv{background:var(--gray-bg);border:1px solid var(--line2);border-radius:6px;padding:8px 10px;font-size:15px;overflow-wrap:anywhere;color:#444950}
.fv.chg{background:#fff;border-color:var(--blue);display:flex;flex-wrap:wrap;gap:6px;align-items:baseline;color:var(--text)}
.fid{margin-top:8px;font-size:12px;color:var(--muted)}.op-note{margin-top:8px;font-size:13px;color:var(--muted)}
.stt{display:inline-flex;align-items:center;gap:5px;font-size:13px;font-weight:600;color:#444950}.stt i{width:8px;height:8px;border-radius:50%;background:#8a8d91}.stt-on i{background:var(--green)}
.force{font-size:12px;font-weight:700;color:var(--red);background:var(--red-bg);padding:2px 6px;border-radius:4px}
details.panel summary{cursor:pointer;font-weight:600;font-size:14px}details.panel ul{margin:10px 0 0;padding-left:18px}details.panel li{margin:4px 0;font-size:14px;color:#444950}
.row{display:block;color:inherit}.row:hover{text-decoration:none;border-color:#b0b3b8}
.row .op-name{margin:6px 0 4px}
.kv{display:grid;grid-template-columns:max-content 1fr;gap:4px 12px;font-size:12px;color:var(--muted)}.kv b{font-weight:600;color:#444950}
code{word-break:break-all;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
.bar{background:var(--card);border:1px solid var(--line);border-radius:8px;margin:12px 0 0;padding:12px 16px calc(12px + env(safe-area-inset-bottom))}
.bar-in{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.bar button{white-space:nowrap;flex:1 1 0;min-height:48px}
.top-r{margin-left:auto;display:flex;align-items:center;gap:6px}
.cd{font-weight:700;font-variant-numeric:tabular-nums;color:var(--blue);background:var(--blue-bg);padding:6px 10px;border-radius:6px}.cd-low{color:var(--red);background:var(--red-bg)}.cd-end{color:var(--muted);background:var(--gray-bg)}
.chip.env{background:var(--amber-bg);color:var(--amber);font-weight:700}
button:disabled{opacity:.45;cursor:not-allowed}
button,.btn{font:inherit;font-size:15px;font-weight:600;padding:0 16px;min-height:40px;border-radius:6px;border:0;cursor:pointer;background:var(--line2);color:var(--text)}
button:hover{filter:brightness(.96)}
.primary{background:var(--blue);color:#fff}.primary:hover{background:var(--blue-d);filter:none}
.danger{background:var(--red);color:#fff}

input[type=text]{font:inherit;font-size:15px;padding:10px 12px;width:100%;border:1px solid var(--line);border-radius:6px}
input[type=text]:focus{outline:2px solid var(--blue);border-color:transparent}
.stack{display:flex;flex-wrap:wrap;gap:8px}
.empty{text-align:center;padding:28px 16px;color:var(--muted)}
.lv-h{display:flex;align-items:center;gap:8px;cursor:pointer;list-style:none;min-height:32px;-webkit-user-select:none;user-select:none}.lv-h::-webkit-details-marker{display:none}
.lv-name{flex:1;min-width:0;font-size:13px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:none}details:not([open])>.lv-h .lv-name{display:block}
.chev{margin-left:auto;width:10px;height:10px;border-right:2px solid var(--muted);border-bottom:2px solid var(--muted);transform:rotate(45deg);transition:transform .15s;flex:none}details:not([open])>.lv-h .chev{transform:rotate(-45deg)}
details.tree:not([open]){padding-bottom:12px}.lv-h .lvl{font-size:14px;padding:3px 10px}.cnt{font-size:13px;font-weight:400;color:var(--muted)}
.lvb{margin-top:16px;padding-left:12px;border-left:2px solid var(--line2)}.lvb-adset{margin-left:4px}.lvb-ad{margin-left:4px}
.sl{font-size:13px;font-weight:700;color:var(--muted)}
.grp{font-size:13px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.03em;margin:14px 0 8px}.lv-h+.grp{margin-top:10px}
.none{color:var(--muted);font-size:14px;overflow-wrap:anywhere}
.soft{background:var(--amber-bg);color:var(--amber);border-radius:6px;padding:8px 10px;font-size:14px}
.tw{overflow-x:auto}.st{border-collapse:collapse;width:100%;font-size:13px}.st th,.st td{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left;white-space:nowrap}.st td.r,.st th:nth-child(n+4){text-align:right}.st td:nth-child(2){white-space:normal;min-width:160px}.st .chg{font-weight:700}
.op-budget .kv{font-size:14px}.bst{display:flex;align-items:center;gap:6px;margin-bottom:6px;font-size:13px;font-weight:600;color:#444950}.bst i{width:8px;height:8px;border-radius:50%;flex:none;background:#8a8d91}.bst-ok i{background:var(--green)}.bst-warn{color:#b26b00}.bst-warn i{background:#f0a400}.bst-bad{color:var(--red)}.bst-bad i{background:var(--red)}.grp-warn{color:#b26b00!important}.grp-bad{color:var(--red)!important}.info .kv{margin-top:0;font-size:14px}.bname{font-weight:600;font-size:13px;margin:10px 0 6px;overflow-wrap:anywhere}.bname:first-of-type{margin-top:0}.neg{color:var(--red)!important}
/* Bấm Publish: phủ mờ màn hình và quay vòng chờ đến khi server chạy xong plan */
.ov{position:fixed;inset:0;z-index:50;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(240,242,245,.6);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}.ov[hidden]{display:none}
.spin{width:44px;height:44px;border-radius:50%;border:4px solid var(--blue-bg);border-top-color:var(--blue);animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
.ov-t{font-weight:600;color:var(--text)}
.done{text-align:center;padding:40px 20px}.done-ic{width:64px;height:64px;margin:0 auto 14px;border-radius:50%;background:var(--green-bg);color:var(--green);display:flex;align-items:center;justify-content:center;font-size:34px;font-weight:700}
.done h1{margin:0 0 8px}.done p{margin:0 0 18px;color:#444950;overflow-wrap:anywhere}.done .btn{display:inline-flex;align-items:center}
/* Điện thoại: phần lớn thao tác duyệt diễn ra ở đây */
@media (max-width:600px){
body{font-size:16px}
.top-in{padding:8px 12px;gap:8px}
.brand span{display:none}.brand img{width:32px;height:32px}

main{padding:8px 0 16px}
.envbar,.ctx,.alert,main>.muted{margin-left:12px;margin-right:12px}
.panel{border-radius:0;border-left:0;border-right:0;padding:14px 12px;margin-bottom:8px}
h1{font-size:18px}
.op{padding:12px 10px}
.fv{font-size:16px}
.chip{font-size:13px;padding:4px 10px}
.kv{grid-template-columns:1fr;gap:2px}.kv span{margin-top:6px}
.row{min-height:64px}
.bar{border-radius:0;border-left:0;border-right:0;padding:12px 12px calc(12px + env(safe-area-inset-bottom))}
.bar button{min-height:52px;font-size:16px;border-radius:8px}
.stack{flex-direction:column}.stack button{width:100%;min-height:52px}
button,.btn{min-height:48px}
input[type=text]{font-size:16px;min-height:48px}
details.panel summary{min-height:32px;display:flex;align-items:center}
label{display:flex;gap:10px;align-items:flex-start;font-size:16px}
input[type=checkbox]{width:22px;height:22px;flex:none;margin-top:1px}
}
`;

function page(title, body, icon = '/icon.svg') {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="${BLUE}"><link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="${icon}"><link rel="apple-touch-icon" href="${icon}">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Approvals">
<title>${escapeHtml(title)}</title><style>${CSS}</style></head><body>${body}</body></html>`;
}

function sendPage(res, status, title, body, { nonce, icon } = {}) {
  const script = nonce ? ` script-src 'nonce-${nonce}';` : '';
  res
    .status(status)
    .set({
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': `default-src 'none';${script} style-src 'unsafe-inline'; img-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    })
    .send(page(title, body, icon));
}

/** Thanh trên cùng: logo bên trái, bên phải tuỳ trang (trang duyệt: đồng hồ đếm ngược hoặc trạng thái). Trang /halt vẫn mở được bằng link trực tiếp. */
function topBar(right = '', icon = '/icon.svg') {
  return `<header class="top"><div class="top-in"><a class="brand" href="/approve"><img src="${icon}" alt=""><span>Ad Approvals</span></a>
<div class="top-r">${right}</div></div></header>`;
}

/** "04:59" từ số mili giây còn lại. */
function mmss(ms) {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
}

// Đồng hồ đếm ngược: chỉ đổi chữ và khoá nút khi hết giờ. Server vẫn tự từ chối plan quá hạn, script chỉ để người duyệt thấy.
const COUNTDOWN_JS = `(function(){var e=document.getElementById('cd');if(!e)return;var x=Date.parse(e.getAttribute('data-exp'));
function f(n){return(n<10?'0':'')+n}
function t(){var s=Math.max(0,Math.floor((x-Date.now())/1000));
if(s<=0){e.textContent='Expired';e.className='cd cd-end';document.querySelectorAll('form.bar button').forEach(function(b){b.disabled=true});return}
e.textContent='Expires in '+f(Math.floor(s/60))+':'+f(s%60);if(s<=60)e.className='cd cd-low';setTimeout(t,1000)}t()})();`;

// Bấm Publish: hiện lớp phủ mờ + vòng quay, chặn bấm lần hai trong lúc server chạy plan. Reject / Cancel không phủ.
const PUBLISH_JS = `(function(){var f=document.querySelector('form.bar'),o=document.getElementById('ov');if(!f||!o)return;var busy=false;
f.addEventListener('submit',function(e){if(busy){e.preventDefault();return}var b=e.submitter;if(!b||(b.value!=='approve'&&b.value!=='apply'))return;busy=true;o.hidden=false})})();`;

/** Tên campaign mà plan tạo hoặc sửa, để màn hình thành công ghi "Your campaign … has been successfully published". */
export function planCampaignNames(plan) {
  const names = new Set();
  for (const op of plan.ops ?? []) {
    if (/\/campaigns$/.test(op.path ?? '') && op.params?.name) names.add(op.params.name);
    else if (op.target?.type === 'campaign' && op.target.name) names.add(op.target.name);
  }
  if (plan.parent_campaign?.name) names.add(plan.parent_campaign.name);
  return [...names];
}

function publishedText(plan) {
  const names = planCampaignNames(plan);
  if (names.length === 1) return `Your campaign <b>${escapeHtml(names[0])}</b> has been successfully published.`;
  if (names.length > 1) return `Your campaigns ${names.map((n) => `<b>${escapeHtml(n)}</b>`).join(', ')} have been successfully published.`;
  return 'Your changes have been successfully published.';
}

/** Chip trạng thái plan, màu theo trạng thái. */
function statusChip(st) {
  return `<span class="chip st-${escapeHtml(st)}"><i></i>${escapeHtml(STATUS_EN[st] ?? st)}</span>`;
}

function applyMessage(r) {
  if (r.ok) return { kind: 'ok', text: `Published ${r.done.length}/${r.total} changes to Meta.` };
  return { kind: 'bad', text: `STOPPED at change #${r.failedAt}/${r.total}: ${r.error}. ${r.done.length} changes were published; the remaining changes were NOT run.` };
}

export function createWebRouter({ cfg, store, client, sheets = null }) {
  const r = express.Router();
  // Môi trường thử: dải cảnh báo đầu mọi trang và tiền tố tiêu đề, để người duyệt không nhầm với tài khoản thật.
  const isTest = cfg.environment && cfg.environment !== 'prod';
  const envTag = isTest ? escapeHtml(cfg.environment.toUpperCase()) : '';
  const banner = isTest ? `<div class="envbar"><b>[${envTag}]</b> Test environment (${escapeHtml(cfg.accountLabel ?? cfg.label ?? '')}), not a live ad account.</div>` : '';
  // Mọi trang ghi ngữ cảnh của service (company · department · account): người duyệt biết plan chạy trên tài khoản nào.
  const ctxLine = cfg.label ? `<div class="ctx">Ad account: <b>${escapeHtml(cfg.label)}</b>${cfg.accountLabel ? ` · ${escapeHtml(cfg.accountLabel)}` : ''}</div>` : '';
  // on = mục đang mở trên thanh trên cùng; bar = thanh nút dính đáy màn hình (nằm ngoài <main>).
  // Logo của business (rules/{company}/{department}/brand/logo.png) nếu có; không thì biểu tượng mặc định.
  const icon = cfg.logo ? '/logo.png' : '/icon.svg';
  const send = (res, status, title, body, { bar = '', plain = false, right = '', nonce = null } = {}) =>
    sendPage(
      res,
      status,
      isTest ? `[${envTag}] ${title}` : title,
      `${topBar(right, icon)}<main>${plain ? '' : banner + ctxLine}${body}${bar}</main>${bar ? '<div id="ov" class="ov" hidden><div class="spin"></div><div class="ov-t">Publishing to Meta…</div></div>' : ''}${nonce ? `<script nonce="${nonce}">${COUNTDOWN_JS}${PUBLISH_JS}</script>` : ''}`,
      { nonce, icon }
    );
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
  const MANIFEST = manifest(Boolean(cfg.logo));
  if (cfg.logo) r.get('/logo.png', (_req, res) => res.type('image/png').set('Cache-Control', 'public, max-age=86400').send(cfg.logo));
  r.get('/manifest.webmanifest', (_req, res) => res.type('application/manifest+json').set('Cache-Control', 'public, max-age=86400').send(MANIFEST));
  r.get('/icon.svg', (_req, res) => res.type('image/svg+xml').set('Cache-Control', 'public, max-age=86400').send(ICON_SVG));
  r.get('/', (_req, res) => res.redirect(302, '/approve'));

  // ---------- không có trang danh sách: mỗi plan một link riêng, hết hạn sau cfg.planTtlMinutes phút ----------
  r.get('/approve', requireUser, (req, res) => {
    send(
      res,
      200,
      'Ad Approvals',
      `<section class="panel"><h1>Each plan has its own review link</h1>
<p>Claude sends the review link as soon as it creates a plan. Open that link to review and approve it. Links expire <b>${cfg.planTtlMinutes} minutes</b> after they are created; after that, ask Claude for a new plan.</p></section>
<p class="muted">Signed in as ${escapeHtml(req.userEmail)}</p>`,
      {}
    );
  });

  // ---------- xem và duyệt một plan ----------
  r.get('/approve/:id', requireUser, async (req, res) => {
    const plan = await store.getPlan(req.params.id);
    if (!plan) return send(res, 404, 'Plan not found', '<section class="panel"><h1>Plan not found</h1><p>Check the link Claude sent you.</p></section>');
    const st = effectiveStatus(plan);
    // Vừa bấm Publish và chạy xong: chỉ hiện thông báo thành công, chi tiết ở link bên dưới.
    if (req.query.published === '1' && st === STATUS.DONE) {
      return send(
        res,
        200,
        'Published',
        `<section class="panel done"><div class="done-ic">✓</div><h1>Published</h1><p>${publishedText(plan)}</p><a class="btn" href="/approve/${encodeURIComponent(plan.plan_id)}">View details</a></section>`,
        { plain: true, right: isTest ? `<span class="chip env">${envTag}</span>` : '' }
      );
    }
    // Cảnh báo về bảng ngân sách đã nằm ở phần Ngân sách nên không lặp lại ở đây.
    const warnings = [
      ...(plan.ops.some((o) => o.force) ? ['This plan includes a FORCE change (budget increase above the step limit).'] : []),
      ...(plan.warnings || []).filter((w) => !/dòng ngân sách|bảng ngân sách/.test(w)),
    ];
    const csrf = csrfToken(cfg, req.userEmail, `approve:${plan.plan_id}`);
    const hidden = `<input type="hidden" name="sha256" value="${escapeHtml(plan.sha256)}"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}">`;
    let bar = '';
    const blockers = [];
    const form = (buttons) =>
      `<form class="bar" method="post" action="/approve/${encodeURIComponent(plan.plan_id)}">${hidden}<div class="bar-in">${buttons}</div></form>`;
    if (st === STATUS.PENDING) {
      bar = form('<button name="decision" value="reject">Reject</button><button class="primary" name="decision" value="approve">Publish</button>');
    } else if (st === STATUS.APPROVED) {
      const h = await store.getHalt();
      if (h?.on) blockers.push('EMERGENCY STOP is on: turn it off on the Emergency stop page before publishing.');
      const applied = await store.countApplyStartsSince(startOfDayVN(Date.now()));
      if (applied >= cfg.maxAppliesPerDay) blockers.push(`${applied} plans already published today, the daily limit is ${cfg.maxAppliesPerDay}.`);
      bar = form('<button name="decision" value="reject">Cancel plan</button><button class="primary" name="decision" value="apply">Publish</button>');
    }
    const resultBox = plan.result
      ? st === STATUS.DONE
        ? `<div class="alert ok">✓ Published ${plan.result.done?.length ?? 0}/${plan.ops.length} changes to ${plan.kind === 'sheet' ? 'the budget sheet' : 'Meta'}.</div>`
        : `<div class="alert bad">Result: <code>${escapeHtml(redact(JSON.stringify(plan.result)))}</code></div>`
      : '';
    const nonce = st === STATUS.PENDING || st === STATUS.APPROVED ? randomBytes(12).toString('base64') : null;
    const right =
      (isTest ? `<span class="chip env">${envTag}</span>` : '') +
      (st === STATUS.PENDING
        ? `<span id="cd" class="cd" data-exp="${escapeHtml(plan.expires_at)}">Expires in ${mmss(Date.parse(plan.expires_at) - Date.now())}</span>`
        : statusChip(st));
    send(
      res,
      200,
      `Review plan ${plan.plan_id}`,
      // Summary đứng đầu. Mặc định theo rule (plan.notes) không hiện riêng: giá trị đã nằm ở từng trường của Campaign / Ad set / Ad.
      `<section class="panel info info-summary"><h2>Summary</h2><div class="kv">
<span>Description</span><b>${escapeHtml(planHeadline(plan))}</b>
<span>Request</span><code>${escapeHtml(plan.plan_id)}</code>
<span>Created</span><b>${escapeHtml(formatTimeEN(plan.created_at))} by ${escapeHtml(plan.requested_by ?? '?')}</b>
<span>Signed in as</span><b>${escapeHtml(req.userEmail)}</b></div></section>
${plan.kind === 'sheet' ? sheetPlanHtml(plan) : `${planHtmlInfo(plan, await accountInfo())}
${planHtmlSections(plan)}`}
${warnings.map((w) => `<div class="alert warn">⚠️ ${escapeHtml(w)}</div>`).join('')}
${blockers.map((b) => `<div class="alert bad">${escapeHtml(b)}</div>`).join('')}
${resultBox}
${plan.approval ? `<div class="alert ok">Approved by ${escapeHtml(plan.approval.by)} on ${escapeHtml(formatTimeEN(plan.approval.at))}</div>` : ''}`,
      { bar, plain: true, right, nonce }
    );
  });

  r.post('/approve/:id', requireUser, async (req, res) => {
    const id = req.params.id;
    const back = `/approve/${encodeURIComponent(id)}`;
    const fail = (status, title, msg) =>
      send(res, status, title, `<section class="panel"><h1>${escapeHtml(title)}</h1><div class="alert bad">${escapeHtml(redact(msg))}</div><a href="${back}">← Back to plan</a></section>`);
    if (!checkCsrf(cfg, req.userEmail, `approve:${id}`, req.body.csrf)) return fail(403, 'Invalid review session', 'Reload the page and try again.');
    const decision = req.body.decision;
    try {
      if (decision === 'reject') {
        await rejectPlan(store, id, { by: req.userEmail });
        return res.redirect(303, back);
      }
      if (decision !== 'approve' && decision !== 'apply') throw new Error('Missing decision.');
      const plan = await store.getPlan(id);
      if (!plan) return fail(404, 'Plan not found', 'This plan does not exist.');
      const st = effectiveStatus(plan);
      if (decision === 'approve') {
        // Bấm hai lần (mạng chậm trên điện thoại): plan đã qua bước duyệt thì chỉ hiện trạng thái hiện tại.
        if (st !== STATUS.PENDING) return res.redirect(303, back);
        await approvePlan(store, id, { by: req.userEmail, sha256: req.body.sha256 });
      } else if (st !== STATUS.APPROVED) {
        return res.redirect(303, back);
      }
    } catch (e) {
      return fail(409, 'Could not complete', e.message);
    }
    // Plan đã được người này duyệt: chạy ngay. applyPlan tự kiểm tra kill switch, giới hạn/ngày, hash, hạn, preflight.
    try {
      const result = await applyPlan(store, client, cfg, id, { by: req.userEmail, sheets });
      if (!result.ok) return fail(200, 'Terminated', applyMessage(result).text);
      return res.redirect(303, `${back}?published=1`);
    } catch (e) {
      return fail(409, 'Approved but not published', `${e.message}\nThe plan keeps its current status; reopen it to publish once the issue is resolved.`);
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
      'Emergency stop',
      `${msg}<section class="panel"><h1>Emergency stop</h1>
${h.on ? `<div class="alert bad">STOPPED since ${escapeHtml(formatTimeEN(h.at))} by ${escapeHtml(h.by ?? '?')}${h.reason ? `. Reason: ${escapeHtml(h.reason)}` : ''}. No plans can be created or published.</div>` : '<div class="alert ok">● Running normally.</div>'}
<form method="post" action="/halt"><input type="hidden" name="csrf" value="${escapeHtml(csrf)}">
${h.on
  ? `<p><label><input type="checkbox" name="confirm" value="yes" required> I have checked everything, let the agent run again</label></p><button class="primary" name="action" value="off">Turn off emergency stop</button>`
  : `<p><input type="text" name="reason" placeholder="Reason (optional)" maxlength="200"></p>
<div class="stack"><button class="danger" name="action" value="on">Turn on emergency stop</button>
<button class="danger" name="action" value="on_and_pause">Turn on and pause all active ${escapeHtml(cfg.namePrefix)} ads</button></div>`}
</form></section>
<p class="muted">Harder stop: shut down the Cloud Run service, or disable the Meta token secret version in the Console. Signed in as ${escapeHtml(req.userEmail)}</p>`,
      {}
    );
  });

  r.post('/halt', requireUser, async (req, res) => {
    if (!checkCsrf(cfg, req.userEmail, 'halt', req.body.csrf)) return send(res, 403, 'Rejected', '<section class="panel"><h1>Invalid session</h1><p>Reload the page and try again.</p></section>');
    const by = req.userEmail;
    const reason = String(req.body.reason || '').slice(0, 200);
    try {
      if (req.body.action === 'on') {
        await setHalt(store, { on: true, by, reason });
        return res.redirect(303, '/halt?msg=' + encodeURIComponent('Emergency stop turned on.'));
      }
      if (req.body.action === 'on_and_pause') {
        await setHalt(store, { on: true, by, reason });
        const r2 = await pauseAiObjects(store, client, cfg, { by });
        const m = `Emergency stop turned on. Paused ${r2.paused.length} objects${r2.failed.length ? `, ${r2.failed.length} could NOT be paused: pause them in Ads Manager now` : ''}.`;
        return res.redirect(303, '/halt?msg=' + encodeURIComponent(m));
      }
      if (req.body.action === 'off') {
        if (req.body.confirm !== 'yes') throw new Error('Tick the confirmation box first.');
        await setHalt(store, { on: false, by, reason: '' });
        return res.redirect(303, '/halt?msg=' + encodeURIComponent('Emergency stop turned off.'));
      }
      throw new Error('Invalid action.');
    } catch (e) {
      return send(res, 500, 'Error', `<section class="panel"><h1>Error</h1><div class="alert bad">${escapeHtml(redact(e.message))}</div><a href="/halt">← Back</a></section>`);
    }
  });

  return r;
}
