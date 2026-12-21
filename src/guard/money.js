// Tiền VND trong Marketing API.
// VND là tiền tệ KHÔNG có đơn vị lẻ (offset = 1): 1 đơn vị API = 1 VNĐ.
// Tuyệt đối không nhân/chia 100 như USD.

import { GuardError } from './errors.js';

/**
 * Chuyển giá trị người dùng nhập (số hoặc chuỗi) thành số nguyên VNĐ.
 * Chấp nhận: 500000, "500000", "500.000", "2.000.000".
 * Từ chối: số lẻ (1000.5), số âm, "1,5", "500k", chuỗi rỗng...
 */
export function parseVnd(value, field = 'ngân sách') {
  let n;
  if (typeof value === 'number') {
    n = value;
  } else if (typeof value === 'string') {
    const s = value.trim();
    if (/^\d+$/.test(s)) n = Number(s);
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) n = Number(s.replace(/\./g, ''));
    else throw new GuardError('INVALID_AMOUNT', `${field}: "${value}" không phải số tiền VNĐ hợp lệ (chỉ số nguyên, có thể dùng dấu chấm ngàn).`);
  } else {
    throw new GuardError('INVALID_AMOUNT', `${field}: thiếu hoặc sai kiểu.`);
  }
  if (!Number.isSafeInteger(n) || n <= 0) {
    throw new GuardError('INVALID_AMOUNT', `${field}: ${value} phải là số nguyên dương (VNĐ không có số lẻ).`);
  }
  return n;
}

/** Giá trị gửi lên API: đúng bằng số VNĐ, KHÔNG nhân 100. */
export function toApiAmount(vnd) {
  return String(parseVnd(vnd));
}

/** 2000000 -> "2.000.000 ₫" */
export function formatVnd(value) {
  if (value === undefined || value === null || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  const sign = n < 0 ? '-' : '';
  const s = String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${s} ₫`;
}
