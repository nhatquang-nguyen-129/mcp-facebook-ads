// Điểm vào của Cloud Run Job tối ưu chi tiêu tự động (Cloud Scheduler gọi mỗi ngày). Cùng image với service, chỉ khác lệnh chạy:
//   node src/jobs/optimize-spend.js
// Tên job: jobName(dep, 'optimize'), ví dụ kids-job-mkt-facebook-main-optimize-spend-daily-sched (DEPARTMENT_CODE=mkt). Chỉ đọc các secret của job (JOBS.optimize.secrets). Tự áp dụng đổi ngân sách ngày theo barem (không link duyệt, người dùng chốt 2026-12-29),
// in từng bước ra stdout để xem ở Logs của Cloud Run Job. Ngắt: Pause trigger trên Cloud Scheduler, hoặc bật /halt.
import { installConsoleRedaction, redact } from '../redact.js';
import { loadSecrets, buildConfig, checkEnvironment } from '../config.js';
import { firestoreDatabase } from '../deployment.js';
import { createClient } from '../meta.js';
import { createBudgetLookup, createSheetsFetcher, createSheetsIO } from '../budget.js';
import { runAutoOptimize, TASK } from '../core/autooptimize.js';

installConsoleRedaction();

async function main() {
  checkEnvironment(process.env, { task: TASK });
  const secrets = await loadSecrets({ role: 'job', task: TASK });
  const cfg = buildConfig(secrets, process.env, { role: 'job' });
  const { createFirestoreStore } = await import('../store/firestore.js');
  const store = await createFirestoreStore({ projectId: cfg.deployment.project, databaseId: firestoreDatabase(cfg.deployment) });
  const client = createClient(cfg);
  const budget = cfg.budgetSheetId && cfg.budgetSheet ? createBudgetLookup({ config: cfg.budgetSheet, fetchTab: createSheetsFetcher(cfg.budgetSheetId), client, actId: cfg.actId }) : null;
  const sheets = cfg.budgetSheetId && cfg.budgetSheet?.manage ? createSheetsIO(cfg.budgetSheetId) : null; // job chỉ đọc sheet
  const r = await runAutoOptimize({ cfg, client, store, sheets, budget });
  if (r.status === 'stopped') process.exitCode = 1; // Cloud Run đánh dấu lần chạy lỗi để dễ thấy
}

main().catch((e) => {
  console.error(`❌ [OPTIMIZE] Failed with error: ${redact(e.message)}`);
  process.exit(1);
});
