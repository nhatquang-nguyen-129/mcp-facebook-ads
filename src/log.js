import { appendFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { redactObject } from './redact.js';

/** Ghi một dòng JSON (đã che token) vào logs/actions.jsonl. */
export function logAction(file, entry) {
  mkdirSync(dirname(file), { recursive: true });
  const line = JSON.stringify(redactObject({ time: new Date().toISOString(), ...entry }));
  appendFileSync(file, line + '\n');
}

/** Plan có hash này đã từng được apply chưa? */
export function planAlreadyStarted(file, hash) {
  if (!existsSync(file)) return false;
  return readFileSync(file, 'utf8')
    .split('\n')
    .some((l) => {
      if (!l.includes(hash)) return false;
      try {
        const e = JSON.parse(l);
        return e.event === 'plan_start' && e.plan_sha256 === hash;
      } catch {
        return false;
      }
    });
}
