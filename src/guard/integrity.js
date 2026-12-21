// Toàn vẹn plan: mỗi plan được ghi kèm SHA-256 vào plans/.index.
// apply chỉ chạy plan có hash khớp đúng với dòng trong index.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { GuardError } from './errors.js';

export function sha256(content) {
  return createHash('sha256').update(content).digest('hex');
}

/** Ghi plan mới (không ghi đè) và thêm hash vào index. Trả về { file, hash }. */
export function writePlan(plansDir, fileName, content) {
  if (basename(fileName) !== fileName || !fileName.endsWith('.json')) {
    throw new GuardError('PLAN_PATH', `Tên plan không hợp lệ: ${fileName}`);
  }
  mkdirSync(plansDir, { recursive: true });
  const file = join(plansDir, fileName);
  writeFileSync(file, content, { flag: 'wx' });
  const hash = sha256(content);
  appendFileSync(join(plansDir, '.index'), `${hash}  ${fileName}\n`);
  return { file, hash };
}

/**
 * Kiểm tra plan: phải nằm trực tiếp trong plansDir, có trong .index, hash khớp.
 * Trả về { content, hash, fileName }.
 */
export function verifyPlan(plansDir, planPath) {
  const absPlans = resolve(plansDir);
  const abs = isAbsolute(planPath) ? resolve(planPath) : resolve(planPath);
  const rel = relative(absPlans, abs);
  if (rel.startsWith('..') || isAbsolute(rel) || dirname(rel) !== '.' || !rel.endsWith('.json')) {
    throw new GuardError('PLAN_PATH', `Plan phải là file .json nằm trực tiếp trong ${absPlans}`);
  }
  if (!existsSync(abs)) throw new GuardError('PLAN_MISSING', `Không thấy plan: ${planPath}`);
  const indexFile = join(absPlans, '.index');
  if (!existsSync(indexFile)) throw new GuardError('PLAN_INDEX', 'Không có plans/.index — plan không do `plan` tạo ra.');

  const fileName = rel;
  const entries = readFileSync(indexFile, 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^([0-9a-f]{64})\s+(\S+)$/);
      return m ? { hash: m[1], name: m[2] } : null;
    })
    .filter((e) => e && e.name === fileName);
  if (entries.length !== 1) {
    throw new GuardError('PLAN_INDEX', `Plan ${fileName} không có (hoặc có trùng) trong plans/.index.`);
  }
  const content = readFileSync(abs);
  const hash = sha256(content);
  if (hash !== entries[0].hash) {
    throw new GuardError('PLAN_TAMPERED', `Hash của ${fileName} KHÔNG khớp plans/.index — plan đã bị sửa sau khi tạo. Từ chối thực thi.`);
  }
  return { content: content.toString('utf8'), hash, fileName };
}
