// Ghép ứng dụng Express: OAuth cho connector, endpoint MCP, đăng nhập Google, trang duyệt và dừng khẩn cấp.
// Không đọc cấu hình hay bí mật ở đây: mọi phụ thuộc được truyền vào (test dùng kho bộ nhớ, client và Google giả).

import { randomUUID } from 'node:crypto';
import express from 'express';
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createOAuthProvider, SCOPE } from './auth/provider.js';
import { isAllowedEmail } from './auth/google.js';
import { randomToken } from './auth/tokens.js';
import { createMcpServer } from './mcp/server.js';
import { createWebRouter, setSessionCookie } from './web/pages.js';
import { redact } from './redact.js';

const PENDING_TTL_SEC = 600;

export function createApp({ cfg, store, client, google, budget = null, sheets = null }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Cloud Run đứng sau proxy của Google

  const provider = createOAuthProvider({ store, cfg, google });
  const mcpUrl = new URL(`${cfg.publicUrl}/mcp`);

  // Cloud Run giữ riêng các đường dẫn kết thúc bằng z (/healthz trả 404 của Google, không tới app)
  app.get('/health', (_req, res) => res.type('text').send('ok'));

  // ---- OAuth authorization server (metadata, /authorize, /token, /register, /revoke) ----
  app.use(
    mcpAuthRouter({
      provider,
      issuerUrl: new URL(cfg.publicUrl),
      resourceServerUrl: mcpUrl,
      scopesSupported: [SCOPE],
      resourceName: 'mcp-facebook-ads',
    })
  );

  // ---- Đăng nhập Google cho trang web ----
  app.get('/login', async (req, res) => {
    const ret = String(req.query.return || '/halt');
    const returnTo = ret.startsWith('/') && !ret.startsWith('//') ? ret : '/halt';
    const pendingId = randomUUID();
    const nonce = randomToken(16);
    await store.putKv('pending', pendingId, { kind: 'web', returnTo, nonce }, PENDING_TTL_SEC);
    res.redirect(302, google.authUrl(pendingId, nonce));
  });

  // ---- Callback Google: dùng chung cho connector và trang web ----
  app.get('/oauth/google/callback', async (req, res) => {
    const pending = req.query.state ? await store.takeKv('pending', String(req.query.state)) : null;
    if (!pending || !req.query.code) return res.status(400).type('text').send('Sign-in session is invalid or expired. Please start again.');
    let identity;
    try {
      identity = await google.exchange(String(req.query.code));
    } catch (e) {
      return res.status(400).type('text').send(redact(`Google sign-in failed: ${e.message}`));
    }
    if (identity.nonce !== pending.nonce) return res.status(400).type('text').send('Sign-in session does not match. Please start again.');
    if (!isAllowedEmail(cfg, identity)) {
      await store.appendAction({ event: 'login_denied', email: identity.email || '?', kind: pending.kind });
      if (pending.kind === 'connector') {
        const url = new URL(pending.redirectUri);
        url.searchParams.set('error', 'access_denied');
        if (pending.state) url.searchParams.set('state', pending.state);
        return res.redirect(302, url.href);
      }
      return res.status(403).type('text').send('This email is not allowed to use this tool.');
    }
    await store.appendAction({ event: 'login', email: identity.email, kind: pending.kind });
    if (pending.kind === 'connector') return res.redirect(302, await provider.completeAuthorization(pending, identity.email));
    setSessionCookie(res, cfg, identity.email);
    return res.redirect(302, pending.returnTo);
  });

  // ---- MCP (Streamable HTTP, không giữ phiên: mỗi request một server) ----
  const bearer = requireBearerAuth({ verifier: provider, requiredScopes: [SCOPE], resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl) });
  app.post('/mcp', bearer, express.json({ limit: '1mb' }), async (req, res) => {
    const server = createMcpServer({ store, client, cfg, budget, sheets });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      transport.close();
      server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: redact(e.message) }, id: null });
    }
  });
  const notAllowed = (_req, res) => res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
  app.get('/mcp', bearer, notAllowed);
  app.delete('/mcp', bearer, notAllowed);

  // ---- Trang cho người ----
  app.use(createWebRouter({ cfg, store, client, sheets }));

  return app;
}
