import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { HaltError } from './errors.js';

/** Nếu có file .halt ở gốc dự án thì dừng ngay (mọi lệnh trừ panic). */
export function checkHalt(rootDir) {
  const p = join(rootDir, '.halt');
  if (existsSync(p)) {
    throw new HaltError(
      'ĐÃ DỪNG KHẨN CẤP: tồn tại file .halt ở gốc dự án. Mọi lệnh (trừ `panic`, chỉ dành cho con người) bị chặn. ' +
        'Chỉ con người mới được xoá .halt sau khi đã kiểm tra xong.'
    );
  }
}
