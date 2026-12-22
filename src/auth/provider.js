// OAuth authorization server cho custom connector của Claude, ủy quyền đăng nhập cho Google.
// Luồng: Claude → /authorize (SDK kiểm client, redirect_uri, PKCE) → authorize() lưu phiên chờ, chuyển sang Google
//        → /oauth/google/callback (app.js) → completeAuthorization() cấp code → Claude → /token → access + refresh token.
// Client, code, refresh token, phiên chờ đều nằm trong kho (Firestore) để không mất khi Cloud Run khởi động lại.

import { randomUUID } from 'node:crypto';
import { InvalidGrantError, InvalidTokenError, InvalidClientMetadataError } from '@modelcontextprotocol/sdk/server/auth/errors.js';
import { signToken, verifyToken, randomToken, hashToken } from './tokens.js';

const ACCESS_TTL_SEC = 3600;
const REFRESH_TTL_SEC = 30 * 24 * 3600;
const CODE_TTL_SEC = 300;
const PENDING_TTL_SEC = 600;
export const SCOPE = 'ads';

export function createOAuthProvider({ store, cfg, google }) {
  const resource = new URL(`${cfg.publicUrl}/mcp`);

  function issueTokens(clientId, email, scopes) {
    const nowSec = Math.floor(Date.now() / 1000);
    const access = signToken({ typ: 'access', sub: email, cid: clientId, scp: scopes, aud: resource.href, exp: nowSec + ACCESS_TTL_SEC }, cfg.signingKey);
    const refresh = randomToken();
    return { access, refresh, expiresIn: ACCESS_TTL_SEC };
  }

  const clientsStore = {
    async getClient(clientId) {
      return (await store.getKv('client', clientId)) ?? undefined;
    },
    async registerClient(client) {
      // Chỉ chấp nhận redirect về HTTPS (hoặc localhost khi phát triển). Claude dùng https://claude.ai/api/mcp/auth_callback.
      for (const u of client.redirect_uris || []) {
        const url = new URL(u);
        if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) throw new InvalidClientMetadataError('redirect_uri phải là https.');
      }
      await store.putKv('client', client.client_id, client);
      return client;
    },
  };

  return {
    clientsStore,

    async authorize(client, params, res) {
      const pendingId = randomUUID();
      const nonce = randomToken(16);
      await store.putKv(
        'pending',
        pendingId,
        {
          kind: 'connector',
          clientId: client.client_id,
          redirectUri: params.redirectUri,
          codeChallenge: params.codeChallenge,
          state: params.state ?? null,
          scopes: params.scopes?.length ? params.scopes : [SCOPE],
          resource: params.resource?.href ?? null,
          nonce,
        },
        PENDING_TTL_SEC
      );
      res.redirect(302, google.authUrl(pendingId, nonce));
    },

    /** Gọi từ callback Google khi phiên chờ là của connector. Trả URL chuyển về Claude. */
    async completeAuthorization(pending, email) {
      const code = randomToken();
      await store.putKv(
        'code',
        hashToken(code),
        { clientId: pending.clientId, redirectUri: pending.redirectUri, codeChallenge: pending.codeChallenge, scopes: pending.scopes, email, resource: pending.resource },
        CODE_TTL_SEC
      );
      const url = new URL(pending.redirectUri);
      url.searchParams.set('code', code);
      if (pending.state) url.searchParams.set('state', pending.state);
      return url.href;
    },

    async challengeForAuthorizationCode(client, code) {
      const c = await store.getKv('code', hashToken(code));
      if (!c || c.clientId !== client.client_id) throw new InvalidGrantError('Mã không hợp lệ hoặc đã hết hạn.');
      return c.codeChallenge;
    },

    async exchangeAuthorizationCode(client, code, _verifier, redirectUri) {
      const c = await store.takeKv('code', hashToken(code)); // dùng một lần
      if (!c || c.clientId !== client.client_id) throw new InvalidGrantError('Mã không hợp lệ hoặc đã hết hạn.');
      if (redirectUri && redirectUri !== c.redirectUri) throw new InvalidGrantError('redirect_uri không khớp.');
      if (!cfg.allowedEmails.includes(c.email)) throw new InvalidGrantError('Email không còn được phép.');
      const t = issueTokens(client.client_id, c.email, c.scopes);
      await store.putKv('refresh', hashToken(t.refresh), { clientId: client.client_id, email: c.email, scopes: c.scopes }, REFRESH_TTL_SEC);
      return { access_token: t.access, token_type: 'bearer', expires_in: t.expiresIn, refresh_token: t.refresh, scope: c.scopes.join(' ') };
    },

    async exchangeRefreshToken(client, refreshToken) {
      const r = await store.takeKv('refresh', hashToken(refreshToken)); // xoay vòng: refresh token cũ hết hiệu lực
      if (!r || r.clientId !== client.client_id) throw new InvalidGrantError('Refresh token không hợp lệ.');
      if (!cfg.allowedEmails.includes(r.email)) throw new InvalidGrantError('Email không còn được phép.');
      const t = issueTokens(client.client_id, r.email, r.scopes);
      await store.putKv('refresh', hashToken(t.refresh), r, REFRESH_TTL_SEC);
      return { access_token: t.access, token_type: 'bearer', expires_in: t.expiresIn, refresh_token: t.refresh, scope: r.scopes.join(' ') };
    },

    async verifyAccessToken(token) {
      const p = verifyToken(token, cfg.signingKey, { typ: 'access' });
      if (!p || p.aud !== resource.href || !cfg.allowedEmails.includes(p.sub)) {
        throw new InvalidTokenError('Invalid or expired token'); // ASCII: thông báo này đi vào header WWW-Authenticate
      }
      return { token, clientId: p.cid, scopes: p.scp, expiresAt: p.exp, resource, extra: { email: p.sub } };
    },

    async revokeToken(_client, request) {
      await store.deleteKv('refresh', hashToken(request.token));
    },
  };
}
