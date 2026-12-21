// `panic`: CHỈ dành cho con người. Tạm dừng mọi campaign ACTIVE có tên bắt đầu bằng META_NAME_PREFIX.
// Chạy được cả khi có .halt. Không dừng ở lỗi đầu tiên — cố dừng càng nhiều càng tốt.
import { PATHS } from './config.js';
import { logAction } from './log.js';
import { red, green, bold } from './format.js';

export async function panic(client, cfg) {
  const campaigns = await client.getAll(`/${cfg.actId}/campaigns`, {
    fields: 'id,name,status,effective_status,account_id',
  }); // không lọc effective_status phía API: lấy hết rồi lọc status=ACTIVE để không bỏ sót
  const targets = campaigns.filter((c) => c.status === 'ACTIVE' && typeof c.name === 'string' && c.name.startsWith(cfg.namePrefix));
  console.log(bold(`PANIC: ${targets.length} campaign ACTIVE có tiền tố "${cfg.namePrefix}" sẽ bị PAUSE.`));
  logAction(PATHS.actionsLog, { event: 'panic_start', count: targets.length });
  let failed = 0;
  for (const c of targets) {
    const target = { id: String(c.id), type: 'campaign', name: c.name, account_id: c.account_id || cfg.accountId };
    try {
      const res = await client.postGuarded(`/${c.id}`, { status: 'PAUSED' }, { target, emergency: true }); // panic tắt được cả camp ngoài phạm vi agent
      logAction(PATHS.actionsLog, { event: 'op', source: 'panic', method: 'POST', endpoint: `/${c.id}`, payload: { status: 'PAUSED' }, result: { ok: true, response: res } });
      console.log(green(`✓ PAUSED ${c.name} (${c.id})`));
    } catch (e) {
      failed++;
      logAction(PATHS.actionsLog, { event: 'op', source: 'panic', method: 'POST', endpoint: `/${c.id}`, payload: { status: 'PAUSED' }, result: { ok: false, error: e.message } });
      console.error(red(`✗ ${c.name} (${c.id}): ${e.message}`));
    }
  }
  logAction(PATHS.actionsLog, { event: 'panic_end', failed });
  if (failed) console.error(red(`${failed} campaign chưa dừng được — tắt tay trên Ads Manager NGAY, rồi Revoke token.`));
  else console.log(green('Xong. Bước tiếp theo: Revoke token trong Business Settings.'));
  return failed ? 1 : 0;
}
