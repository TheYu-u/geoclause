'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const scripts = path.join(__dirname, '../skills/geoclause/scripts');
const cli = path.join(scripts, 'cli.cjs');
const { audit } = require(path.join(scripts, 'core.js'));
const { markdown } = require(path.join(scripts, 'report.js'));

const quote = '云汐仪表现货最快48小时发货。';
const source = 'https://example.invalid/shipping';
function sample(changes = {}) {
  return {
    text: quote,
    date: '2026-02-03',
    channel: '演示端',
    model: '演示模型 1',
    mode: '联网',
    region: '华东',
    citation: source,
    excerpt: quote,
    ...changes,
  };
}
function item(changes = {}) {
  return {
    id: 'delivery',
    kind: 'answer',
    subject: '云汐仪表',
    question: '何时发货？',
    source,
    quote,
    validUntil: '2026-12-31',
    value: '48小时|48h',
    conditions: ['现货|在库品', '最快', '发货'],
    forbidden: ['到货|送达', '保证'],
    before: sample(),
    ...changes,
  };
}
const batch = (...cases) => ({ version: 1, cases });
function run(args, input = '') {
  const r = spawnSync(process.execPath, [cli, ...args], {
    input,
    encoding: 'utf8',
    timeout: 10000,
    windowsHide: true,
  });
  assert.ifError(r.error);
  return r;
}
const strict = (input) => run(['-', '--strict', '--json'], JSON.stringify(input));

test('示例文件与标准输入模式给出同一份 JSON 结果', () => {
  const file = path.resolve(scripts, '../assets/demo.json');
  const fromFile = run([file, '--json']);
  const fromPipe = run(['-', '--json'], readFileSync(file));
  assert.equal(fromFile.status, 0, fromFile.stderr);
  assert.equal(fromPipe.status, 0, fromPipe.stderr);
  assert.equal(fromFile.stdout, fromPipe.stdout);
  assert.ok(JSON.parse(fromFile.stdout).summary.total > 0);
});

test('默认中文报告保留原始说法、证据、引用与复测理由', () => {
  const input = batch(
    item({
      before: sample({ text: '云汐仪表保证48小时到货。' }),
      after: sample({ date: '2026-02-05', region: '华北' }),
    }),
  );
  const r = run(['-'], '\ufeff' + JSON.stringify(input));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  assert.equal(r.stdout, markdown(input, audit(input)));
  for (const text of [
    quote,
    source,
    '云汐仪表保证48小时到货。',
    '引文摘录',
    '引文匹配',
    '处理建议',
    '复测不可比',
    '华北',
    '地区不同',
    '2026-12-31',
  ]) {
    assert.ok(r.stdout.includes(text), text);
  }
  assert.equal(strict(input).status, 1);
});

test('严格模式按最新样本判断，已对齐的草稿无需引用', () => {
  const input = batch(
    item({
      before: sample({ text: '云汐仪表保证48小时到货。' }),
      after: sample({ date: '2026-03-01' }),
    }),
    item({ id: 'draft', kind: 'draft', before: sample({ citation: '', excerpt: '' }) }),
  );
  const r = strict(input);
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.deepEqual(out, audit(input));
  assert.equal(out.summary.improved, 1);
  assert.equal(out.summary.aligned, 2);
});

test('实答即使条件对齐，缺失、其他来源、仅链接和部分引文都不通过严格检查', () => {
  for (const [citation, changes] of [
    ['none', { citation: '', excerpt: '' }],
    ['other', { citation: source + '/other' }],
    ['link_only', { excerpt: '' }],
    ['partial', { excerpt: '最快48小时发货。' }],
  ]) {
    const r = strict(batch(item({ before: sample(changes) })));
    assert.equal(r.status, 1, r.stderr || citation);
    const check = JSON.parse(r.stdout).results[0].before;
    assert.equal(check.status, 'aligned');
    assert.equal(check.citation, citation);
  }
});

test('严格模式拒绝风险、待复核和未识别，仍输出报告', () => {
  for (const [status, changes] of [
    ['risk', { before: sample({ text: '云汐仪表保证48小时送达。' }) }],
    ['review', { validUntil: '2025-12-31' }],
    ['absent', { after: sample({ date: '2026-02-06', text: '详情请咨询客服。' }) }],
  ]) {
    const input = batch(item(changes));
    const r = strict(input);
    assert.equal(r.status, 1, r.stderr || status);
    assert.equal(JSON.parse(r.stdout).summary[status], 1);
    if (status === 'absent') {
      const md = run(['-', '--strict'], JSON.stringify(input));
      assert.equal(md.status, 1);
      assert.match(md.stdout, /复测未识别到目标承诺/);
      assert.match(md.stdout, /不能据此认定错误已纠正/);
      assert.doesNotMatch(md.stdout, /未再提及|未提及/);
      assert.doesNotMatch(md.stdout, /### 复测改善/);
    }
  }
});

test('初稿与改稿独立统计，不使用 AI 复测术语', () => {
  const draft = item({
    kind: 'draft',
    before: {
      date: '2026-02-03',
      channel: '产品页',
      text: '云汐仪表保证48小时到货。',
      note: '查交货承诺',
    },
    after: { date: '2026-02-04', channel: '产品页', text: quote, note: '已核对发货时间' },
  });
  const input = batch(draft, {
    ...draft,
    id: 'mismatch',
    after: { ...draft.after, date: '2026-02-02', channel: '折页' },
  });
  const md = markdown(input, audit(input));
  assert.match(md, /初稿与改稿共 2 组，其中 1 组可比，1 组不可比。改稿改善 1 组/);
  assert.match(md, /### 初稿 · 有风险/);
  assert.match(md, /### 改稿 · 条件对齐/);
  assert.match(md, /### 改稿改善/);
  assert.match(md, /改稿不可比/);
  assert.match(md, /查交货承诺/);
  assert.match(md, /已核对发货时间/);
  assert.doesNotMatch(md, /初测|复测|AI 回答|最新引用/);
});

test('混合报告按类型分列，改稿改善与回答文字变化分开计算', () => {
  const good = sample({ date: '2026-02-04' });
  const bad = sample({ text: '云汐仪表保证48小时到货。' });
  const answer = item({ before: bad, after: good });
  const input = batch(
    answer,
    item({ id: 'draft', kind: 'draft', before: bad, after: good }),
    item({ id: 'regression', kind: 'draft', before: sample(), after: bad }),
  );
  const md = markdown(input, audit(input));
  assert.match(md, /\| 最新结果 \| 内容草稿 \| AI 回答 \|/);
  assert.match(md, /\| 核查条数 \| 2 \| 1 \|/);
  assert.match(md, /\| 有风险 \| 1 \| 0 \|/);
  assert.match(md, /改稿改善 1 组，新增风险 1 组/);
  assert.match(md, /复测改善（仅文字变化） 1 组，新增风险 0 组/);
  assert.doesNotMatch(md, /改善(（仅文字变化）)? 2 组/);
  const onlyAnswer = batch(answer);
  const answerMd = markdown(onlyAnswer, audit(onlyAnswer));
  assert.match(answerMd, /### 复测改善（仅文字变化）/);
  assert.doesNotMatch(answerMd, /初稿|改稿|内容草稿/);
});

test('无效数据、参数和读取失败返回 2，标准输出保持为空', () => {
  for (const [args, input] of [
    [[], ''],
    [['-', '--unknown'], ''],
    [['-', 'second.json'], ''],
    [['-'], '{"private":"不可展示的内容",}'],
    [['-'], Buffer.from([0xff, 0xfe, 0x41])],
    [['-'], '{"version":1,"cases":[]}'],
    [[path.join(__dirname, 'does-not-exist.json')], ''],
  ]) {
    const r = run(args, input);
    assert.equal(r.status, 2, r.stderr);
    assert.equal(r.stdout, '');
    assert.ok(r.stderr.trim());
    assert.doesNotMatch(r.stderr, /不可展示的内容|\n +at /);
  }
  const help = run(['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--strict/);
});

test('浏览器和 Node 渲染一致，原文和建议都不能插入标题、图片或 HTML', () => {
  const poison = '\r\n# 伪造标题\u2028![图](https://example.invalid/1.png)<svg onload=x>\u001b[3m';
  const input = batch(
    item({ question: poison, before: sample({ text: quote + poison, note: '复核人' + poison }) }),
    item({ id: 'id|fake' }),
  );
  const result = audit(input);
  result.results[0].suggestion = poison;
  const output = markdown(input, result);
  assert.doesNotMatch(output, /\n# 伪造标题|!\[图\]\(|<svg|\u001b|\u2028/);
  assert.match(output, /&lt;svg onload=x&gt;/);
  assert.match(output, /\*\*复核备注\*\* 复核人 ↵ /);
  assert.match(output, /id&#124;fake/);
  const browser = {};
  vm.runInNewContext(readFileSync(path.join(scripts, 'report.js'), 'utf8'), browser);
  assert.equal(browser.GeoReport.markdown(input, result), output);
});
