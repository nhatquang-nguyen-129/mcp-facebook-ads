// Điểm vào khi chạy trên Cloud Run: đọc bí mật từ Secret Manager → dựng kho Firestore → mở cổng.
import { installConsoleRedaction, redact } from './redact.js';
import { loadSecrets, buildConfig } from './config.js';
import { createClient } from './meta.js';
import { createGoogleLogin } from './auth/google.js';
import { createApp } from './app.js';

installConsoleRedaction();

async function main() {
  const secrets = await loadSecrets();
  const cfg = buildConfig(secrets);
  const { createFirestoreStore } = await import('./store/firestore.js');
  const store = await createFirestoreStore({ projectId: process.env.GCP_PROJECT || process.env.GOOGLE_CLOUD_PROJECT, databaseId: process.env.FIRESTORE_DATABASE });
  const app = createApp({ cfg, store, client: createClient(cfg), google: await createGoogleLogin(cfg) });
  const port = Number(process.env.PORT || 8080);
  app.listen(port, () => console.log(`mcp-facebook-ads ${cfg.policyVersion} đang chạy ở cổng ${port}, business ${cfg.business}`));
}

main().catch((e) => {
  console.error(`Không khởi động được: ${redact(e.message)}`);
  process.exit(1);
});
