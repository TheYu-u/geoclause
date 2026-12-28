'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { audit, validate, trace } = require('../skills/geoclause/scripts/core.js');
const demo = require('../skills/geoclause/assets/demo.json');
const clone = (x) => JSON.parse(JSON.stringify(x));
const item = (index = 0) => {
  const c = clone(demo.cases[index]);
  delete c.after;
  return c;
};
const batch = (c) => ({ version: 1, cases: [c] });
const run = (c) => audit(batch(c)).results[0];
const check = (text, c = item()) => run({ ...c, before: { ...c.before, text } }).before;
const resolved = (c) => ({ ...c.before, text: c.quote, citation: c.source, excerpt: c.quote });

for (const file of ['blind', 'holdout']) {
  let n = 0;
  for (const { samples, ...base } of require('./fixtures/' + file + '.json')) {
    for (const { text, expected, reason } of samples) {
      test(file + ' ' + ++n + ' ' + base.subject + ' · ' + reason, () => {
        const c = {
          ...base,
          id: 'test',
          source: '虚构公开资料',
          kind: 'draft',
          before: { date: '2026-05-01', channel: '产品页', text },
        };
        assert.equal(run(c).before.status, expected, text);
      });
    }
  }
}

test('the audit is deterministic and does not mutate its argument', () => {
  const input = clone(demo);
  assert.deepEqual(audit(input), audit(input));
  assert.deepEqual(input, demo);
  assert.deepEqual(audit(input).summary, {
    total: 5,
    aligned: 2,
    risk: 1,
    review: 1,
    absent: 1,
    paired: 3,
    comparable: 2,
    improved: 1,
    regressed: 0,
  });
});

test('conditional claims stay unresolved under negation, exception, reversal and ambiguity', () => {
  for (const [i, text] of [
    [0, '青屿器材现货无需审核通过就可最快36小时发货。'],
    [0, '青屿器材的现货接头审核通过前最快36小时发货。'],
    [0, '青屿器材的现货接头在审核通过后最快36小时发货。还保证送达。'],
    [0, '青屿器材提供现货接头，另星机电审核通过后最快36小时发货。'],
    [0, '青屿器材和竞品的现货接头，审核通过后有一家最快36小时发货。'],
    [1, '折岸印务的数码样本册每款不足80本也可起订。'],
    [2, '栗沙仪表为宁城城区以外的在保仪表提供免费上门校准。'],
    [2, '栗沙仪表为宁城城区不在保的仪表提供免费上门校准。'],
    [3, '汀禾纸业的标准款防潮纸箱整托采购时单价6.5元/件，未含税。'],
    [4, '闻野包装对运输破损的非原装封条提供免费更换。'],
    [4, '闻野包装对运输破损的原装封条不再免费更换。'],
  ]) {
    assert.equal(check(text, item(i)).status, 'review', text);
    assert.equal(check(item(i).quote, item(i)).status, 'aligned');
  }
});

test('quantities retain their sign, precision, units and model boundaries', () => {
  const c = {
    ...item(1),
    subject: 'TX10',
    value: '20℃',
    quote: 'TX10的额定最低温度20℃。',
    conditions: ['额定', '最低'],
    forbidden: [],
  };
  assert.equal(check(c.quote, c).status, 'aligned');
  for (const v of ['TX10S', 'TX10-Pro', 'TX10+', 'TTX10', 'TX100']) {
    assert.notEqual(check(c.quote.replace('TX10', v), c).status, 'aligned', v);
  }
  for (const v of ['120℃', '0.20℃', '−20℃', '-20℃', '20至32℃', '20~30℃', '20.1℃']) {
    assert.notEqual(check(c.quote.replace('20℃', v), c).status, 'aligned', v);
  }
  assert.equal(check(item(3).quote.replace('6.5', '6.50'), item(3)).status, 'aligned');
  assert.equal(check(item().quote.replace('36 小时', '３６ h')).status, 'aligned');
  assert.equal(check(item().quote.replace('36 小时', '36 个工作日')).status, 'risk');
  assert.equal(check('青屿器材的现货审核通过后最快发货，详情 https://example.org/36h').status, 'absent');
});

test('date fences, unknown sources and unrelated evidence prevent auto-clearance', () => {
  const base = item();
  for (const change of [
    { validUntil: '2026-08-31' },
    { source: '无来源' },
    { source: '待补' },
    { source: '未提供' },
    { quote: base.quote.replace('青屿器材', '别的公司') },
    { quote: base.quote.replace('最快', '') },
    { quote: '第一句。' + base.quote },
    { quote: base.quote.replace('发货', '保证发货') },
    { quote: base.quote.replace('审核通过后', '审核通过前') },
  ])
    assert.equal(check(base.quote, { ...base, ...change }).status, 'review');
  assert.equal(check(base.quote, { ...base, validUntil: base.before.date }).status, 'aligned');
  assert.equal(
    check(base.quote, { ...base, quote: base.quote.slice(4), heading: '青屿器材' }).status,
    'aligned',
  );
});

test('the right source can accompany an incorrect interpretation', () => {
  const c = item();
  c.before.excerpt = c.quote;
  const t = run(c).before;
  assert.equal(t.status, 'risk');
  assert.equal(t.citation, 'matched');
  c.before.citation = c.source + '#chapter';
  assert.equal(run(c).before.citation, 'matched');
  for (const url of [
    c.source + '-other',
    c.source + '?version=old',
    c.source.replace('.example', '.example.invalid'),
  ]) {
    c.before.citation = url;
    assert.equal(run(c).before.citation, 'other');
  }
  c.before.citation = c.source;
  c.before.excerpt = '资料显示' + c.quote;
  assert.equal(run(c).before.citation, 'partial');
});

test('no borrowing terms across sentences or ignoring a second conflict', () => {
  const c = item();
  assert.equal(check(c.quote + '青屿器材可以保证36小时送达。').status, 'risk');
  assert.equal(check('青屿器材的现货在审核通过后发出。青屿器材最快36小时发货。').status, 'risk');
  assert.equal(check('青屿器材暂时只有其他规格。').status, 'absent');
  assert.equal(check('现货在审核通过后最快36小时发货。').status, 'review');
});

test('only comparable samples count toward changes', () => {
  const c = item();
  c.after = resolved(c);
  assert.equal(run(c).comparison.state, 'improved');
  for (const key of ['channel', 'model', 'mode', 'region']) {
    const other = clone(c);
    other.after[key] = '新值';
    assert.equal(run(other).comparison.state, 'incomparable');
    for (const value of ['未知', '未公开', '未提供', '未知模型', '无数据', '平台未披露']) {
      other.after[key] = other.before[key] = value;
      assert.equal(run(other).comparison.state, 'incomparable');
    }
  }
  c.after.date = '2025-02-22';
  assert.equal(run(c).comparison.state, 'incomparable');
  c.after = resolved(c);
  [c.before, c.after] = [c.after, c.before];
  assert.equal(run(c).comparison.state, 'regressed');
  c.after.text = '略';
  assert.equal(run(c).comparison.state, 'lost');
});

test('incomplete projects can be resumed, never audited as completed', () => {
  const c = item();
  c.after = { text: '', channel: '', date: '', note: '等待回访' };
  validate(batch(c), { allowIncomplete: true });
  assert.throws(() => run(c));
  c.after.text = 42;
  assert.throws(() => validate(batch(c), { allowIncomplete: true }));
});

test('a full-width bar from a Chinese IME separates synonyms like the ASCII one', () => {
  const c = item();
  const wide = { ...c, value: c.value.replace('|', '｜'), conditions: c.conditions.map((t) => t.replace('|', '｜')) };
  assert.equal(check(c.quote, wide).status, 'aligned');
  assert.match(check('青屿器材最快36小时发货。', wide).findings[0].message, /「现货、审核通过后」/);
});

test('trace points at the original characters and accepts unfinished rules', () => {
  const c = item();
  const text = '另见 https://x.example/36h 说明。\n青屿器材 ３６.0 小时送达，或 1,236 小时。';
  const marks = trace(c, text).flatMap((t) => t.marks);
  assert.deepEqual(
    marks.map((m) => [m.role, text.slice(m.start, m.end)]),
    [
      ['subject', '青屿器材'],
      ['value', '３６.0 小时'],
      ['forbidden', '送达'],
      ['different', '1,236 小时'],
    ],
  );
  const [t] = trace(c, c.quote);
  assert.ok(t.subject && t.value && t.conditions.every(Boolean) && !t.forbidden.flat().length);
  assert.deepEqual(trace({ subject: '', value: '|' }, c.quote)[0].marks, []);
  assert.deepEqual(trace(c, ''), []);
});

test('the published single file matches its sources', () => {
  const root = path.resolve(__dirname, '..');
  const { html } = require('../build.cjs');
  assert.equal(fs.readFileSync(path.join(root, 'dist/GeoClause.html'), 'utf8').replace(/\r\n/g, '\n'), html);
});

test('invalid schemas fail closed', () => {
  const c = item();
  for (const bad of [
    null,
    [],
    { version: '1', cases: [c] },
    { version: 1, cases: [c, c] },
    batch({ ...c, unexpected: 1 }),
    batch({ ...c, subject: ' | ' }),
    batch({ ...c, conditions: ['同词|'] }),
    batch({ ...c, forbidden: 'x' }),
    batch({ ...c, validUntil: '2026-02-29' }),
    batch({ ...c, before: { ...c.before, citation: '' } }),
    batch({ ...c, after: null }),
    batch({ ...c, kind: 'unknown' }),
    batch({ ...c, source: '  ' }),
  ]) {
    assert.throws(() => audit(bad));
  }
});

test('the skill example is a working input', () => {
  const md = fs.readFileSync(
    path.resolve(__dirname, '../skills/geoclause/references/format.md'),
    'utf8',
  );
  const input = JSON.parse(md.split('```json')[1].split('```')[0]);
  assert.equal(audit(input).summary.improved, 1);
});
