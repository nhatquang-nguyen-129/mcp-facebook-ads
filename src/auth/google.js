// Đăng nhập bằng Google (OpenID Connect). Chỉ email đã xác minh và nằm trong ALLOWED_EMAILS mới được chấp nhận.

export function googleRedirectUri(cfg) {
  return `${cfg.publicUrl}/oauth/google/callback`;
}

/** Trả { authUrl(state, nonce), exchange(code) => { email, emailVerified, nonce } }. */
export async function createGoogleLogin(cfg) {
  if (!cfg.googleClientId || !cfg.googleClientSecret) {
    throw new Error('Thiếu GOOGLE_OAUTH_CLIENT_ID (biến môi trường) hoặc secret google-oauth-client-secret.');
  }
  const { OAuth2Client } = await import('google-auth-library');
  const client = new OAuth2Client({ clientId: cfg.googleClientId, clientSecret: cfg.googleClientSecret, redirectUri: googleRedirectUri(cfg) });
  return {
    authUrl(state, nonce) {
      return client.generateAuthUrl({ scope: ['openid', 'email'], state, nonce, prompt: 'select_account', access_type: 'online' });
    },
    async exchange(code) {
      const { tokens } = await client.getToken(code);
      const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: cfg.googleClientId });
      const p = ticket.getPayload() || {};
      return { email: String(p.email || '').toLowerCase(), emailVerified: p.email_verified === true, nonce: p.nonce };
    },
  };
}

export function isAllowedEmail(cfg, identity) {
  return !!identity && identity.emailVerified === true && cfg.allowedEmails.includes(identity.email);
}
