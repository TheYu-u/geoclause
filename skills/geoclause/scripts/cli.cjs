#!/usr/bin/env node
'use strict';

const { readFileSync } = require('node:fs');
const { TextDecoder } = require('node:util');
const { audit } = require('./core.js');
const { markdown } = require('./report.js');

const usage = [
  '用法  node cli.cjs <input.json | -> [--json] [--strict]',
  '  -         从标准输入读取 UTF-8 JSON',
  '  --json    输出结构化检查结果，默认输出中文 Markdown',
  '  --strict  最新样本未对齐、实答引文未匹配或复测不可比时返回 1',
  '  --help    显示帮助',
  '读取或格式错误返回 2。严格模式仍会输出完整报告。',
].join('\n');

function readInput(path) {
  const bytes = readFileSync(path === '-' ? 0 : path);
  let text;
  try {
    // Accept the optional UTF-8 BOM from Windows editors, but reject invalid bytes.
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('输入编码错误，请保存为 UTF-8 JSON。');
  }
  try {
    return JSON.parse(text);
  } catch (error) {
    // SyntaxError can include fragments of confidential source material.
    const position = /position (\d+)/.exec(error.message);
    throw new Error('JSON 格式错误' + (position ? '，请检查字符位置 ' + position[1] : '') + '。');
  }
}

function main(args) {
  if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
    process.stdout.write(usage + '\n');
    return 0;
  }
  let path;
  let json = false;
  let strict = false;
  for (const arg of args) {
    if (arg === '--json') json = true;
    else if (arg === '--strict') strict = true;
    else if (!arg || path !== undefined || (arg.startsWith('-') && arg !== '-')) {
      throw new Error('参数有误。\n' + usage);
    } else path = arg;
  }
  if (path === undefined) throw new Error('请指定一个输入文件或 -。\n' + usage);

  const input = readInput(path);
  const result = audit(input);
  const cases = new Map(input.cases.map((item) => [item.id, item]));
  const failed =
    strict &&
    result.results.some((row) => {
      const latest = row.after || row.before;
      return (
        latest.status !== 'aligned' ||
        (cases.get(row.id).kind === 'answer' && latest.citation !== 'matched') ||
        row.comparison.state === 'incomparable'
      );
    });
  const output = json ? JSON.stringify(result, null, 2) : markdown(input, result);
  process.stdout.write(output.endsWith('\n') ? output : output + '\n');
  return failed ? 1 : 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  const message = String(error.message || error).replace(
    /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,
    ' ',
  );
  process.stderr.write('GeoClause 运行失败。' + message + '\n');
  process.exitCode = 2;
}
