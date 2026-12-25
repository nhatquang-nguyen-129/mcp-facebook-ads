import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseAgent, loadAgent, resolveRuleText, resolveRuleRefs } from '../src/agent-config.js';
import { TEST_AGENT } from './helpers.js';

describe('agent.json', () => {
  test('rỗng => phần rỗng', () => {
    const a = parseAgent({});
    assert.equal(a.instructions, '');
    assert.deepEqual({ ...a.tools }, {});
    assert.deepEqual({ ...a.refs }, {});
  });
  test('không có file => phần rỗng', () => {
    assert.deepEqual({ ...loadAgent('/khong/co/thu/muc').refs }, {});
  });
  test('bỏ khoá ghi chú _ và từ chối giá trị sai', () => {
    const a = parseAgent({ _note: 'x', tools: { _c: 'x', read_post: ' gợi ý ' }, rule_refs: { _c: 'x', live: 'C27' } });
    assert.equal(a.tools.read_post, 'gợi ý');
    assert.equal(a.refs.live, 'C27');
    assert.throws(() => parseAgent([]), /object/);
    assert.throws(() => parseAgent({ instructions: 1 }), /instructions/);
    assert.throws(() => parseAgent({ tools: { read_post: '' } }), /tools\.read_post/);
    assert.throws(() => parseAgent({ rule_refs: { live: '{x}' } }), /rule_refs\.live/);
    assert.throws(() => parseAgent({ rule_refs: { Live: 'C27' } }), /rule_refs\.Live/);
  });
  test('file thật của KidsPlaza đọc được và có mã rule chính', () => {
    assert.match(TEST_AGENT.refs.live, /C27/);
    assert.match(TEST_AGENT.refs.budget_suggestion, /S18/);
    assert.ok(TEST_AGENT.tools.plan_post_ads);
    assert.ok(TEST_AGENT.instructions.length > 0);
  });
});

describe('Thay {rule:<khoá>}', () => {
  test('có mã thì thêm, không có thì bỏ trống', () => {
    assert.equal(resolveRuleText('Live{rule:live}.', { live: 'campaign.md C27' }), 'Live (campaign.md C27).');
    assert.equal(resolveRuleText('Live{rule:live}.', {}), 'Live.');
    assert.equal(resolveRuleText('Live{rule:live}.', undefined), 'Live.');
    assert.equal(resolveRuleText(5, {}), 5);
  });
  test('đi vào object, mảng; không sửa bản gốc; an toàn với vòng tham chiếu', () => {
    const src = { a: 'x{rule:k}', b: ['y{rule:k}', 1, null], d: new Date(0) };
    src.self = src;
    const out = resolveRuleRefs(src, { k: 'R1' });
    assert.equal(out.a, 'x (R1)');
    assert.deepEqual(out.b, ['y (R1)', 1, null]);
    assert.equal(out.self, out);
    assert.equal(out.d, src.d);
    assert.equal(src.a, 'x{rule:k}');
  });
});

describe('Code generic không gắn cứng mã rule hay tên riêng của KidsPlaza', () => {
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.js')) files.push(p);
    }
  };
  walk(new URL('../src', import.meta.url).pathname);
  test('mô tả tool trong server không nhắc track, Page hay mã rule của business', () => {
    const s = readFileSync(new URL('../src/mcp/server.js', import.meta.url), 'utf8');
    for (const w of ['HeroSKU', 'KidsPlaza', 'Page tỉnh', '(C27)', '(C23)', 'S18', 'C25']) assert.ok(!s.includes(w), w);
  });
  // Chú thích trong code được dẫn mã rule (cho người phát triển); chỉ chuỗi gửi người dùng phải qua {rule:<khoá>}.
  const code = (src) =>
    src
      .split('\n')
      .filter((l) => !/^\s*(\/\/|\/?\*)/.test(l))
      .map((l) => l.replace(/\s\/\/ .*$/, ''))
      .join('\n');
  test('thông báo trong src không ghi thẳng "(campaign.md C..)" hay "(adset.md S..)"', () => {
    for (const f of files) {
      const s = code(readFileSync(f, 'utf8'));
      assert.ok(!/\((campaign|adset|ad|naming)\.md [A-Z]{1,2}\d+/.test(s), f);
    }
  });
});

describe('Hướng dẫn gửi Claude', async () => {
  const { instructions } = await import('../src/mcp/server.js');
  const { testConfig } = await import('./helpers.js');
  test('nối phần riêng của business sau hướng dẫn chung', () => {
    const cfg = testConfig();
    assert.ok(instructions(cfg).endsWith(cfg.agent.instructions));
  });
  test('không có agent.json thì chỉ có hướng dẫn chung', () => {
    const s = instructions(testConfig({ agent: parseAgent({}) }));
    assert.match(s, /DỪNG KHẨN CẤP: dừng mọi việc và báo người dùng\.$/);
  });
});
