// Kho lưu trên Firestore (Native mode). Cùng giao diện với store/memory.js.
// Collection: plans, actions (chỉ thêm), control/halt, kv_<kind> (dữ liệu OAuth, có hạn).
// Security rules của Firestore phải chặn mọi truy cập từ client; chỉ service account của Cloud Run đọc ghi.

/** Lần đổi ngân sách ngày thành công gần nhất của agent trên một đối tượng (theo nhật ký thao tác), ISO hoặc null. */
const lastBudgetTime = (rows) => rows.filter((a) => a.event === 'op' && a.result?.ok === true && a.payload && 'daily_budget' in a.payload).map((a) => String(a.time)).sort().pop() ?? null;

export async function createFirestoreStore({ projectId, databaseId } = {}) {
  const { Firestore, FieldValue } = await import('@google-cloud/firestore');
  const db = new Firestore({ projectId, ...(databaseId ? { databaseId } : {}), ignoreUndefinedProperties: true });
  const plans = db.collection('plans');
  const actions = db.collection('actions');
  const haltDoc = db.collection('control').doc('halt');
  const kvDoc = (kind, id) => db.collection(`kv_${kind}`).doc(encodeURIComponent(id));
  const nowIso = () => new Date().toISOString();

  return {
    kind: 'firestore',
    async createPlan(record) {
      await plans.doc(record.plan_id).create(record); // create() lỗi nếu đã tồn tại
    },
    async getPlan(id) {
      const s = await plans.doc(id).get();
      return s.exists ? s.data() : null;
    },
    async updatePlan(id, fn) {
      return db.runTransaction(async (tx) => {
        const ref = plans.doc(id);
        const s = await tx.get(ref);
        if (!s.exists) throw new Error(`Không có plan ${id}.`);
        const next = await fn(s.data());
        tx.set(ref, next);
        return next;
      });
    },
    async listPlans(status, limit = 50) {
      // Chỉ lọc một trường (không cần composite index); sắp xếp trong bộ nhớ.
      const s = await plans.where('status', '==', status).limit(200).get();
      return s.docs
        .map((d) => d.data())
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, limit);
    },
    async countApplyStartsSince(iso) {
      const s = await plans.where('apply_started_at', '>=', iso).count().get();
      return s.data().count;
    },
    async appendAction(entry) {
      await actions.add({ time: nowIso(), ...entry, _server_time: FieldValue.serverTimestamp() });
    },
    async listActions(planId) {
      const s = await actions.where('plan_id', '==', planId).get();
      return s.docs.map((d) => {
        const { _server_time, ...rest } = d.data();
        return rest;
      }).sort((a, b) => String(a.time).localeCompare(String(b.time)));
    },
    async lastBudgetChange(objectId) {
      // Lọc một trường bằng nhau: không cần index ghép.
      const s = await actions.where('endpoint', '==', `/${objectId}`).get();
      return lastBudgetTime(s.docs.map((d) => d.data()));
    },
    async getHalt() {
      const s = await haltDoc.get();
      return s.exists ? s.data() : { on: false };
    },
    async setHalt(state) {
      await haltDoc.set({ ...state, at: nowIso() });
    },
    async putKv(kind, id, value, ttlSec) {
      // expires_at dùng được cho TTL policy của Firestore để tự dọn.
      await kvDoc(kind, id).set({ value, expires_at: ttlSec ? new Date(Date.now() + ttlSec * 1000) : null });
    },
    async getKv(kind, id) {
      const s = await kvDoc(kind, id).get();
      if (!s.exists) return null;
      const { value, expires_at } = s.data();
      if (expires_at && expires_at.toMillis() < Date.now()) return null;
      return value;
    },
    async takeKv(kind, id) {
      return db.runTransaction(async (tx) => {
        const ref = kvDoc(kind, id);
        const s = await tx.get(ref);
        if (!s.exists) return null;
        tx.delete(ref);
        const { value, expires_at } = s.data();
        if (expires_at && expires_at.toMillis() < Date.now()) return null;
        return value;
      });
    },
    async deleteKv(kind, id) {
      await kvDoc(kind, id).delete();
    },
  };
}
