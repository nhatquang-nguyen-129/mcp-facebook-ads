// Điểm vào khi chạy trên Cloud Run: đọc bí mật từ Secret Manager → dựng kho Firestore → mở cổng.
import { installConsoleRedaction, redact } from './redact.js';
import { loadSecrets, buildConfig, checkEnvironment } from './config.js';
import { firestoreDatabase } from './deployment.js';
import { createClient } from './meta.js';
import { createGoogleLogin } from './auth/google.js';
import { createApp } from './app.js';
import { createBudgetLookup, createSheetsFetcher, createSheetsIO } from './budget.js';

installConsoleRedaction();

async function main() {
  checkEnvironment(); // trước khi đọc secret: thiếu biến hoặc tên service không khớp bộ biến thì dừng ngay
  const secrets = await loadSecrets();
  const cfg = buildConfig(secrets);
  const { createFirestoreStore } = await import('./store/firestore.js');
  const store = await createFirestoreStore({ projectId: cfg.deployment.project, databaseId: firestoreDatabase(cfg.deployment) });
  const client = createClient(cfg);
  // File ngân sách: cần cả ID sheet (Secret Manager) và budget-sheet.json; thiếu một trong hai thì plan ghi "không tìm thấy ngân sách".
  const budget = cfg.budgetSheetId && cfg.budgetSheet ? createBudgetLookup({ config: cfg.budgetSheet, fetchTab: createSheetsFetcher(cfg.budgetSheetId), client, actId: cfg.actId }) : null;
  // Quản lý ngân sách trong sheet (mục manage): đọc / ghi bằng service account, chỉ ghi khi plan ngân sách đã được người duyệt.
  const sheets = cfg.budgetSheetId && cfg.budgetSheet?.manage ? createSheetsIO(cfg.budgetSheetId) : null;
  const app = createApp({ cfg, store, client, budget, sheets, google: await createGoogleLogin(cfg) });
  const port = Number(process.env.PORT || 8080);
  app.listen(port, () => console.log(`mcp-facebook-ads ${cfg.policyVersion} đang chạy ở cổng ${port}, ${cfg.label} (${cfg.environment})`));
}

main().catch((e) => {
  console.error(`Không khởi động được: ${redact(e.message)}`);
  process.exit(1);
});
