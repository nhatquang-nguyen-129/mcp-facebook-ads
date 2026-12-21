#!/usr/bin/env node
// ops-facebook-ads — CLI nội bộ vận hành Meta Ads. Xem README.md.
import { installConsoleRedaction, redact } from './src/redact.js';
import { checkHalt, GuardError, HaltError } from './src/guard/index.js';
import { PATHS } from './src/config.js';

installConsoleRedaction();

const HELP = `Dùng: node cli.js <lệnh> [tham số]

  check                                   Kiểm tra quyền token / tài khoản (đỏ + mã lỗi nếu nguy hiểm)
  report  [--level campaign|adset|ad] [--days 7 | --since YYYY-MM-DD --until YYYY-MM-DD] [--result <action_type>]
  analyze [--days 7 | --since ... --until ...] [--result <action_type>]
  plan create-from-template <tên> [--vars file.json]
  plan set-status <ACTIVE|PAUSED> <id> [id...]
  plan set-budget <id> <số VNĐ> [--lifetime] [--force]
  apply <plans/xxx.json>                  Thực thi plan đã được con người duyệt
  panic                                   (CHỈ con người) PAUSE mọi campaign ACTIVE có tiền tố tên

Mã thoát: 0 ok · 1 lỗi · 2 guard từ chối · 3 bị .halt chặn · 4 panic không chạy từ terminal`;

function parseArgs(argv) {
  const pos = [];
  const flags = {};
  const BOOL = new Set(['force', 'lifetime', 'help']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=', 2);
      if (BOOL.has(k)) flags[k] = true;
      else if (v !== undefined) flags[k] = v;
      else if (i + 1 < argv.length) flags[k] = argv[++i];
      else throw new Error(`Thiếu giá trị cho --${k}`);
    } else pos.push(a);
  }
  return { pos, flags };
}

async function main() {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  const cmd = pos[0];
  if (!cmd || flags.help || cmd === 'help') {
    console.log(HELP);
    return 0;
  }

  if (cmd !== 'panic') checkHalt(PATHS.root);

  // Nạp module sau khi đã qua .halt.
  const { loadConfig } = await import('./src/config.js');
  const { createClient } = await import('./src/meta.js');

  switch (cmd) {
    case 'check': {
      const cfg = loadConfig();
      return (await import('./src/check.js')).check(createClient(cfg), cfg);
    }
    case 'report': {
      const cfg = loadConfig();
      await (await import('./src/report.js')).report(createClient(cfg), cfg, flags);
      return 0;
    }
    case 'analyze': {
      const cfg = loadConfig();
      await (await import('./src/report.js')).analyze(createClient(cfg), cfg, flags);
      return 0;
    }
    case 'plan': {
      const cfg = loadConfig();
      const p = await import('./src/plan.js');
      const action = pos[1];
      if (action === 'create-from-template') {
        if (!pos[2]) throw new Error('Dùng: plan create-from-template <tên> [--vars file.json]');
        p.planCreateFromTemplate(cfg, pos[2], flags.vars);
      } else if (action === 'set-status') {
        await p.planSetStatus(createClient(cfg), cfg, pos[2], pos.slice(3));
      } else if (action === 'set-budget') {
        await p.planSetBudget(createClient(cfg), cfg, pos[2], pos[3], { lifetime: !!flags.lifetime, force: !!flags.force });
      } else {
        throw new Error('Hành động plan hợp lệ: create-from-template | set-status | set-budget');
      }
      return 0;
    }
    case 'apply': {
      if (!pos[1]) throw new Error('Dùng: apply <plans/xxx.json>');
      if (flags.force) throw new Error('apply không nhận --force; --force phải nằm trong plan đã duyệt.');
      const cfg = loadConfig();
      const r = await (await import('./src/apply.js')).applyPlan(createClient(cfg), cfg, pos[1]);
      return r.ok ? 0 : 1;
    }
    case 'panic': {
      if (!process.stdin.isTTY || !process.stdout.isTTY) {
        console.error('panic chỉ dành cho con người, chạy trực tiếp trong terminal. Từ chối.');
        return 4;
      }
      const cfg = loadConfig();
      return (await import('./src/panic.js')).panic(createClient(cfg), cfg);
    }
    default:
      console.error(`Lệnh không hợp lệ: ${cmd}\n`);
      console.log(HELP);
      return 1;
  }
}

main()
  .then((code) => {
    process.exitCode = code ?? 0;
  })
  .catch((e) => {
    if (e instanceof HaltError) {
      console.error(`⛔ ${e.message}`);
      process.exitCode = 3;
    } else if (e instanceof GuardError) {
      console.error(`⛔ GUARD [${e.code}]: ${e.message}`);
      process.exitCode = 2;
    } else {
      console.error(`Lỗi: ${redact(e.message)}`);
      process.exitCode = 1;
    }
  });
