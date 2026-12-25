// Kho lưu trong bộ nhớ: dùng cho test và chạy thử. Cùng giao diện với store/firestore.js.
//
// Giao diện kho (mọi hàm đều async):
//   createPlan(record)              ghi plan mới; trùng plan_id => lỗi
//   getPlan(id)                     => record | null
//   updatePlan(id, fn)              đọc → fn(record) trả record mới (hoặc ném lỗi) → ghi, NGUYÊN TỬ
//   listPlans(status, limit)        plan theo trạng thái (lưu trong kho), mới nhất trước, tối đa limit
//   countApplyStartsSince(iso)      số plan đã bắt đầu apply từ thời điểm iso
//   appendAction(entry)             ghi audit log, chỉ thêm
//   listActions(planId)             đọc audit log của một plan
//   getHalt() / setHalt(state)      kill switch: { on, by, at, reason }
//   putKv(kind, id, value, ttlSec)  dữ liệu OAuth (client, code, refresh token, phiên đăng nhập đang chờ)
//   getKv(kind, id) / takeKv(kind, id) (đọc rồi xoá, nguyên tử) / deleteKv(kind, id)

/** Lần đổi ngân sách ngày thành công gần nhất của agent trên một đối tượng (theo nhật ký thao tác), ISO hoặc null. */
const lastBudgetTime = (rows) => rows.filter((a) => a.event === 'op' && a.result?.ok === true && a.payload && 'daily_budget' in a.payload).map((a) => String(a.time)).sort().pop() ?? null;

export function createMemoryStore({ now = () => Date.now() } = {}) {
  const plans = new Map();
  const actions = [];
  const kv = new Map();
  const locks = new Map();
  let halt = { on: false };
  const clone = (v) => (v === undefined || v === null ? v : structuredClone(v));
  const kvKey = (kind, id) => `${kind}/${id}`;

  return {
    kind: 'memory',
    async createPlan(record) {
      if (plans.has(record.plan_id)) throw new Error(`Plan ${record.plan_id} đã tồn tại.`);
      plans.set(record.plan_id, clone(record));
    },
    async getPlan(id) {
      return clone(plans.get(id) ?? null);
    },
    async updatePlan(id, fn) {
      // Khoá theo plan: các lần cập nhật cùng plan chạy lần lượt, giống transaction của Firestore.
      const prev = locks.get(id) ?? Promise.resolve();
      let release;
      const mine = new Promise((r) => (release = r));
      locks.set(id, prev.then(() => mine));
      await prev;
      try {
        const cur = plans.get(id);
        if (!cur) throw new Error(`Không có plan ${id}.`);
        const next = await fn(clone(cur));
        plans.set(id, clone(next));
        return clone(next);
      } finally {
        release();
      }
    },
    async listPlans(status, limit = 50) {
      return [...plans.values()]
        .filter((p) => p.status === status)
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, limit)
        .map(clone);
    },
    async countApplyStartsSince(iso) {
      return [...plans.values()].filter((p) => p.apply_started_at && p.apply_started_at >= iso).length;
    },
    async appendAction(entry) {
      actions.push(clone({ time: new Date(now()).toISOString(), ...entry }));
    },
    async listActions(planId) {
      return clone(actions.filter((a) => a.plan_id === planId));
    },
    async lastBudgetChange(objectId) {
      return lastBudgetTime(actions.filter((a) => a.endpoint === `/${objectId}`));
    },
    async getHalt() {
      return clone(halt);
    },
    async setHalt(state) {
      halt = clone({ ...state, at: new Date(now()).toISOString() });
    },
    async putKv(kind, id, value, ttlSec) {
      kv.set(kvKey(kind, id), { value: clone(value), exp: ttlSec ? now() + ttlSec * 1000 : null });
    },
    async getKv(kind, id) {
      const e = kv.get(kvKey(kind, id));
      if (!e || (e.exp && e.exp < now())) return null;
      return clone(e.value);
    },
    async takeKv(kind, id) {
      const v = await this.getKv(kind, id);
      kv.delete(kvKey(kind, id));
      return v;
    },
    async deleteKv(kind, id) {
      kv.delete(kvKey(kind, id));
    },
  };
}
