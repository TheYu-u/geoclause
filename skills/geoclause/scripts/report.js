(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GeoReport = factory();
})(globalThis, function () {
  'use strict';

  const statuses = {
    aligned: '条件对齐',
    risk: '有风险',
    review: '待复核',
    absent: '未识别',
  };
  const citations = {
    none: '未提供引用',
    link_only: '仅有链接',
    partial: '引文不完整',
    matched: '引文匹配',
    other: '引用了其他来源',
    not_applicable: '无需引用',
  };
  const types = {
    draft: { name: '内容草稿', before: '初稿', after: '改稿', improved: '改稿改善' },
    answer: { name: 'AI 回答', before: '初测', after: '复测', improved: '复测改善（仅文字变化）' },
  };
  function comparison(type, state) {
    return {
      single: '仅有' + type.before,
      incomparable: type.after + '不可比',
      improved: type.improved,
      regressed: type.after + '新增风险',
      lost: type.after + '未识别到目标承诺',
      unchanged: '判定未变',
      changed: '判定有变化',
    }[state];
  }
  const citationAdvice = {
    none: '回看采样记录。原答未给引用时保留未引用状态，不要代填。',
    link_only: '按原始采样记录补录相关引文。仅有链接时无法核对引文内容。',
    partial: '逐句对照引文与有效依据，核实原文是否包含数值和全部必要条件。',
    other: '核对回答实际引用的来源，确认它是否适用于本项说法。',
  };

  // All supplied text stays on one line, outside link destinations and HTML.
  // Escapes also apply to messages and suggestions derived from the sample.
  function safe(value) {
    return String(value ?? '')
      .replace(/\r\n|[\n\r\u0085\u2028\u2029]/g, ' ↵ ')
      .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/[\\\x60*_{}\[\]()!|~$^]/g, '\\$&')
      .replace(/@/g, '&#64;');
  }

  function choices(value) {
    const options = value.split(/[|｜]/).map((term) => safe(term.trim()));
    return options.length === 1 ? options[0] : '（' + options.join('或') + '）';
  }

  function sample(lines, label, original, check, isAnswer) {
    const title = [label, statuses[check.status]];
    if (isAnswer) title.push(citations[check.citation]);
    lines.push('### ' + title.join(' · '), '');
    const details = [safe(original.date), (isAnswer ? '渠道 ' : '发布位置 ') + safe(original.channel)];
    for (const [field, name] of [
      ['model', '模型'],
      ['mode', '模式'],
      ['region', '地区'],
    ]) {
      if (original[field]) details.push(name + ' ' + safe(original[field]));
    }
    lines.push(
      (isAnswer ? '- **采样信息** ' : '- **稿件信息** ') + details.join(' · '),
      '- **原文** ' + safe(original.text),
    );
    if (original.note?.trim()) lines.push('- **复核备注** ' + safe(original.note));
    if (isAnswer || original.citation || original.excerpt) {
      lines.push('- **引用来源** ' + safe(original.citation || '未提供'));
      lines.push('- **引文摘录** ' + safe(original.excerpt || '未提供'));
    }

    const issues = new Map();
    for (const finding of check.findings) {
      const sentence = finding.sentence || '';
      if (!issues.has(sentence)) issues.set(sentence, new Set());
      issues.get(sentence).add(finding.message);
    }
    for (const sentence of new Set(check.sentences)) {
      if (sentence && sentence !== original.text && !issues.has(sentence)) {
        lines.push('- **相关原句** ' + safe(sentence));
      }
    }
    for (const [sentence, messages] of issues) {
      if (sentence && sentence !== original.text) lines.push('- **相关原句** ' + safe(sentence));
      for (const message of messages) lines.push('- **核查发现** ' + safe(message));
    }
    lines.push('');
  }

  function overview(lines, type, rows, showTable) {
    const answer = type === types.answer;
    lines.push('## ' + type.name + '概览', '');
    const pairs = rows.filter((row) => row.after);
    if (pairs.length) {
      const count = (state) => pairs.filter((row) => row.comparison.state === state).length;
      const skipped = count('incomparable');
      lines.push(
        type.before +
          '与' +
          type.after +
          '共 ' +
          pairs.length +
          ' 组，其中 ' +
          (pairs.length - skipped) +
          ' 组可比，' +
          skipped +
          ' 组不可比。' +
          type.improved +
          ' ' +
          count('improved') +
          ' 组，新增风险 ' +
          count('regressed') +
          ' 组，转为未识别 ' +
          count('lost') +
          ' 组。',
        '',
      );
    }
    if (answer) {
      const matched = rows.filter((row) => (row.after || row.before).citation === 'matched').length;
      lines.push(
        '最新的 ' +
          rows.length +
          ' 条 AI 回答中，' +
          matched +
          ' 条引文匹配，' +
          (rows.length - matched) +
          ' 条需核查引用。',
        '',
        '引文匹配只说明所填出处一致，所填引文中有一句与登记的依据原句匹配。回答仍可能曲解引文。',
        '',
      );
    }
    if (!showTable) return;
    const columns = ['编号', type.before, type.after];
    if (answer) columns.push('最新引用');
    columns.push('变化');
    lines.push('| ' + columns.join(' | ') + ' |', '| ' + columns.map(() => '---').join(' | ') + ' |');
    for (const row of rows) {
      const id = safe(row.id).replace(/\\\|/g, '&#124;');
      const fields = [id, statuses[row.before.status], row.after ? statuses[row.after.status] : '—'];
      if (answer) fields.push(citations[(row.after || row.before).citation]);
      fields.push(comparison(type, row.comparison.state));
      lines.push('| ' + fields.join(' | ') + ' |');
    }
    lines.push('');
  }

  function markdown(input, result) {
    const items = new Map(input.cases.map((item) => [item.id, item]));
    const groups = Object.entries(types)
      .map(([kind, type]) => ({
        type,
        rows: result.results.filter((row) => items.get(row.id).kind === kind),
      }))
      .filter((group) => group.rows.length);
    const lines = [
      '# GeoClause 产品说法核查报告',
      '',
      '共核查 ' + result.summary.total + ' 条说法。每条以最新记录为准。',
      '',
      '| 最新结果 | ' + groups.map((g) => g.type.name).join(' | ') + ' |',
      '| --- | ' + groups.map(() => '---:').join(' | ') + ' |',
      '| 核查条数 | ' + groups.map((g) => g.rows.length).join(' | ') + ' |',
    ];
    for (const [key, label] of Object.entries(statuses)) {
      const counts = groups.map(
        (g) => g.rows.filter((row) => (row.after || row.before).status === key).length,
      );
      lines.push('| ' + label + ' | ' + counts.join(' | ') + ' |');
    }
    lines.push(
      '',
      '判定只依据输入的证据和规则，未联网核实来源。措辞或单位变化也可能导致未识别，不能据此认定错误已纠正。',
      '',
    );
    for (const { type, rows } of groups) {
      if (result.results.length > 1 || type === types.answer || rows[0].after) {
        overview(lines, type, rows, result.results.length > 1);
      }
    }
    for (const [index, row] of result.results.entries()) {
      const item = items.get(row.id);
      const answer = item.kind === 'answer';
      const type = types[item.kind];
      lines.push('## ' + (index + 1) + '. ' + choices(item.subject) + ' · ' + safe(row.id), '');
      lines.push('- **样本类型** ' + type.name);
      if (item.question) lines.push('- **核查问题** ' + safe(item.question));
      lines.push('- **证据来源** ' + safe(item.source || '未提供'));
      if (item.heading) lines.push('- **资料标题** ' + safe(item.heading));
      lines.push('- **证据原文** ' + safe(item.quote || '未提供'));
      if (item.validUntil) lines.push('- **有效期至** ' + safe(item.validUntil));
      lines.push('- **核查值** ' + choices(item.value));
      if (item.conditions.length) {
        lines.push('- **必要条件** ' + item.conditions.map(choices).join('、'));
      }
      if (item.forbidden.length) {
        lines.push('- **冲突说法** ' + item.forbidden.map(choices).join('、'));
      }
      lines.push('');
      sample(lines, type.before, item.before, row.before, answer);
      if (row.after) {
        sample(lines, type.after, item.after, row.after, answer);
        lines.push('### ' + comparison(type, row.comparison.state), '');
      }
      for (const reason of row.comparison.reasons) {
        const wording = answer
          ? reason
          : reason.replace(/初测/g, '初稿').replace(/复测/g, '改稿').replace(/入口/g, '发布位置');
        lines.push('- **比较依据** ' + safe(wording));
      }
      if (row.comparison.state === 'incomparable') {
        lines.push(
          answer
            ? '- **复测建议** 先核实上述差异，再按相同条件重新采样。'
            : '- **改稿建议** 先核实两版稿件的发布位置、日期和适用依据，再比较文字。',
        );
      }
      lines.push('- **处理建议** ' + safe(row.suggestion));
      const advice = citationAdvice[(row.after || row.before).citation];
      if (answer && advice) lines.push('- **引用核查** ' + advice);
      lines.push('');
    }
    return lines.join('\n');
  }

  return { markdown, safe, statuses, citations };
});
