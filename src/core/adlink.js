// Nối lệnh tạo ad với campaign (qua ad set) và bài viết (qua creative) để guard đối chiếu Page với track (ad.md A8).
// Lệnh tạo ad chỉ chứa adset_id và creative_id; campaign và object_story_id nằm ở các lệnh khác trong plan
// hoặc ở đối tượng có sẵn trên Meta. Nối trên plan CHƯA thay $ref (lúc lập plan và preflight), rồi truyền kết quả cho guard.

const REF_RE = /^\$ref:([A-Za-z0-9_.-]+)$/;
const DIGITS_RE = /^\d+$/;

function edgeOf(op) {
  return String(op?.path ?? '').split('/').pop();
}

function refOf(v) {
  const m = typeof v === 'string' ? v.match(REF_RE) : null;
  return m ? m[1] : null;
}

/** ID đối tượng có sẵn (campaign hoặc ad set) cần đọc từ Meta để biết tên campaign của các lệnh tạo ad. */
export function adLinkIdsToRead(ops) {
  const byRef = new Map(ops.filter((o) => o.ref).map((o) => [o.ref, o]));
  const ids = new Set();
  for (const op of ops) {
    if (edgeOf(op) !== 'ads') continue;
    const as = op.params?.adset_id;
    const asRef = refOf(as);
    if (asRef) {
      const cid = byRef.get(asRef)?.params?.campaign_id;
      if (cid !== undefined && !refOf(cid) && DIGITS_RE.test(String(cid))) ids.add(String(cid));
    } else if (as !== undefined && DIGITS_RE.test(String(as))) {
      ids.add(String(as)); // ad set có sẵn: đọc tên campaign qua ad set
    }
  }
  return [...ids];
}

/** ID ad set có sẵn mà plan gắn ad vào (cần đếm số ad đang có). */
export function existingAdsetIdsOfAds(ops) {
  const ids = new Set();
  for (const op of ops) {
    const as = edgeOf(op) === 'ads' ? op.params?.adset_id : undefined;
    if (as !== undefined && !refOf(as) && DIGITS_RE.test(String(as))) ids.add(String(as));
  }
  return [...ids];
}

/**
 * Số ad đang có (chưa xoá) của từng ad set có sẵn, đọc MỚI từ Meta. Đọc lỗi thì để trống: buildAdLink báo thiếu và guard chặn.
 */
export async function readAdCounts(client, ids) {
  const counts = {};
  for (const id of ids) {
    try {
      counts[id] = (await client.getAll(`/${id}/ads`, { fields: 'id', limit: 25 }, 1)).length;
    } catch {
      // để trống
    }
  }
  return counts;
}

/**
 * Đọc tên campaign cho các ID ở adLinkIdsToRead. client.fetchTarget trả campaign (name) hoặc ad set (campaign_name).
 * Đọc lỗi thì bỏ qua: buildAdLink sẽ báo thiếu thông tin và guard chặn.
 */
export async function readCampaignNames(client, ids) {
  const names = {};
  for (const id of ids) {
    try {
      const t = await client.fetchTarget(id, { expect: 'campaign' });
      if (t.type === 'campaign') names[id] = t.name;
      else if (t.type === 'adset' && t.campaign_name) names[id] = t.campaign_name;
    } catch {
      // để trống: guard chặn với lý do chưa đọc được campaign
    }
  }
  return names;
}

/**
 * Thông tin nối của lệnh tạo ad thứ i: { campaignName, objectStoryId } hoặc { problem }.
 * names: { [id campaign hoặc ad set có sẵn]: tên campaign }.
 */
export function buildAdLink(ops, i, names = {}, adCounts = {}) {
  const op = ops[i];
  const byRef = new Map(ops.filter((o) => o.ref).map((o) => [o.ref, o]));

  const crRef = refOf(op.params?.creative?.creative_id);
  if (!crRef) return { problem: 'ad phải dùng creative tạo trong cùng plan từ bài viết, không dùng creative có sẵn.' };
  const crOp = byRef.get(crRef);
  if (!crOp || edgeOf(crOp) !== 'adcreatives') return { problem: `creative $ref:${crRef} không phải lệnh tạo creative trong plan.` };
  const objectStoryId = crOp.params?.object_story_id;

  const as = op.params?.adset_id;
  const asRef = refOf(as);
  let campaignName;
  if (asRef) {
    const asOp = byRef.get(asRef);
    if (!asOp || edgeOf(asOp) !== 'adsets') return { problem: `adset $ref:${asRef} không phải lệnh tạo ad set trong plan.` };
    const cid = asOp.params?.campaign_id;
    const cRef = refOf(cid);
    if (cRef) {
      const cOp = byRef.get(cRef);
      if (!cOp || edgeOf(cOp) !== 'campaigns') return { problem: `campaign $ref:${cRef} không phải lệnh tạo campaign trong plan.` };
      campaignName = cOp.params?.name;
    } else if (cid !== undefined && DIGITS_RE.test(String(cid))) {
      campaignName = names[String(cid)];
      if (campaignName === undefined) return { problem: `chưa đọc được tên campaign ${cid}.` };
    } else {
      return { problem: 'ad set của ad không có campaign_id hợp lệ.' };
    }
  } else if (as !== undefined && DIGITS_RE.test(String(as))) {
    // Ad set có sẵn (ví dụ plan trước dừng sau khi tạo ad set): chỉ được gắn khi ad set CHƯA có ad nào, mỗi ad set đúng 1 ad.
    const n = adCounts[String(as)];
    if (n === undefined) return { problem: `chưa đọc được số ad của ad set có sẵn ${as}.` };
    if (n > 0) return { problem: `ad set ${as} đã có ${n} ad: mỗi ad set đúng 1 ad, chỉ gắn vào ad set chưa có ad.` };
    campaignName = names[String(as)];
    if (campaignName === undefined) return { problem: `chưa đọc được campaign của ad set ${as}.` };
  } else {
    return { problem: 'ad không có adset_id hợp lệ.' };
  }
  return { campaignName, objectStoryId };
}

/**
 * Cấu trúc 1-N-N: mỗi ad set tạo trong plan có đúng 1 ad. Trả danh sách lỗi (rỗng = đạt).
 * Xét trên plan chưa thay $ref; ad set có sẵn tối đa 1 ad trong plan, còn số ad đang có trên Meta do buildAdLink kiểm tra.
 */
export function oneAdPerAdsetProblems(ops) {
  const count = new Map(ops.filter((o) => edgeOf(o) === 'adsets' && o.ref).map((o) => [o.ref, 0]));
  const existing = new Map(); // ad set có sẵn: tối đa 1 ad trong plan
  const problems = [];
  ops.forEach((o, i) => {
    if (edgeOf(o) === 'adsets' && !o.ref) problems.push(`#${i + 1}: ad set tạo mới phải có ref để nối đúng 1 ad.`);
    const as = edgeOf(o) === 'ads' ? o.params?.adset_id : undefined;
    const r = refOf(as);
    if (r && count.has(r)) count.set(r, count.get(r) + 1);
    else if (!r && as !== undefined && DIGITS_RE.test(String(as))) existing.set(String(as), (existing.get(String(as)) ?? 0) + 1);
  });
  for (const [id, n] of existing) if (n > 1) problems.push(`ad set có sẵn ${id} có ${n} ad trong plan, tối đa 1.`);
  for (const [ref, n] of count) {
    if (n !== 1) problems.push(`ad set $ref:${ref} có ${n} ad trong plan, phải đúng 1.`);
  }
  return problems;
}

/** Thông tin nối cho mọi lệnh tạo ad trong plan (mảng theo chỉ số op; op khác là undefined). */
export function buildAdLinks(ops, names = {}, adCounts = {}) {
  return ops.map((op, i) => (edgeOf(op) === 'ads' ? buildAdLink(ops, i, names, adCounts) : undefined));
}
