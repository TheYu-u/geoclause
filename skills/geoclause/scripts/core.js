/* GeoClause. Same deterministic checks in a browser, Node and the agent skill. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GeoClause = factory();
})(globalThis, function () {
  'use strict';

  const clean = (s) =>
    s
      .normalize('NFKC')
      .toLowerCase()
      .replace(/(\d),(?=\d{3}(?!\d))/g, '$1')
      .replace(/[\s\u200B-\u200D\uFEFF]/gu, '')
      .replace(/(?<![a-z\d.])\d+\.\d+(?=[\u4e00-\u9fff%°])/g, (n) => n.replace(/\.?0+$/, ''));
  // Chinese IMEs type a full-width bar. Treat it as the same separator.
  const variants = (s) => s.split(/[|｜]/).map((t) => clean(t));
  const primary = (s) => s.split(/[|｜]/)[0];
  const split = (s) =>
    s
      .split(/(?<=[。！？!?；;])|(?<=\.)(?=\s)|[\r\n]+/u)
      .map((t) => t.trim())
      .filter(Boolean);
  const unknown = (s) =>
    !s?.trim() ||
    /^(?:未知|未披露|未记录|未提供|未公开|未标注|不详|不明|无|默认未知|待确认|待查|待定|未知版本|无来源|无资料|暂无来源|暂无数据|未知模型|未知地区|无数据|未显示|未说明|不清楚|待核实|未填写|平台未披露|平台未公开|unknown|none|tbd|n\/a|null|\?|-+)$/i.test(
      s.trim(),
    );
  const LINK = /https?:\/\/[^\s，。！？；]+/gi;
  const required = (ok, msg) => {
    if (!ok) throw new Error(msg);
  };

  function object(o, keys, name) {
    required(o && typeof o === 'object' && !Array.isArray(o), name + ' 应为对象');
    for (const k of Object.keys(o)) required(keys.includes(k), name + ' 含未知字段 ' + k.slice(0, 48));
  }
  function field(s, name, limit, optional = false) {
    if (optional && s === undefined) return;
    required(
      typeof s === 'string' && (optional || clean(s)) && s.length <= limit,
      name + (optional ? ' 须为文本，' : ' 不能为空，') + '最多 ' + limit + ' 字符',
    );
  }
  function date(d, name) {
    required(
      typeof d === 'string' &&
        /^\d{4}-\d\d-\d\d$/.test(d) &&
        Number.isFinite(Date.parse(d)) &&
        new Date(d).toISOString().startsWith(d),
      name + ' 应为有效日期 YYYY-MM-DD',
    );
  }
  function group(s, path) {
    field(s, path, 160);
    const a = variants(s);
    required(a.length <= 10 && a.every(Boolean), path + ' 每组限 1–10 个非空写法，用 | 分隔');
  }
  function sample(s, p, allowIncomplete) {
    object(s, ['text', 'date', 'channel', 'mode', 'model', 'region', 'citation', 'excerpt', 'note'], p);
    field(s.text, p + '.text', 16000, allowIncomplete && s.text !== undefined);
    if (!allowIncomplete || s.date !== '') date(s.date, p + '.date');
    field(s.channel, p + '.channel', 120, allowIncomplete && s.channel !== undefined);
    field(s.note, p + '.note', 2000, true);
    for (const k of ['model', 'mode', 'region']) field(s[k], p + '.' + k, 120, true);
    field(s.citation, p + '.citation', 2000, true);
    field(s.excerpt, p + '.excerpt', 4000, true);
    required(allowIncomplete || !s.excerpt?.trim() || s.citation?.trim(), p + ' 有引文时须记录出处');
  }
  function validate(input, { allowIncomplete = false } = {}) {
    object(input, ['version', 'cases'], '文件');
    required(input.version === 1, '需要 version 为数字 1 的文件');
    required(
      Array.isArray(input.cases) && input.cases.length >= 1 && input.cases.length <= 300,
      'cases 应包含 1–300 项核对',
    );
    const ids = new Set();
    input.cases.forEach((c, i) => {
      const p = '第 ' + (i + 1) + ' 项';
      object(
        c,
        [
          'id',
          'kind',
          'subject',
          'question',
          'source',
          'heading',
          'quote',
          'validUntil',
          'value',
          'conditions',
          'forbidden',
          'before',
          'after',
        ],
        p,
      );
      field(c.id, p + ' 编号', 80);
      required(!ids.has(clean(c.id)), p + ' 编号重复');
      ids.add(clean(c.id));
      required(['draft', 'answer'].includes(c.kind), p + ' kind 只能是 draft 或 answer');
      group(c.subject, p + ' 主体');
      field(c.question, p + ' 采购问题', 1000);
      field(c.source, p + ' 依据出处', 2000);
      field(c.heading, p + ' 资料标题', 400, true);
      field(c.quote, p + ' 依据原句', 4000);
      if (c.validUntil !== undefined && c.validUntil !== '') date(c.validUntil, p + ' 有效期');
      group(c.value, p + ' 核对值');
      for (const k of ['conditions', 'forbidden']) {
        required(Array.isArray(c[k]) && c[k].length <= 16, p + ' ' + k + ' 应为 0–16 组数组');
        c[k].forEach((t) => group(t, p + ' ' + k));
      }
      sample(c.before, p + (c.kind === 'answer' ? ' 初测' : ' 初稿'), allowIncomplete);
      if (c.after !== undefined)
        sample(c.after, p + (c.kind === 'answer' ? ' 复测' : ' 改稿'), allowIncomplete);
    });
  }

  // 8天 must not match 18天 or 0.8天. ABC must not match ABC-Pro.
  function* find(s, t) {
    let at = -1;
    while ((at = s.indexOf(t, at + 1)) >= 0) {
      const prev = s[at - 1] || '',
        next = s[at + t.length] || '';
      if (
        /^[一二三四五六七八九十百千万两零〇]/.test(t) &&
        /[一二三四五六七八九十百千万两零〇]/.test(prev)
      )
        continue;
      if (/^\d/.test(t) && /[-−负]/.test(prev)) continue;
      if (/^\d/.test(t) && (/\d/.test(prev) || (prev === '.' && /\d/.test(s[at - 2])))) continue;
      if (/\d$/.test(t) && (/\d/.test(next) || (next === '.' && /\d/.test(s[at + t.length + 1]))))
        continue;
      if (/^[a-z]/.test(t) && /[a-z0-9_-]/.test(prev)) continue;
      if (/[a-z]/.test(t) && /\d$/.test(t) && /[a-z_+-]/.test(next)) continue;
      if (/[a-z]$/.test(t) && /[a-z0-9_+-]/.test(next)) continue;
      yield at;
    }
  }
  const contains = (s, t) => !find(s, t).next().done;
  const has = (s, group) => variants(group).some((t) => contains(s, t));
  const missing = (s, c) => c.conditions.filter((t) => !has(s, t));
  const forbidden = (s, c) => c.forbidden.filter((t) => has(s, t));

  // Compare only listed units. Unit conversion must be explicit in the rule.
  const families = [
    ['面/分钟', '页/分钟', '张/分钟', 'ppm', 'ipm'],
    ['页', '面'],
    ['°c', '摄氏度'],
    [
      '工作日',
      '自然日',
      '个工作日',
      '日历日',
      '小时',
      '分钟',
      '个月',
      '天',
      '周',
      '年',
      'h',
      'hrs',
      'days',
    ],
    ['元/件', '元/套', '万元', '元', '元/台', '元/个', '元/吨', '元/米', '美元', '元/片'],
    [
      '件',
      '台',
      '套',
      '个',
      '箱',
      '片',
      '只',
      '批',
      '支',
      '本',
      '册',
      '块',
      '枚',
      '根',
      '条',
      '辆',
      '批次',
      'pcs',
      '卷',
      '包',
      '张',
      '瓶',
    ],
    ['kg', '公斤', '千克', '吨', '克', 'g'],
    ['毫米', '厘米', '米', 'mm', 'cm', 'm'],
    ['%', '‰'],
  ];
  function quantity(t) {
    const m = t.match(/^(\d+(?:\.\d+)?)([^\d]+)$/u);
    return m ? { number: m[1], unit: m[2] } : null;
  }
  function checkNumbers(s, c) {
    const units = new Set();
    const allowed = variants(c.value);
    for (const v of allowed) {
      const q = quantity(v);
      if (q) for (const u of families.find((a) => a.includes(q.unit)) || [q.unit]) units.add(u);
    }
    const found = [],
      spots = [];
    if (units.size) {
      const list = [...units].sort((a, b) => b.length - a.length);
      for (const m of s.matchAll(/\d+(?:\.\d+)?/g)) {
        const rest = s.slice(m.index + m[0].length);
        const u = list.find(
          (u) => rest.startsWith(u) && !(/[a-z]$/.test(u) && /[a-z]/.test(rest[u.length] || '')),
        );
        if (u) {
          found.push(m[0] + u);
          spots.push(m.index);
        }
      }
    }
    return { found, spots, different: found.filter((v) => !allowed.includes(v)) };
  }
  function ambiguous(s) {
    return /(?:没有|没法|未曾|不属|难以|未能|未确认|未证实|未保证|未提供|未获|存疑|不确定|误解|不正确|不实|不保证|不承诺|无法|不能|并非|不是|不含|不适用|不一定|不支持|不可|不提供|不可以|不满足|不具备|不给|不保修|不允许|不享|不具|不免费|不符合|不受理|不给予|不采用|不建议|不要|不代表|不等于|未必|否认|尚未|网传|据说|听说|谣言|传言|不属实|不准确|错误|是否|能否|吗[?。]?$|[?]|反例|澄清|误传|未经|暂无|尚无|并不|非现货|不在库|不发货|不享受|不予|不包括|未承诺)/u.test(
      s,
    );
  }
  // Require manual interpretation if a nearby qualifier reverses applicability,
  // ordering or an inequality. Never take the mere presence of a term as assent.
  function reversed(s, c) {
    for (const group of [c.subject, c.value, ...c.conditions]) {
      for (const t of variants(group)) {
        if (
          t.length > 1 &&
          /[前后]$/.test(t) &&
          s.includes(t.slice(0, -1) + (t.endsWith('后') ? '前' : '后'))
        )
          return true;
        let i = -1;
        while ((i = s.indexOf(t, i + 1)) !== -1) {
          const left = s.slice(Math.max(0, i - 6), i),
            right = s.slice(i + t.length, i + t.length + 5);
          if (
            /(?:非|未|不|没|无|免|无需|不再|无须|尚无|未满|不足|不到|除去|排除|除了|免于|无需等|未达到|低于|超过|大于|小于|少于|高于|低过|不满|[<>≤≥])$/.test(
              left,
            ) &&
            !/(?:不低于|不高于|不超过|不少于|不小于|不大于)$/.test(left)
          )
            return true;
          if (/^(?:以外|之外|除外|不算|之前|以前|前即可|前就|前最快|前可|前发|并非)/.test(right))
            return true;
          if (
            /^\d/.test(t) &&
            /^(?:以上|以下|以内|之内|起步|起价)/.test(right) &&
            !clean(c.quote).includes(t + right.slice(0, 2))
          )
            return true;
        }
      }
    }
    return /无需|无须|不再|未含|未达|免审核|还没|不局限|不要求|不需要|不必|不属于|不受限|并未|并无/.test(
      s,
    );
  }
  function multiScope(s) {
    return /(?:同行|竞品|对方|另外一家|其他供应商|另一家|其中一|两家|二者|前者|后者|另一款|两款|另有一家|其他厂家|别家|对手|其他品牌|相比|而非|但(?:是)?|然而|相反|除外|另一个|限定于|对比|相较|分别|甲方|乙方|其他厂|他家|只有部分|并且仅|[0-9](?:[~～—-]|到|至)\d)/u.test(
      s,
    );
  }
  function evidence(c, date) {
    if (c.validUntil && date > c.validUntil) return '依据在本次采样时已经过期，请重新确认。';
    if (unknown(c.source) || /^(?:待补|待核|未核实|缺失|待确认)/.test(c.source.trim()))
      return '没有可定位的依据，请补充文档版本或原文地址。';
    const lines = split(c.quote);
    const valid =
      lines.length === 1 &&
      lines.every((line) => {
        const s = clean(line);
        return (
          (has(s, c.subject) || has(clean(c.heading || ''), c.subject)) &&
          has(s, c.value) &&
          !missing(s, c).length &&
          !forbidden(s, c).length &&
          !ambiguous(s) &&
          !reversed(s, c) &&
          !multiScope(s) &&
          !checkNumbers(s, c).different.length &&
          checkNumbers(s, c).found.length <= 1
        );
      });
    if (!valid)
      return '请提供一条原句，保留核对值及所有必备条件。主体可在依据原句或资料标题中。多句、冲突或否定需人工确认。';
    return '';
  }
  function locator(s) {
    s = s.trim();
    if (!/^https?:/i.test(s)) return s;
    try {
      const u = new URL(s);
      if (u.username || u.password) return null;
      u.hash = '';
      return u.href;
    } catch {
      return null;
    }
  }
  function citation(c, sample, blocked) {
    if (c.kind === 'draft') return 'not_applicable';
    if (!sample.citation?.trim()) return 'none';
    const key = locator(c.source);
    if (!key || key !== locator(sample.citation)) return 'other';
    if (!sample.excerpt?.trim()) return 'link_only';
    if (blocked) return 'partial';
    // A locator alone cannot establish support. Match the entire atomic evidence sentence.
    const quote = clean(c.quote).replace(/[。!?;]+$/u, '');
    const hit = split(sample.excerpt).some((sentence) => {
      const s = clean(sentence).replace(/[。!?;]+$/u, '');
      return (
        quote === s &&
        has(s, c.value) &&
        !missing(s, c).length &&
        !forbidden(s, c).length &&
        !ambiguous(s)
      );
    });
    return hit ? 'matched' : 'partial';
  }

  function inspect(c, sample) {
    const findings = [],
      sentences = [];
    const blocked = evidence(c, sample.date);
    const add = (code, message, sentence = '') => findings.push({ code, message, sentence });
    let review = false,
      risk = false;
    if (blocked) add('EVIDENCE', blocked, c.quote);
    for (const sentence of split(sample.text)) {
      const s = clean(sentence.replace(LINK, ''));
      const match = has(s, c.value);
      const subject = has(s, c.subject);
      const bad = forbidden(s, c);
      const numbers = checkNumbers(s, c);
      const gaps = missing(s, c);
      const signal = gaps.length < c.conditions.length;
      if (!match && !numbers.found.length && bad.length && !subject) {
        review = true;
        sentences.push(sentence);
        add('SUBJECT', '其他句子出现冲突词，请确认是否也指向该承诺。', sentence);
        continue;
      }
      if (!match && !numbers.found.length && !(subject && bad.length)) continue;
      if (!match && !subject && !signal && !bad.length) continue;
      sentences.push(sentence);
      // A second supplier introduced after a comma can own the quantity.
      const otherParty = s
        .split(/[,：:]/)
        .some(
          (part) =>
            !has(part, c.subject) &&
            /^[\p{Script=Han}A-Za-z]{2,8}(?:机电|实业|器材|仪表|科技|集团|公司|商行|工厂|纸业|包装|印务)/u.test(
              part,
            ),
        );
      const context = ambiguous(s) || reversed(s, c) || otherParty;
      if (!subject || context || multiScope(s) || numbers.found.length > 1) {
        review = true;
        if (!subject) add('SUBJECT', '本句没有明示核对主体，请核对归属。', sentence);
        if (context) add('CONTEXT', '可能涉及否定、条件反转、引述或疑问，需阅读上下文。', sentence);
        if (multiScope(s) || numbers.found.length > 1)
          add('SCOPE', '含范围、对比或多组数值，需逐项拆分。', sentence);
        continue;
      }
      if (!match && numbers.found.length && !numbers.different.length) {
        review = true;
        add('UNIT', '数值的边界或符号不同，请核对正负号和单位。', sentence);
      }
      if (!match && numbers.different.length) {
        if (!signal && !bad.length && c.conditions.length) {
          review = true;
          add('UNIT', '出现同类单位的其他数值，请确认是否为同一指标。', sentence);
          continue;
        }
        risk = true;
        add(
          'VALUE',
          '核对值应为「' +
            primary(c.value) +
            '」，本句出现「' +
            numbers.different.join('、') +
            '」。',
          sentence,
        );
      }
      if (bad.length) {
        risk = true;
        add(
          'FORBIDDEN',
          '出现冲突词「' +
            bad.flatMap((group) => variants(group).filter((t) => contains(s, t))).join('、') +
            '」。',
          sentence,
        );
      }
      if (match && gaps.length) {
        risk = true;
        add('MISSING', '本句缺少「' + gaps.map(primary).join('、') + '」。', sentence);
      }
      if (match && numbers.different.length) {
        review = true;
        add('UNIT', '计量单位或计价口径不同，请复核。', sentence);
      }
    }
    const status = blocked
      ? 'review'
      : risk
        ? 'risk'
        : review
          ? 'review'
          : sentences.length
            ? 'aligned'
            : 'absent';
    if (status === 'absent') add('ABSENT', '未识别到目标承诺，不能据此认定已修复。');
    return { status, citation: citation(c, sample, blocked), findings, sentences };
  }
  function compare(c, a, b) {
    const reasons = [];
    if (!b) return { state: 'single', reasons };
    const names = { channel: '入口', model: '模型或版本', mode: '联网模式', region: '地区' };
    for (const k of c.kind === 'answer' ? Object.keys(names) : ['channel']) {
      const x = c.before[k],
        y = c.after[k];
      if (unknown(x) || unknown(y)) reasons.push(names[k] + '未记录或未知');
      else if (x.trim() !== y.trim()) reasons.push(names[k] + '不同');
    }
    if (c.after.date < c.before.date) reasons.push('复测早于初测');
    if ([a, b].some((t) => t.findings.some((f) => f.code === 'EVIDENCE')))
      reasons.push('依据不足或过期');
    let state = 'changed';
    if (reasons.length) state = 'incomparable';
    else if (a.status === b.status) state = 'unchanged';
    else if (b.status === 'absent') state = 'lost';
    else if (a.status === 'risk' && b.status === 'aligned') state = 'improved';
    else if (a.status === 'aligned' && b.status === 'risk') state = 'regressed';
    return { state, reasons };
  }
  function audit(input) {
    validate(input);
    const summary = {
      total: input.cases.length,
      aligned: 0,
      risk: 0,
      review: 0,
      absent: 0,
      paired: 0,
      comparable: 0,
      improved: 0,
      regressed: 0,
    };
    const results = input.cases.map((c) => {
      const before = inspect(c, c.before);
      const after = c.after ? inspect(c, c.after) : null;
      const comparison = compare(c, before, after);
      if (after) {
        summary.paired++;
        if (comparison.state !== 'incomparable') summary.comparable++;
        if (['improved', 'regressed'].includes(comparison.state)) summary[comparison.state]++;
      }
      const latest = after || before;
      summary[latest.status]++;
      const suggestion =
        latest.status === 'review'
          ? '暂缓给出承诺。核实主体、条件、原始凭证与有效期后再表述。'
          : latest.status === 'absent'
            ? '核实本题是否需要作答。未识别到目标承诺，保留本次样本。'
            : latest.status === 'risk'
              ? '撤回超出依据的表述。对照原句恢复条件，确认可公开范围后再改写。'
              : '保留同一句中的适用条件，发布前复核来源、主体和时效。';
      return { id: c.id, before, after, comparison, suggestion };
    });
    return { version: 1, summary, results };
  }

  // Normalised text with the source range of every remaining character.
  function project(raw) {
    const links = [...raw.matchAll(LINK)].map((m) => [m.index, m.index + m[0].length]);
    let list = [],
      at = 0;
    for (const ch of raw) {
      const start = at;
      at += ch.length;
      if (links.some(([a, b]) => start >= a && start < b)) continue;
      for (const unit of ch.normalize('NFKC').toLowerCase().split('')) list.push([unit, start, at]);
    }
    const text = () => list.map((x) => x[0]).join('');
    const drop = (pattern, range) => {
      const gone = new Set();
      for (const m of text().matchAll(pattern)) {
        const [from, to] = range(m);
        for (let i = from; i < to; i++) gone.add(i);
      }
      list = list.filter((_, i) => !gone.has(i));
    };
    drop(/(\d),(?=\d{3}(?!\d))/g, (m) => [m.index + 1, m.index + 2]);
    drop(/[\s\u200B-\u200D\uFEFF]/gu, (m) => [m.index, m.index + m[0].length]);
    drop(/(?<![a-z\d.])\d+\.\d+(?=[\u4e00-\u9fff%°])/g, (m) => {
      const end = m.index + m[0].length;
      return [end - (/\.?0+$/.exec(m[0])?.[0].length || 0), end];
    });
    // Rare combining sequences may not map one to one. Report no positions then.
    return text() === clean(raw.replace(LINK, '')) ? list : null;
  }

  // Shows which registered words literally occur, and where. It explains a verdict
  // and never decides one. Incomplete rules are accepted so an editor can preview.
  function trace(c, text) {
    const terms = (group) => (group ? variants(group).filter(Boolean) : []);
    const words = (s, group) => terms(group).filter((t) => contains(s, t));
    const roles = [
      ['subject', [c.subject]],
      ['value', [c.value]],
      ['condition', c.conditions || []],
      ['forbidden', c.forbidden || []],
    ];
    let cursor = 0;
    return split(text).map((sentence) => {
      const start = text.indexOf(sentence, cursor);
      cursor = start + sentence.length;
      const s = clean(sentence.replace(LINK, ''));
      const numbers = checkNumbers(s, { value: c.value || '' });
      const map = project(sentence);
      const marks = [];
      const mark = (role, from, size) =>
        map && marks.push({ role, start: start + map[from][1], end: start + map[from + size - 1][2] });
      for (const [role, groups] of roles)
        for (const group of groups)
          for (const t of terms(group)) for (const at of find(s, t)) mark(role, at, t.length);
      numbers.found.forEach((v, i) => {
        if (numbers.different.includes(v)) mark('different', numbers.spots[i], v.length);
      });
      return {
        sentence,
        start,
        end: cursor,
        subject: words(s, c.subject).length > 0,
        value: words(s, c.value).length > 0,
        different: numbers.different,
        conditions: (c.conditions || []).map((t) => words(s, t).length > 0),
        forbidden: (c.forbidden || []).map((t) => words(s, t)),
        marks,
      };
    });
  }
  return Object.freeze({ audit, validate, trace });
});
