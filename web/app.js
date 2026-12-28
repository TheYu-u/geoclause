'use strict';
(() => {
  const $ = (id) => document.getElementById(id);
  const escape = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
    );
  const copy = (o) => JSON.parse(JSON.stringify(o));
  const today = () => {
    const d = new Date();
    return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };
  const status = { ...GeoReport.statuses, incomplete: '待填写' };
  const cite = GeoReport.citations;
  const citeHelp = {
    matched: '出处与登记的依据一致，引文也吻合。回答仍可能曲解原文。',
    partial: '抄录的引文与核准原话对不上。请回到来源，核对完整原句。',
    link_only: '只有出处。请打开来源，抄下实际看到的原句。',
    none: '回答没有给出引用时，保留空白即可，不要代填。',
    other: '回答引用的不是登记的依据。请确认那个来源是否适用。',
  };
  const shift = {
    improved: '文字改善',
    lost: '承诺消失',
    incomparable: '不可比',
    regressed: '新增风险',
    unchanged: '判定未变',
    changed: '判定有变化',
  };
  const names = (c) =>
    c.kind === 'answer'
      ? { before: '初测', after: '复测', text: 'AI 回答原文', channel: '平台与入口' }
      : { before: '初稿', after: '改稿', text: '待审文案', channel: '发布位置' };
  const alternatives = (group) => group.split(/[|｜]/).map((t) => t.trim());
  const tag = (s) => `<span class="tag ${s}">${status[s]}</span>`;

  let input = copy(EXAMPLE),
    example = true,
    selected = 0,
    dirty = false,
    savedOnce = false,
    filter = 'all',
    editing,
    formStart = '';
  let states = [];
  const current = () => input.cases[selected];

  /* Messages and confirmations */
  let toastTimer;
  function notify(message, action) {
    $('toastText').textContent = message;
    $('toastAction').hidden = !action;
    if (action) {
      $('toastAction').textContent = action.label;
      $('toastAction').onclick = () => {
        $('toast').hidden = true;
        action.run();
      };
    }
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($('toast').hidden = true), action ? 9000 : 4500);
  }
  function ask(title, body, choices) {
    $('confirmTitle').textContent = title;
    $('confirmBody').textContent = body;
    $('confirmActions').replaceChildren(
      ...choices.map(({ label, primary, run }) => {
        const b = document.createElement('button');
        b.textContent = label;
        if (primary) b.className = 'primary';
        b.onclick = () => {
          $('confirm').close();
          run?.();
        };
        return b;
      }),
    );
    $('confirm').showModal();
  }
  function replace(fn) {
    if (!dirty) return fn();
    ask('当前项目还没保存', '继续后，未保存的内容会丢失。', [
      { label: '取消' },
      { label: '不保存，继续', run: fn },
      { label: '先保存再继续', primary: true, run: () => save() && fn() },
    ]);
  }

  /* Evaluation. A draft verdict is shown as soon as there is text to check. */
  function gaps(sample, c) {
    const list = [];
    if (!sample.text?.trim()) list.push(names(c).text);
    if (!sample.channel?.trim()) list.push(names(c).channel);
    if (!sample.date) list.push('记录日期');
    if (sample.excerpt?.trim() && !sample.citation?.trim()) list.push('引用出处');
    return list;
  }
  const complete = (c) => !gaps(c.before, c).length && !(c.after && gaps(c.after, c).length);
  function preview(c) {
    const fill = (s) => {
      const t = { ...s, channel: s.channel?.trim() ? s.channel : '未填写', date: s.date || today() };
      if (!t.citation?.trim()) delete t.excerpt;
      return t;
    };
    const ready = (s) => s && s.text?.trim();
    const run = (before, after) => {
      const item = { ...c, before: fill(before) };
      if (after) item.after = fill(after);
      else delete item.after;
      return GeoClause.audit({ version: 1, cases: [item] }).results[0];
    };
    try {
      if (ready(c.before)) return run(c.before, ready(c.after) ? c.after : null);
      if (ready(c.after)) return { before: null, after: run(c.after).before, comparison: null };
      return { before: null, after: null, comparison: null };
    } catch (e) {
      return { before: null, after: null, comparison: null, error: e.message };
    }
  }
  function stateOf(c) {
    if (!complete(c)) return 'incomplete';
    const r = preview(c);
    return (r.after || r.before)?.status || 'incomplete';
  }

  /* Left rail */
  function drawState() {
    $('state').textContent = example
      ? dirty
        ? '示例已改动'
        : '虚构示例'
      : dirty
        ? '有未保存的更改'
        : savedOnce
          ? '已保存'
          : '';
    $('state').className = dirty && !example ? 'unsaved' : '';
    $('intro').hidden = !example;
    $('reset').hidden = example;
    $('report').className = example ? '' : 'primary';
  }
  const railOrder = ['risk', 'review', 'absent', 'incomplete', 'aligned'];
  function drawList() {
    const n = input.cases.length;
    const count = (s) => states.filter((t) => t === s).length;
    if (filter !== 'all' && !count(filter)) filter = 'all';
    $('filters').innerHTML = [['all', '全部', n], ...railOrder.map((s) => [s, status[s], count(s)])]
      .filter(([k, , v]) => k === 'all' || v)
      .map(
        ([k, label, v]) =>
          `<button class="chip ${k}" data-filter="${k}" aria-pressed="${k === filter}">${label}<b>${v}</b></button>`,
      )
      .join('');
    $('search').hidden = n < 8;
    const q = n < 8 ? '' : $('search').value.trim().toLowerCase();
    const top = $('cases').scrollTop;
    $('cases').innerHTML =
      input.cases
        .map((c, i) => {
          if (filter !== 'all' && states[i] !== filter) return '';
          if (q && !(c.id + c.question + c.subject).toLowerCase().includes(q)) return '';
          const kind = (c.kind === 'answer' ? 'AI 回答' : '文案') + (c.after ? ' · 有' + names(c).after : '');
          return `<button class="item" data-index="${i}" aria-current="${i === selected}"><span class="line"><span><span class="qid">${escape(c.id)}</span> ${kind}</span>${tag(states[i])}</span><span class="clip">${escape(c.question)}</span></button>`;
        })
        .join('') || '<p class="muted">没有符合的核对项。</p>';
    $('cases').scrollTop = top;
    $('railNow').innerHTML =
      `<span class="qid">${escape(current().id)}</span> ${selected + 1} / ${n}${tag(states[selected])}`;
    $('add').disabled = $('copycase').disabled = n >= 300;
    $('remove').disabled = n <= 1;
  }
  function select(i, focus) {
    selected = i;
    render();
    const item = $('cases').querySelector('[aria-current=true]');
    item?.scrollIntoView({ block: 'nearest' });
    if (focus) item?.focus();
  }

  /* Comparison sheet */
  const rank = { subject: 1, condition: 2, value: 3, different: 4, forbidden: 5 };
  function paint(text, marks) {
    const layer = new Array(text.length).fill('');
    for (const m of marks)
      for (let i = m.start; i < m.end; i++) if (!layer[i] || rank[m.role] > rank[layer[i]]) layer[i] = m.role;
    let html = '';
    for (let i = 0; i < text.length;) {
      let j = i + 1;
      while (j < text.length && layer[j] === layer[i]) j++;
      const part = escape(text.slice(i, j));
      html += layer[i] ? `<mark class="${layer[i]}">${part}</mark>` : part;
      i = j;
    }
    return html;
  }
  // Highlight only sentences that the engine tied to this promise, if there are any.
  function relevant(c, text, result) {
    const all = GeoClause.trace(c, text || '');
    const own = result ? all.filter((t) => result.sentences.includes(t.sentence)) : [];
    return { all, own };
  }
  function drawMirror(side, found) {
    const c = current(),
      text = c[side].text || '';
    const { all, own } = found || relevant(c, text);
    const mirror = $('texts').querySelector(`[data-mirror=${side}]`);
    // A trailing newline needs one more character to take up a line.
    if (mirror) mirror.innerHTML = paint(text, (own.length ? own : all).flatMap((t) => t.marks)) + '\n';
  }
  function drawSheet() {
    const c = current(),
      n = names(c),
      pair = Boolean(c.after);
    $('sheet').classList.toggle('three', pair);
    $('label').textContent = `${c.id} · ${c.kind === 'answer' ? 'AI 搜索回答' : '自有文案'}`;
    $('question').textContent = c.question;
    const quoteMarks = GeoClause.trace(c, c.quote).flatMap((t) => t.marks);
    const cell = (side) => `<div class="cell sample">
        <div class="cellHead"><h2>${n[side]}</h2><span data-tag="${side}"></span>
        ${side === 'after' ? `<button class="plain" data-do="drop">移除</button>` : pair ? '' : `<button class="plain" data-do="again">＋ 添加${n.after}</button>`}</div>
        <div class="writer"><div class="mirror" data-mirror="${side}" aria-hidden="true"></div><textarea data-side="${side}" data-key="text" maxlength="16000" spellcheck="false" aria-label="${n[side]}，${n.text}" placeholder="原样粘贴，保留标点和上下文">${escape(c[side].text)}</textarea></div>
      </div>`;
    $('texts').innerHTML =
      `<div class="cell source"><div class="cellHead"><h2>核准原话</h2></div>
        <blockquote>${paint(c.quote, quoteMarks)}</blockquote>
        <p class="muted">${escape([c.heading, c.source].filter(Boolean).join(' · '))}${c.validUntil ? `<br>有效期至 ${escape(c.validUntil)}` : ''}</p></div>` +
      cell('before') +
      (pair ? cell('after') : '');
    const known = (k) => [
      ...new Set(input.cases.flatMap((t) => [t.before[k], t.after?.[k]]).filter((v) => v?.trim())),
    ];
    const lists = ['channel', 'model', 'mode', 'region']
      .map(
        (k) =>
          `<datalist id="list-${k}">${known(k)
            .map((v) => `<option value="${escape(v)}">`)
            .join('')}</datalist>`,
      )
      .join('');
    const fields = (side) => {
      const a = c[side],
        ai = c.kind === 'answer';
      const field = (k, title, placeholder = '', type = 'text') =>
        `<label>${title}<input data-side="${side}" data-key="${k}" type="${type}" value="${escape(a[k])}" maxlength="${k === 'citation' ? 2000 : 120}" placeholder="${escape(placeholder)}"${['channel', 'model', 'mode', 'region'].includes(k) ? ` list="list-${k}"` : ''}></label>`;
      const area = (k, title, placeholder) =>
        `<label>${title}<textarea data-side="${side}" data-key="${k}" maxlength="${k === 'note' ? 2000 : 4000}" rows="2" placeholder="${escape(placeholder)}">${escape(a[k])}</textarea></label>`;
      const open = !a.channel?.trim() || !a.date || (ai && !(a.model && a.mode && a.region));
      return `<div class="cell"><h3 class="only-narrow">${n[side]}</h3><div data-findings="${side}"></div>
        <details ${open ? 'open' : ''}><summary>${ai ? '采样条件' : '稿件信息'}<span data-meta="${side}"></span></summary>
        ${ai && side === 'after' ? '<p class="muted">按这次实际情况填写。与初测不同会标为不可比。</p>' : ''}
        <div class="pair">${field('channel', n.channel, ai ? '元宝 App' : '产品页')}${field('date', '记录日期', '', 'date')}</div>
        ${ai ? `${field('model', '模型及版本', '平台没显示就填 未知')}<div class="pair">${field('mode', '检索模式', '联网')}${field('region', '地区', '江苏')}</div>` : ''}</details>
        ${
          ai
            ? `<details><summary>回答附带的引用<span data-cite="${side}"></span></summary>
        <p class="muted" data-citehelp="${side}"></p>
        ${field('citation', '实际引用的网址或编号', '没有引用就留空')}${area('excerpt', '打开来源后看到的原句', '只抄实际见到的文字')}</details>`
            : ''
        }
        <details ${a.note ? 'open' : ''}><summary>人工复核备注<span data-note="${side}"></span></summary>${area('note', '判断和依据', '会写进报告，不改变规则判定')}</details></div>`;
    };
    $('details').innerHTML =
      `<div class="cell"><h3>下一步</h3><div id="next"></div></div>` +
      fields('before') +
      (pair ? fields('after') : '') +
      lists;
    drawResults();
  }

  const unclear = ['CONTEXT', 'SCOPE', 'SUBJECT', 'UNIT'];
  // One matrix cell. `soft` sentences contain the words, but their meaning needs a person.
  function facts(c, side, result) {
    if (!result) return null;
    const { own, all } = relevant(c, c[side].text, result);
    if (!own.length) return { own, all };
    const soft = own.every((t) =>
      result.findings.some((f) => f.sentence === t.sentence && unclear.includes(f.code)),
    );
    const cell = (test, bad) => {
      const hit = own.filter(test).length;
      if (hit === own.length) return soft ? ['ask', '出现了，待判断'] : ['ok', '保留'];
      if (hit) return ['part', `${own.length} 句里 ${own.length - hit} 句没有`];
      return [soft ? 'ask' : 'bad', bad];
    };
    const changed = [...new Set(own.flatMap((t) => t.different))];
    const value = cell((t) => t.value, '没有出现');
    return {
      own,
      all,
      soft,
      changed,
      subject: cell((t) => t.subject, '没有写明'),
      value: changed.length ? [soft ? 'ask' : 'bad', '写成 ' + changed.join('、')] : value,
      conditions: c.conditions.map((_, i) => cell((t) => t.conditions[i], '漏掉')),
      forbidden: c.forbidden.map((_, i) => {
        const words = [...new Set(own.flatMap((t) => t.forbidden[i]))];
        return words.length
          ? [soft ? 'ask' : 'bad', '出现「' + words.join('」「') + '」' + (soft ? '，待判断' : '')]
          : ['calm', '没有出现'];
      }),
    };
  }
  const icon = { ok: '✓', bad: '✕', part: '！', ask: '？', calm: '–', none: '' };
  function drawMatrix(c, cells) {
    const sides = c.after ? ['before', 'after'] : ['before'];
    const n = names(c);
    const show = (value) => {
      const [kind, text] = value || ['none', '—'];
      return `<td class="${kind}"><i aria-hidden="true">${icon[kind]}</i>${escape(text)}</td>`;
    };
    const row = (role, title, group, pick) => {
      const [first, ...rest] = alternatives(group);
      return `<tr><th scope="row"><span class="role ${role}">${title}</span><span class="term">${escape(first)}${rest.length ? `<small>或 ${escape(rest.join('、'))}</small>` : ''}</span></th>${sides.map((s) => show(cells[s]?.own.length ? pick(cells[s]) : null)).join('')}</tr>`;
    };
    $('matrix').innerHTML =
      `<table><colgroup><col class="ruleCol">${sides.map(() => '<col>').join('')}</colgroup><thead><tr><th scope="col">规则</th>${sides.map((s) => `<th scope="col">${n[s]}</th>`).join('')}</tr></thead><tbody>${row('subject', '主体', c.subject, (f) => f.subject)}${row('value', '核对值', c.value, (f) => f.value)}${c.conditions.map((t, i) => row('condition', '条件', t, (f) => f.conditions[i])).join('')}${c.forbidden.map((t, i) => row('forbidden', '冲突', t, (f) => f.forbidden[i])).join('')}</tbody></table>`;
  }
  // The engine does not read Chinese numerals or unlisted units. Say so when it is the likely cause.
  function nearMiss(c, f) {
    const need = Math.max(1, Math.ceil(c.conditions.length / 2));
    const hit = f?.all?.find((t) => t.subject && !t.value && t.conditions.filter(Boolean).length >= need);
    return hit
      ? `有一句提到了主体和 ${hit.conditions.filter(Boolean).length} 个条件，但没找到「${alternatives(c.value)[0]}」。数值可能被改掉，或用了汉字数字、别的单位。请人工看这一句。`
      : '';
  }
  function sentenceFor(c, result, f) {
    if (result.status === 'aligned') return '主体、核对值和全部条件都在同一句里。';
    if (result.status === 'absent')
      return nearMiss(c, f) || '没找到目标承诺。这不代表已经改对，请检查同义写法和单位。';
    if (result.findings.some((x) => x.code === 'EVIDENCE')) return '核准原话或规则有问题，先处理依据。';
    if (result.status === 'review') {
      const why = {
        CONTEXT: '可能含否定、疑问、引述或条件反转',
        SCOPE: '含对比、区间或多组数值',
        SUBJECT: '没有写明指的是哪个主体',
        UNIT: f.changed.length ? `出现 ${f.changed.join('、')}，看不出是不是同一指标` : '数值的符号或单位对不上',
      };
      const codes = new Set(result.findings.map((x) => x.code));
      const reasons = unclear.filter((k) => codes.has(k)).map((k) => why[k]);
      return `${reasons.join('；') || '规则无法确定含义'}。需要人工判断。`;
    }
    const parts = [];
    const lost = c.conditions.filter((_, i) => ['bad', 'part', 'ask'].includes(f.conditions[i][0]));
    const listed = result.findings.some((x) => x.code === 'MISSING');
    if (f.changed.length) parts.push(`把 ${alternatives(c.value)[0]} 写成了 ${f.changed.join('、')}`);
    if (listed && lost.length) parts.push(`漏了${lost.map((t) => alternatives(t)[0]).join('、')}`);
    const words = [...new Set(f.own.flatMap((t) => t.forbidden.flat()))];
    if (words.length) parts.push(`出现冲突说法「${words.join('」「')}」`);
    return parts.join('，') + '。';
  }
  function comparisonNote(c, cmp) {
    const n = names(c);
    if (cmp.reasons.length)
      return (
        cmp.reasons
          .map((r) =>
            c.kind === 'draft'
              ? r.replace('初测', '初稿').replace('复测', '改稿').replace('入口', '发布位置')
              : r,
          )
          .join('，') + '。这组不计改善。'
      );
    if (cmp.state === 'lost') return `${n.after}里没找到原承诺，不能算改好。`;
    return c.kind === 'answer' ? '只比较两次回答的文字。' : '只比较两版稿件，不代表 AI 搜索效果。';
  }
  function drawResults() {
    const c = current(),
      n = names(c),
      r = preview(c);
    const sides = c.after ? ['before', 'after'] : ['before'];
    const cells = {};
    for (const side of sides) {
      const res = r[side],
        a = c[side],
        missing = gaps(a, c);
      cells[side] = facts(c, side, res);
      drawMirror(side, cells[side]);
      $('texts').querySelector(`[data-tag=${side}]`).innerHTML = res ? tag(res.status) : '';
      const notes = (res?.findings || []).filter(
        (f) =>
          f.code !== 'ABSENT' &&
          (unclear.includes(f.code) || f.code === 'EVIDENCE' || cells[side].own.length > 1),
      );
      const shown = notes.slice(0, 6);
      $('details').querySelector(`[data-findings=${side}]`).innerHTML =
        (missing.length && res
          ? `<p class="todo">还要补${escape(missing.join('、'))}，才能计入报告。</p>`
          : '') +
        shown
          .map(
            (f) =>
              `<p class="finding ${f.code === 'EVIDENCE' || unclear.includes(f.code) ? 'review' : 'risk'}">${escape(f.message)}${f.sentence && f.code !== 'EVIDENCE' && cells[side].own.length > 1 ? `<q>${escape(f.sentence)}</q>` : ''}</p>`,
          )
          .join('') +
        (notes.length > shown.length
          ? `<p class="muted">另有 ${notes.length - shown.length} 条，见导出报告。</p>`
          : '');
      const put = (name, text) => {
        const el = $('details').querySelector(`[data-${name}=${side}]`);
        if (el) el.textContent = text;
      };
      put(
        'meta',
        [a.channel, a.date, ...(c.kind === 'answer' ? [a.model, a.mode, a.region] : [])]
          .filter(Boolean)
          .join(' · ') || '待填写',
      );
      put('cite', res ? cite[res.citation] : a.citation ? '已填写' : cite.none);
      put('citehelp', citeHelp[res?.citation || 'none']);
      put('note', a.note?.trim() ? '已填写' : '');
    }
    drawMatrix(c, cells);
    drawVerdict(c, n, r, cells);
    drawNext(c, n, r);
  }
  function drawVerdict(c, n, r, cells) {
    const side = r.after ? 'after' : 'before';
    const latest = r[side];
    let html;
    if (r.error) html = `<p>${escape(r.error)}</p>`;
    else if (!latest) html = `<p>粘贴${n.text}后，立即显示判定。</p>`;
    else {
      const cmp = r.comparison;
      const paired = r.before && r.after;
      html = `<p class="says ${latest.status}"><b>${status[latest.status]}</b><span>${escape(sentenceFor(c, latest, cells[side]))}</span></p>`;
      if (paired && cmp)
        html += `<p class="change ${cmp.state}"><b>${shift[cmp.state]}</b><span>${n.before}${status[r.before.status]}，${n.after}${status[r.after.status]}。${escape(comparisonNote(c, cmp))}</span></p>`;
    }
    // Rewriting identical text would make screen readers repeat it on every keystroke.
    if ($('verdict').dataset.html !== html) {
      $('verdict').dataset.html = html;
      $('verdict').innerHTML = html;
    }
  }
  function drawNext(c, n, r) {
    const latest = r.after || r.before;
    const ai = c.kind === 'answer';
    const s = latest?.status;
    const bad = latest?.findings.some((f) => f.code === 'EVIDENCE');
    const lead = !s
      ? '先粘贴一段待核对的文字。'
      : bad
        ? '回到规则，检查原句、出处和有效期。规则修好前，每个样本都会转人工。'
        : s === 'risk'
          ? ai
            ? '保留这句错误原文。修订自己的公开资料后，用同一个问题重测。'
            : '对照原话补回条件，去掉冲突说法，再请业务负责人确认。'
          : s === 'review'
            ? '人工读一遍上下文，把判断写进复核备注。确认前先别对外承诺。'
            : s === 'absent'
              ? '保留这次结果。若只是换了写法，把等价写法补进规则。'
              : '发布前再核对主体归属、资料时效和没写进规则的限制。';
    const buttons = [];
    if (bad || s === 'absent') buttons.push(['edit', '编辑规则', bad]);
    if (!c.after && s && s !== 'aligned')
      buttons.push(
        ai ? ['again', '添加复测', false] : ['rewrite', '用原话起草改稿', s === 'risk'],
      );
    if (s) buttons.push(['brief', '复制核对结论', false]);
    const html =
      `<p>${lead}</p><div class="actions">` +
      buttons
        .map(([k, label, main]) => `<button data-do="${k}"${main ? ' class="primary"' : ''}>${label}</button>`)
        .join('') +
      '</div>';
    // Keep the buttons in place while typing so a click or focus is not lost.
    if ($('next').dataset.html !== html) {
      $('next').dataset.html = html;
      $('next').innerHTML = html;
    }
  }
  function brief(c) {
    const n = names(c),
      r = preview(c);
    const lines = [
      c.question,
      `核准原话：${c.quote}（${[c.heading, c.source].filter(Boolean).join(' · ')}）`,
    ];
    for (const side of ['before', 'after']) {
      if (!r[side]) continue;
      const a = c[side];
      const where = [a.channel, a.date, ...(c.kind === 'answer' ? [a.model, a.mode, a.region] : [])];
      lines.push(
        '',
        `${n[side]}（${where.filter(Boolean).join(' · ') || '采样信息待填'}）：${a.text.trim()}`,
        `判定：${status[r[side].status]}。${sentenceFor(c, r[side], facts(c, side, r[side]))}`,
      );
      if (c.kind === 'answer') lines.push(`引用：${cite[r[side].citation]}`);
      if (a.note?.trim()) lines.push(`人工备注：${a.note.trim()}`);
    }
    if (r.before && r.after && r.comparison)
      lines.push('', `前后对比：${shift[r.comparison.state]}。${comparisonNote(c, r.comparison)}`);
    lines.push('', '由 GeoClause 按登记规则核对文字，未联网核实来源。');
    return lines.join('\n');
  }
  async function toClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = document.createElement('textarea');
      t.value = text;
      document.body.append(t);
      t.select();
      const ok = document.execCommand('copy');
      t.remove();
      if (!ok) return notify('浏览器没有允许复制。');
    }
    notify('已复制，含原文。发送前请脱敏。');
  }
  function render() {
    states = input.cases.map(stateOf);
    drawState();
    drawList();
    drawSheet();
  }
  function touch() {
    dirty = true;
    drawState();
  }
  function use(data, demo = false) {
    GeoClause.validate(data, { allowIncomplete: true });
    input = data;
    example = demo;
    dirty = false;
    savedOnce = !demo;
    selected = 0;
    filter = 'all';
    $('search').value = '';
    render();
  }

  /* Rule editor */
  const form = $('ruleForm');
  const listNames = ['conditions', 'forbidden'];
  const plainFields = ['question', 'source', 'heading', 'quote', 'value', 'subject', 'validUntil'];
  // Chinese IMEs produce a full-width bar. Store the documented separator.
  const tidy = (s) =>
    s
      .replace(/｜/g, '|')
      .split('|')
      .map((t) => t.trim())
      .join('|')
      .replace(/^\|+|\|+$/g, '');
  const rows = (k) => [...$(k).querySelectorAll('input')];
  function addRow(k, value = '', focus = false) {
    if (rows(k).length >= 16) return notify('每题最多 16 条。');
    const div = document.createElement('div');
    div.className = 'termRow';
    div.innerHTML = `<input maxlength="160" aria-label="${k === 'conditions' ? '条件' : '冲突说法'}" placeholder="${k === 'conditions' ? '现货|在库品' : '到货|送达'}"><span class="hit"></span><button type="button" class="plain" aria-label="移除这一条">×</button>`;
    const field = div.querySelector('input');
    field.value = value;
    $(k).append(div);
    if (focus) field.focus();
  }
  function readRule() {
    const f = form.elements;
    const c = { kind: f.kind.value };
    for (const k of plainFields) c[k] = f[k].value.trim();
    c.subject = tidy(c.subject);
    c.value = tidy(c.value);
    for (const k of listNames)
      c[k] = rows(k)
        .map((i) => tidy(i.value))
        .filter(Boolean);
    return c;
  }
  const snapshot = () => JSON.stringify([readRule(), form.elements.text.value]);
  // Suggestions only quote or contrast words in the approved sentence. The user accepts each one.
  function suggestions(c) {
    const q = c.quote;
    const taken = [c.subject, c.value, ...c.conditions, ...c.forbidden].flatMap(alternatives);
    const list = [];
    const offer = (k, word) => {
      if (word && !alternatives(word).some((w) => taken.includes(w)) && !list.some((x) => x[1] === word))
        list.push([k, word]);
    };
    if (!c.subject) offer('subject', /^([^，。、的\s]{2,14})的/.exec(q)?.[1]);
    if (!c.value)
      offer(
        'value',
        /\d[\d,.]*\s*(?:个?工作日|自然日|小时|分钟|天|周|个月|年|万?元(?:\/[\u4e00-\u9fff])?|件|台|套|个|箱|片|只|本|吨|公斤|千克|kg|毫米|厘米|米|mm|cm|%|％|℃|摄氏度)/i.exec(
          q,
        )?.[0],
      );
    offer('conditions', /(?:在|自|于|，)([\u4e00-\u9fff]{2,6}后)/.exec(q)?.[1]);
    for (const m of q.matchAll(
      /不含税|含税|现货|在库品|最快|最迟|最长|最高|最低|最多|至少|不低于|不超过|每款|单款|起订|标准款|常规款|整托|自提|在保|保修期内|发货|发出|出厂|送达|到货|签收/g,
    ))
      offer('conditions', m[0]);
    if (/发货|发出|出厂/.test(q)) offer('forbidden', '到货|送达|签收');
    if (/最快|最高|最多|最长/.test(q)) offer('forbidden', '保证|一定');
    if (/每款|单款/.test(q)) offer('forbidden', '混款|合计');
    if (/保修|在保|质保/.test(q)) offer('forbidden', '终身');
    return list
      .filter(([k, w]) => k !== 'forbidden' || !alternatives(w).some((t) => q.includes(t)))
      .slice(0, 10);
  }
  function put(k, word) {
    if (listNames.includes(k)) {
      const blank = rows(k).find((i) => !i.value.trim());
      if (blank) blank.value = word;
      else addRow(k, word);
    } else form.elements[k].value = word;
    checkRule();
  }
  function checkRule() {
    const c = readRule();
    const parts = GeoClause.trace(c, c.quote);
    const title = c.heading ? GeoClause.trace(c, c.heading) : [];
    const hit = (el, filled, ok, yes = '原句里有', no = '原句里没有') => {
      el.textContent = filled && c.quote ? (ok ? yes : no) : '';
      el.className = 'hit ' + (ok ? 'good' : 'wrong');
    };
    const okSubject = [...parts, ...title].some((t) => t.subject);
    const okValue = parts.some((t) => t.value);
    hit(form.querySelector('[data-hit=subject]'), c.subject, okSubject);
    hit(form.querySelector('[data-hit=value]'), c.value, okValue);
    let wrong = 0;
    for (const k of listNames)
      for (const field of rows(k)) {
        const group = tidy(field.value);
        const found = GeoClause.trace({ conditions: [group] }, c.quote).some((t) => t.conditions[0]);
        const ok = k === 'conditions' ? found : !found;
        hit(field.nextElementSibling, group, ok, k === 'conditions' ? '原句里有' : '', k === 'conditions' ? '原句里没有' : '原句里就有');
        if (group && !ok) wrong++;
      }
    const labels = { subject: '主体', value: '核对值', conditions: '条件', forbidden: '冲突' };
    const list = suggestions(c);
    $('suggest').innerHTML = list.length
      ? '<span class="muted">可能要登记，点一下加入</span>' +
        list
          .map(
            ([k, w]) =>
              `<button type="button" class="chip" data-suggest="${k}" data-word="${escape(w)}"><small>${labels[k]}</small>${escape(w.replaceAll('|', ' / '))}</button>`,
          )
          .join('')
      : '';
    const need = [
      ['question', '采购问题'],
      ['quote', '原句'],
      ['source', '出处'],
      ['subject', '主体'],
      ['value', '核对值'],
    ].filter(([k]) => !c[k]);
    let message = '',
      tone = '';
    if (need.length) message = '还差' + need.map((t) => t[1]).join('、');
    else if (parts.length > 1) {
      message = `原句有 ${parts.length} 句，请只留一句。否则样本都会转人工。`;
      tone = 'review';
    } else if (!okSubject || !okValue || wrong) {
      message = '有词和原句对不上。现在保存，样本都会转人工。';
      tone = 'review';
    } else {
      try {
        const probe = { ...c, id: 'x', kind: 'draft', before: { text: c.quote, channel: '草稿', date: today() } };
        const found = GeoClause.audit({ version: 1, cases: [probe] }).results[0].before;
        const block = found.findings.find((f) => f.code === 'EVIDENCE');
        message = !block
          ? c.conditions.length
            ? '规则与原句吻合。'
            : '规则与原句吻合，但还没登记条件，漏掉限定时不会提醒。'
          : /过期/.test(block.message)
            ? '依据已过有效期，今天的样本会转人工。'
            : /可定位/.test(block.message)
              ? '出处无法回查，样本会转人工。'
              : '原句含否定、对比或多组数值，样本会转人工。';
        tone = block ? 'review' : c.conditions.length ? 'aligned' : '';
      } catch (e) {
        message = e.message.replace(/^第 1 项 /, '');
        tone = 'risk';
      }
    }
    $('ruleCheck').textContent = message;
    $('ruleCheck').className = tone;
    return need;
  }
  function editor(action) {
    editing = action;
    form.reset();
    for (const k of listNames) $(k).replaceChildren();
    $('editorTitle').textContent = {
      new: '新建项目',
      add: '新增核对项',
      edit: '编辑规则',
      copy: '复制规则到新问题',
    }[action];
    $('scopeNotice').hidden = action !== 'edit';
    $('firstText').hidden = action === 'edit';
    for (const radio of form.elements.kind) radio.disabled = action === 'edit';
    const c = current();
    if (action === 'edit' || action === 'copy') {
      form.elements.kind.value = c.kind;
      for (const k of plainFields) form.elements[k].value = c[k] || '';
      for (const k of listNames) c[k].forEach((t) => addRow(k, t));
    } else if (action === 'add') form.elements.kind.value = c.kind;
    for (const k of listNames) if (!rows(k).length) addRow(k);
    $('headingBox').open = Boolean(form.elements.heading.value);
    $('picked').textContent = '先在原句里选字';
    checkRule();
    formStart = snapshot();
    $('rules').showModal();
    $('rules').querySelector('.dialogBody').scrollTop = 0;
    form.elements.question.focus();
    if (action === 'copy') form.elements.question.select();
  }
  function closeEditor() {
    if (snapshot() === formStart) return $('rules').close();
    ask('放弃这次填写？', '规则里的改动还没有应用。', [
      { label: '继续填写', primary: true },
      { label: '放弃', run: () => $('rules').close() },
    ]);
  }
  const selection = () => {
    const q = form.elements.quote;
    return q.value.slice(q.selectionStart, q.selectionEnd).trim();
  };
  const showPicked = () => {
    const word = selection();
    $('picked').textContent = word ? `「${word.length > 12 ? word.slice(0, 12) + '…' : word}」` : '先在原句里选字';
  };
  for (const name of ['select', 'keyup', 'mouseup']) form.elements.quote.addEventListener(name, showPicked);
  form.addEventListener('input', checkRule);
  form.addEventListener('keydown', (e) => {
    if (e.isComposing || e.target.tagName !== 'INPUT' || e.key !== 'Enter') return;
    // Enter moves on inside the term lists and never submits a half-finished rule.
    e.preventDefault();
    const list = e.target.closest('.terms');
    if (list && e.target.value.trim()) addRow(list.id, '', true);
  });
  form.addEventListener('paste', (e) => {
    const list = e.target.closest?.('.terms');
    const text = e.clipboardData?.getData('text') || '';
    if (!list || !/\n/.test(text.trim())) return;
    e.preventDefault();
    for (const line of text.split(/\r?\n/)) if (line.trim()) put(list.id, line.trim());
  });
  form.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.pick) {
      const word = selection();
      if (!word) return form.elements.quote.focus();
      put(b.dataset.pick, word);
    } else if (b.dataset.suggest) put(b.dataset.suggest, b.dataset.word);
    else if (b.dataset.row) addRow(b.dataset.row, '', true);
    else if (b.closest('.termRow')) {
      b.closest('.termRow').remove();
      checkRule();
    }
  });
  $('editorCancel').onclick = closeEditor;
  $('rules').addEventListener('cancel', (e) => {
    e.preventDefault();
    closeEditor();
  });
  function newId() {
    const ids = new Set(input.cases.map((c) => c.id.normalize('NFKC').toUpperCase().replace(/\s/g, '')));
    let n = 1;
    while (ids.has('Q' + n)) n++;
    return 'Q' + n;
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    const need = checkRule();
    if (need.length) {
      form.elements[need[0][0]].focus();
      $('ruleCheck').className = 'risk';
      return;
    }
    const rule = readRule();
    const fresh = editing !== 'edit';
    const c = fresh
      ? {
          id: editing === 'new' ? 'Q1' : newId(),
          before: {
            text: form.elements.text.value,
            date: today(),
            channel: rule.kind === 'draft' ? '文案草稿' : '',
          },
        }
      : copy(current());
    Object.assign(c, rule);
    if (!fresh) c.kind = current().kind;
    const probe = { ...c, before: { text: c.quote, channel: '草稿', date: today() } };
    delete probe.after;
    try {
      GeoClause.validate({ version: 1, cases: [probe] });
    } catch (err) {
      $('ruleCheck').textContent = err.message.replace(/^第 1 项 /, '');
      $('ruleCheck').className = 'risk';
      return;
    }
    if (editing === 'new') {
      input = { version: 1, cases: [c] };
      selected = 0;
      example = false;
      savedOnce = false;
    } else if (fresh) {
      input.cases.push(c);
      selected = input.cases.length - 1;
    } else input.cases[selected] = c;
    if (fresh) filter = 'all';
    dirty = true;
    $('rules').close();
    render();
    if (fresh) focusText('before');
  };

  /* Sheet events */
  const focusText = (side) => $('texts').querySelector(`textarea[data-side=${side}]`)?.focus();
  let listTimer;
  $('sheet').addEventListener('input', (e) => {
    const { side, key } = e.target.dataset;
    if (!key) return;
    current()[side][key] = e.target.value;
    touch();
    drawResults();
    const i = selected;
    clearTimeout(listTimer);
    listTimer = setTimeout(() => {
      if (!input.cases[i]) return;
      states[i] = stateOf(input.cases[i]);
      drawList();
    }, 160);
  });
  function addAfter(text = '') {
    const c = current();
    if (!complete(c)) return notify(`请先补全${names(c).before}的${gaps(c.before, c).join('、')}。`);
    c.after = { text, date: today(), channel: c.kind === 'answer' ? '' : c.before.channel };
    touch();
    render();
    focusText('after');
  }
  $('sheet').addEventListener('click', (e) => {
    const action = e.target.closest('[data-do]')?.dataset.do;
    const c = current();
    if (action === 'again') addAfter();
    if (action === 'rewrite') addAfter(c.quote);
    if (action === 'edit') editor('edit');
    if (action === 'brief') toClipboard(brief(c));
    if (action === 'drop') {
      const kept = c.after;
      delete c.after;
      touch();
      render();
      notify(`已移除${names(c).after}。`, {
        label: '撤销',
        run: () => {
          if (!input.cases.includes(c) || c.after) return;
          c.after = kept;
          touch();
          select(input.cases.indexOf(c));
        },
      });
    }
  });

  /* Rail events */
  function openRail(open) {
    $('rail').classList.toggle('open', open);
    $('railToggle').setAttribute('aria-expanded', open);
  }
  $('railToggle').onclick = () => openRail(!$('rail').classList.contains('open'));
  $('filters').onclick = (e) => {
    const k = e.target.closest('[data-filter]')?.dataset.filter;
    if (!k) return;
    filter = k;
    drawList();
    $('filters').querySelector(`[data-filter=${filter}]`)?.focus();
  };
  $('search').oninput = drawList;
  $('cases').onclick = (e) => {
    const item = e.target.closest('[data-index]');
    if (!item) return;
    openRail(false);
    select(Number(item.dataset.index), true);
  };
  $('cases').onkeydown = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const list = [...$('cases').querySelectorAll('[data-index]')];
    const next = list[list.indexOf(document.activeElement) + step];
    if (next) select(Number(next.dataset.index), true);
  };
  $('reset').onclick = $('start').onclick = () => replace(() => editor('new'));
  $('add').onclick = () => {
    openRail(false);
    editor('add');
  };
  $('edit').onclick = () => editor('edit');
  $('copycase').onclick = () => editor('copy');
  $('remove').onclick = () => {
    if (input.cases.length < 2) return;
    const at = selected,
      owner = input,
      [gone] = input.cases.splice(at, 1);
    touch();
    select(Math.min(at, input.cases.length - 1));
    notify(`已删除 ${gone.id}。`, {
      label: '撤销',
      run: () => {
        const taken = input.cases.some((c) => c.id === gone.id);
        if (input !== owner || taken || input.cases.length >= 300) return notify('无法撤销，项目已经变化。');
        input.cases.splice(Math.min(at, input.cases.length), 0, gone);
        touch();
        select(input.cases.indexOf(gone));
      },
    });
  };

  /* Files */
  $('help').onclick = () => $('guide').showModal();
  $('demo').onclick = () => {
    $('guide').close();
    replace(() => use(copy(EXAMPLE), true));
  };
  for (const btn of document.querySelectorAll('[data-close]'))
    btn.onclick = () => btn.closest('dialog').close();
  async function open(file) {
    if (file.size > 32 * 1024 * 1024) return notify('超过 32 MB，请分批导入。');
    try {
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      const data = JSON.parse(raw);
      GeoClause.validate(data, { allowIncomplete: true });
      replace(() => {
        use(data);
        notify('已导入 ' + input.cases.length + ' 项。');
      });
    } catch (error) {
      notify(
        error instanceof SyntaxError || error instanceof TypeError
          ? '这不是有效的项目 JSON，当前内容没有变。'
          : error.message,
      );
    }
  }
  $('load').onclick = () => $('file').click();
  $('file').onchange = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) open(file);
  };
  const carriesFile = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragover', (e) => {
    if (!carriesFile(e)) return;
    e.preventDefault();
    $('drop').hidden = Boolean(document.querySelector('dialog[open]'));
  });
  window.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) $('drop').hidden = true;
  });
  window.addEventListener('drop', (e) => {
    if (!carriesFile(e)) return;
    e.preventDefault();
    $('drop').hidden = true;
    if (!document.querySelector('dialog[open]') && e.dataTransfer.files[0]) open(e.dataTransfer.files[0]);
  });
  function download(text, name, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function save() {
    try {
      GeoClause.validate(input, { allowIncomplete: true });
    } catch (error) {
      notify(error.message);
      return false;
    }
    download(JSON.stringify(input, null, 2) + '\n', `geoclause-${today()}.json`, 'application/json');
    dirty = false;
    savedOnce = true;
    drawState();
    notify('项目已交给浏览器下载，没填完的也会保留。');
    return true;
  }
  function writeReport(cases, skipped) {
    try {
      const part = { version: 1, cases };
      let text = GeoReport.markdown(part, GeoClause.audit(part));
      if (skipped.length)
        text = text.replace(
          '\n\n',
          () => `\n\n另有 ${skipped.length} 项没有填完，未列入本报告：${skipped.map((c) => GeoReport.safe(c.id)).join('、')}。\n\n`,
        );
      download(text + '\n', `geoclause-${today()}.md`, 'text/markdown;charset=utf-8');
      notify('报告已交给浏览器下载，含原文。');
    } catch (error) {
      notify(error.message);
    }
  }
  function fillIn() {
    const i = input.cases.findIndex((c) => !complete(c));
    select(i);
    const c = current();
    const side = gaps(c.before, c).length ? 'before' : 'after';
    const key = ['text', 'channel', 'date', 'citation'].find((k) => !c[side][k]?.trim());
    const field = $('sheet').querySelector(`[data-side=${side}][data-key=${key}]`);
    const box = field?.closest('details');
    if (box) box.open = true;
    field?.focus();
  }
  $('save').onclick = save;
  $('report').onclick = () => {
    const done = input.cases.filter(complete);
    const skipped = input.cases.filter((c) => !complete(c));
    if (!skipped.length) return writeReport(done, []);
    if (!done.length) {
      fillIn();
      return notify('先把这一项填完，再导出报告。');
    }
    ask(`有 ${skipped.length} 项没填完`, `报告可以只含已填完的 ${done.length} 项，并注明缺了哪些。`, [
      { label: '去补填', run: fillIn },
      { label: '导出已填完的', primary: true, run: () => writeReport(done, skipped) },
    ]);
  };
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (!document.querySelector('dialog[open]')) save();
    }
  });
  window.addEventListener('beforeunload', (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  render();
})();
