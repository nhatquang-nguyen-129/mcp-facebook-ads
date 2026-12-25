// Dừng khẩn cấp. CHỈ gọi từ trang /halt sau khi người đăng nhập Google; không có MCP tool nào gọi được.
// 1. Bật kill switch: mọi apply đang chạy dừng ở thao tác kế tiếp, apply mới bị chặn.
// 2. (tuỳ chọn) Tắt mọi ad ACTIVE có tên bắt đầu bằng tiền tố AI, và campaign cũ có tiền tố. Không dừng ở lỗi đầu tiên.

export async function setHalt(store, { on, by, reason }) {
  await store.setHalt({ on: !!on, by, reason: reason || '' });
  await store.appendAction({ event: on ? 'halt_on' : 'halt_off', by, reason: reason || '' });
}

export async function pauseAiObjects(store, client, cfg, { by }) {
  const prefix = cfg.namePrefix;
  const [ads, campaigns] = await Promise.all([
    client.getAll(`/${cfg.actId}/ads`, { fields: 'id,name,status,account_id' }),
    client.getAll(`/${cfg.actId}/campaigns`, { fields: 'id,name,status,account_id' }),
  ]); // không lọc effective_status phía API: lấy hết rồi lọc status=ACTIVE để không bỏ sót
  const targets = [
    ...ads.map((a) => ({ ...a, type: 'ad' })),
    ...campaigns.map((c) => ({ ...c, type: 'campaign' })),
  ].filter((o) => o.status === 'ACTIVE' && typeof o.name === 'string' && o.name.startsWith(prefix));

  await store.appendAction({ event: 'emergency_pause_start', by, count: targets.length });
  const paused = [];
  const failed = [];
  for (const o of targets) {
    const target = { id: String(o.id), type: o.type, name: o.name, account_id: o.account_id || cfg.accountId };
    try {
      await client.postGuarded(`/${o.id}`, { status: 'PAUSED' }, { target, emergency: true });
      paused.push(target);
      await store.appendAction({ event: 'op', source: 'emergency', by, endpoint: `/${o.id}`, payload: { status: 'PAUSED' }, result: { ok: true } });
    } catch (e) {
      failed.push({ ...target, error: e.message });
      await store.appendAction({ event: 'op', source: 'emergency', by, endpoint: `/${o.id}`, payload: { status: 'PAUSED' }, result: { ok: false, error: e.message } });
    }
  }
  await store.appendAction({ event: 'emergency_pause_end', by, paused: paused.length, failed: failed.length });
  return { paused, failed };
}
