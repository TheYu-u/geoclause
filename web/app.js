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
  const status = {
    aligned: '条件齐全',
    risk: '有风险',
    review: '待复核',
    absent: '未识别',
    incomplete: '待填写',
  };
  const reason = {
    MISSING: '漏掉条件',
    FORBIDDEN: '承诺超出范围',
    VALUE: '数值或单位有变化',
    SUBJECT: '主体不明',
    SCOPE: '范围有歧义',
    CONTEXT: '需要读上下文',
    UNIT: '核对单位',
    EVIDENCE: '先核实依据',
    ABSENT: '缺少可核对的表述',
  };
  const cite = {
    matched: '出处与原句匹配',
    partial: '引文未与有效原句匹配',
    link_only: '仅有出处，缺少引文',
    none: '未登记引用',
    other: '与登记的出处不同',
  };
  const shift = {
    improved: '文字改善',
    lost: '承诺消失',
    incomparable: '不可比',
    regressed: '新增风险',
    unchanged: '判定未变',
    changed: '判定变化',
  };
  const tag = (s) => `<span class="tag ${s}">${status[s]}</span>`;
  let input = copy(EXAMPLE),
    example = true,
    selected = 0,
    side = 'before',
    dirty = false;
  let editing, timer;
  const current = () => input.cases[selected];
  function notify(message) {
    $('toast').textContent = message;
    $('toast').hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => ($('toast').hidden = true), 4500);
  }
  function confirmAction(title, body, fn) {
    $('confirmTitle').textContent = title;
    $('confirmBody').textContent = body;
    $('proceed').onclick = () => {
      $('confirm').close();
      fn();
    };
    $('confirm').showModal();
  }
  function replace(fn) {
    if (dirty)
      confirmAction('替换当前项目？', '未保存的内容将丢失。需要保留时，请先取消并保存项目。', fn);
    else fn();
  }
  function use(data, demo = false) {
    GeoClause.validate(data, { allowIncomplete: true });
    input = data;
    selected = 0;
    side = data.cases[0].after ? 'after' : 'before';
    example = demo;
    dirty = false;
    render();
  }
  function select(i) {
    selected = i;
    side = current().after ? 'after' : 'before';
    render();
    $('cases')
      .querySelector('[aria-current=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function inspect(c) {
    try {
      return GeoClause.audit({ version: 1, cases: [c] }).results[0];
    } catch (e) {
      return { error: e.message };
    }
  }
  function drawList() {
    $('project').textContent = example ? '虚构示例' : '我的项目';
    const counts = { risk: 0, review: 0, aligned: 0, absent: 0, incomplete: 0 };
    const colors = ['#c65536', '#dcac4e', '#27836a', '#9cacab', '#e2e8e6'];
    const x = $('cases').scrollLeft,
      y = $('cases').scrollTop;
    $('cases').innerHTML = input.cases
      .map((c, i) => {
        const r = inspect(c);
        const k = (r.after || r.before)?.status || 'incomplete';
        counts[k]++;
        return `<button class="item" data-index="${i}" aria-current="${i === selected}"><span class="line"><span class="qid">${escape(c.id)}</span>${tag(k)}</span><span class="clip">${escape(c.question)}</span></button>`;
      })
      .join('');
    $('cases').scrollLeft = x;
    $('cases').scrollTop = y;
    let pos = 0;
    const n = input.cases.length;
    const track = Object.values(counts)
      .map((v, i) => {
        const r = `<rect x="${pos}" y="0" width="${v}" height="1" fill="${colors[i]}"/>`;
        pos += v;
        return r;
      })
      .join('');
    $('summary').innerHTML =
      `共 ${n} 项 · 最新结果<div class="track"><svg viewBox="0 0 ${n} 1" preserveAspectRatio="none" aria-hidden="true">${track}</svg></div><span>风险 ${counts.risk}　待复核 ${counts.review}　齐全 ${counts.aligned}<br>未识别 ${counts.absent}　待填写 ${counts.incomplete}</span>`;
    $('remove').disabled = n <= 1;
    $('add').disabled = $('copycase').disabled = n >= 300;
  }
  function evidence(c) {
    $('label').innerHTML =
      `<span class="qid">${escape(c.id)}</span> / ${c.kind === 'answer' ? 'AI 搜索回答' : '自有文案'}${example ? ' · 演示' : ''}`;
    $('question').textContent = c.question;
    $('quote').textContent = c.quote;
    $('source').textContent = [c.heading, c.source].filter(Boolean).join(' · ');
    $('expiry').textContent = c.validUntil ? '有效期至 ' + c.validUntil : '';
    const word = (t, style = '') =>
      `<span class="term ${style}">${escape(t.replaceAll('|', ' / '))}</span>`;
    $('terms').innerHTML =
      '核对 ' +
      word(c.subject) +
      word(c.value, 'value') +
      (c.conditions.length ? '需保留 ' + c.conditions.map((t) => word(t)).join('') : '') +
      (c.forbidden.length ? '避免 ' + c.forbidden.map((t) => word(t, 'badword')).join('') : '');
  }
  function drawEntry(c) {
    const a = c[side],
      ai = c.kind === 'answer';
    const field = (k, title, placeholder = '', type = 'text') =>
      `<label>${title}<input data-key="${k}" type="${type}" value="${escape(a[k])}" maxlength="${k === 'citation' ? 2000 : 120}" placeholder="${escape(placeholder)}"></label>`;
    const area = (k, title, rows, placeholder) =>
      `<label>${title}<textarea ${k === 'text' ? 'id="sampleText"' : ''} data-key="${k}" maxlength="${k === 'text' ? 16000 : k === 'note' ? 2000 : 4000}" rows="${rows}" placeholder="${escape(placeholder)}">${escape(a[k])}</textarea></label>`;
    $('entry').innerHTML =
      `<div class="row"><div class="tabs"><button data-side="before" aria-pressed="${side === 'before'}">${ai ? '初测' : '初稿'}</button>${c.after ? `<button data-side="after" aria-pressed="${side === 'after'}">${ai ? '复测' : '改稿'}</button>` : ''}</div>
      ${c.after ? `<button class="quiet" id="drop">移除${ai ? '复测' : '改稿'}</button>` : `<button class="quiet" id="again">＋ 添加${ai ? '复测' : '改稿'}</button>`}</div>
      ${area('text', ai ? 'AI 回答原文' : '待审文案', 3, '粘贴真实原句，保留标点和上下文')}
      ${ai && side === 'after' ? `<p class="muted">请独立填写本次采样条件。初测记录为 ${escape([c.before.channel, c.before.model, c.before.mode, c.before.region].map((s) => s || '未知').join(' · '))}。</p>` : ''}
      <div class="pair">${field('channel', ai ? '平台与入口' : '发布位置', ai ? '如 元宝 App' : '如 产品页')}${field('date', '记录日期', '', 'date')}</div>
      ${
        ai
          ? `<details ${!a.model || !a.mode || !a.region ? 'open' : ''}><summary>采样条件 · <span id="config"></span></summary>
      ${field('model', '模型及版本', '平台未披露时填未知')}
      <div class="pair">${field('mode', '检索模式', '如 联网')}${field('region', '地区', '如 江苏')}</div></details>
      <details ${a.citation ? 'open' : ''}><summary>回答附带的引用</summary>${field('citation', '实际引用地址或来源编号', '无引用请留空')}
      ${area('excerpt', '打开来源后看到的原句', 2, '只填实际见到的原文，勿从依据补写')}</details>`
          : ''
      }
      <details ${a.note ? 'open' : ''}><summary>人工复核备注</summary>${area('note', '复核依据或修订记录', 2, '随报告保留，不覆盖规则判定')}</details>`;
  }
  function results() {
    const c = current(),
      r = inspect(c),
      a = c[side];
    const [first, last] = c.kind === 'answer' ? ['初测', '复测'] : ['初稿', '改稿'];
    if ($('config'))
      $('config').textContent = [a.model, a.mode, a.region].filter(Boolean).join(' · ') || '待补';
    $('comparison').innerHTML = '';
    if (r.error) {
      $('result').innerHTML =
        `<h3>补全样本后自动核对</h3><div class="finding review">${escape(r.error.replace('第 1 项 ', '').replace('.text', '原文').replace('.date', '日期').replace('.channel', '入口'))}</div><p class="muted">每条记录都需填写原文、日期和入口。可先保存未完成的项目，补齐后再导出报告。</p>`;
      return;
    }
    const t = r[side];
    const findings = t.findings
      .slice(0, 8)
      .map(
        (f) => `<div class="finding ${t.status}"><b>${reason[f.code] || '需复核'}</b>${escape(f.message)}
      ${f.sentence && f.sentence !== a.text && f.code !== 'EVIDENCE' ? `<div class="sentence">↳ ${escape(f.sentence)}</div>` : ''}</div>`,
      )
      .join('');
    const note =
      t.status === 'risk'
        ? '按依据恢复适用范围与单位，再请业务负责人复核。' +
          (c.kind === 'answer'
            ? '把错误原句留作样本，修订公开资料后用原问题重测。'
            : '把下方依据与上下文核对后再用，先确认是否允许公开。')
        : t.status === 'review'
          ? '请人工核对主体、数字和适用范围，核对完成前暂缓承诺。'
          : t.status === 'absent'
            ? '保留这次未识别的结果。检查同义写法和单位，再决定是否补充回答。'
            : '本句命中了条件。请再核对主体归属、事实真伪及原件中未写入规则的限制。';
    $('result').innerHTML =
      `<div class="row"><h2 class="status ${t.status}">${status[t.status]}</h2><span class="muted">${side === 'before' ? first : last} · ${t.sentences.length} 句相关</span></div>
      ${findings || '<div class="finding aligned">主体、核对值与必备条件同句出现，未发现登记的冲突词。</div>'}
      ${t.findings.length > 8 ? '<p class="muted">其余 ' + (t.findings.length - 8) + ' 条见导出报告。</p>' : ''}
      ${c.kind === 'answer' ? `<div class="tip"><b>引用核对 · ${cite[t.citation]}</b>${t.citation === 'matched' ? '登记的出处与原句吻合，仍需判断回答是否曲解原文。' : '请核对回答实际引用的页面和完整原句。仅出现链接无法确认支持关系。'}</div>` : ''}
      <div class="tip"><b>处理建议</b>${note}</div>${t.status === 'risk' && c.kind === 'draft' ? `<div class="tip"><b>改稿参考 · 原句</b>${escape(c.quote)}</div>` : ''}`;
    const cmp = r.comparison;
    if (r.after)
      $('comparison').innerHTML =
        `<div class="diff ${cmp.state}"><b>${shift[cmp.state]}</b>${first} ${tag(r.before.status)} → ${last} ${tag(r.after.status)}</div><p class="muted">${escape(cmp.reasons.length ? cmp.reasons.join('，') + '。这组不计改善。' : cmp.state === 'lost' ? '新样本未识别到原承诺，不能认定已修正。' : c.kind === 'answer' ? '按登记条件比较两次回答的文字，引用情况另看。' : '只比较两版稿件，尚未测量 AI 搜索效果。')}</p>`;
  }
  function render() {
    drawList();
    evidence(current());
    drawEntry(current());
    results();
  }
  function newId() {
    const ids = new Set(input.cases.map((c) => c.id.normalize('NFKC').toUpperCase().replace(/\s/g, '')));
    let n = 1;
    while (ids.has('Q' + n)) n++;
    return 'Q' + n;
  }
  function editor(action) {
    editing = action;
    const form = $('ruleForm');
    form.reset();
    $('editorTitle').textContent = {
      new: '开始新项目',
      add: '新增核对项',
      edit: '编辑核对规则',
      copy: '复制规则到新问题',
    }[action];
    $('scopeNotice').hidden = action !== 'edit';
    $('editorError').textContent = '';
    form.elements.kind.disabled = action === 'edit';
    if (action === 'edit' || action === 'copy') {
      const c = current();
      for (const k of [
        'kind',
        'subject',
        'question',
        'source',
        'heading',
        'quote',
        'value',
        'validUntil',
        'conditions',
        'forbidden',
      ]) {
        form.elements[k].value = Array.isArray(c[k]) ? c[k].join('\n') : c[k] || '';
      }
    }
    $('rules').showModal();
  }
  $('ruleForm').onsubmit = (e) => {
    e.preventDefault();
    const f = e.currentTarget.elements;
    const v = (k) => f[k].value.trim();
    const lines = (k) =>
      v(k)
        .split(/\r?\n/)
        .map((t) => t.trim())
        .filter(Boolean);
    const fresh = editing !== 'edit';
    const c = fresh
      ? {
          id: editing === 'new' ? 'Q1' : newId(),
          before: { text: '', date: today(), channel: v('kind') === 'draft' ? '文案草稿' : '' },
        }
      : copy(current());
    for (const k of ['kind', 'subject', 'question', 'source', 'heading', 'quote', 'value', 'validUntil'])
      c[k] = v(k);
    c.conditions = lines('conditions');
    c.forbidden = lines('forbidden');
    const probe = { ...c, before: { text: c.quote, channel: '草稿', date: today() } };
    delete probe.after;
    try {
      GeoClause.validate({ version: 1, cases: [probe] });
    } catch (err) {
      $('editorError').textContent = err.message;
      return;
    }
    if (editing === 'new') {
      input = { version: 1, cases: [c] };
      selected = 0;
      example = false;
    } else if (fresh) {
      input.cases.push(c);
      selected = input.cases.length - 1;
    } else input.cases[selected] = c;
    dirty = true;
    $('rules').close();
    if (fresh) side = 'before';
    render();
    if (fresh) $('sampleText').focus();
  };
  $('entry').oninput = (e) => {
    const k = e.target.dataset.key;
    if (!k) return;
    current()[side][k] = e.target.value;
    dirty = true;
    results();
    clearTimeout(drawTimer);
    drawTimer = setTimeout(drawList, 160);
  };
  let drawTimer;
  $('entry').onclick = (e) => {
    if (e.target.dataset.side) {
      side = e.target.dataset.side;
      drawEntry(current());
      results();
    }
    if (e.target.id === 'again') {
      const c = current();
      if (inspect(c).error) {
        notify('请先补全第一条记录。');
        return;
      }
      c.after =
        c.kind === 'answer'
          ? { text: '', date: today(), channel: '' }
          : { ...c.before, text: '', date: today() };
      delete c.after.excerpt;
      delete c.after.citation;
      delete c.after.note;
      side = 'after';
      dirty = true;
      render();
      $('sampleText').focus();
    }
    if (e.target.id === 'drop')
      confirmAction('移除第二条记录？', '第一条记录和依据将保留。', () => {
        delete current().after;
        side = 'before';
        dirty = true;
        render();
      });
  };
  $('cases').onclick = (e) => {
    const item = e.target.closest('[data-index]');
    if (item) select(Number(item.dataset.index));
  };
  $('reset').onclick = () => replace(() => editor('new'));
  $('add').onclick = () => editor('add');
  $('edit').onclick = () => editor('edit');
  $('copycase').onclick = () => editor('copy');
  $('remove').onclick = () => {
    if (input.cases.length < 2) return;
    confirmAction('删除本项？', '将移除该问题及所有关联样本。', () => {
      input.cases.splice(selected, 1);
      dirty = true;
      select(Math.min(selected, input.cases.length - 1));
    });
  };
  $('help').onclick = () => $('guide').showModal();
  $('demo').onclick = () => {
    $('guide').close();
    replace(() => use(copy(EXAMPLE), true));
  };
  for (const btn of document.querySelectorAll('[data-close]'))
    btn.onclick = () => btn.closest('dialog').close();
  $('load').onclick = () => replace(() => $('file').click());
  $('file').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 32 * 1024 * 1024) return notify('超过 32 MB，请分批导入。');
    try {
      const raw = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      const data = JSON.parse(raw);
      use(data);
      notify('已导入 ' + input.cases.length + ' 项。');
    } catch (error) {
      notify(
        error instanceof SyntaxError || error instanceof TypeError
          ? '请导入有效的 UTF-8 项目 JSON。'
          : error.message,
      );
    }
  };
  function save(markdown = false) {
    try {
      const result = markdown ? GeoClause.audit(input) : null;
      if (!markdown) GeoClause.validate(input, { allowIncomplete: true });
      const blob = new Blob(
        [markdown ? GeoReport.markdown(input, result) : JSON.stringify(input, null, 2) + '\n'],
        { type: markdown ? 'text/markdown;charset=utf-8' : 'application/json' },
      );
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'geoclause-' + today() + (markdown ? '.md' : '.json');
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      if (!markdown) dirty = false;
      notify(
        markdown
          ? '已请求下载 Markdown 报告，含原文。'
          : '已请求下载 JSON，待填项也会保留。请确认文件已保存。',
      );
    } catch (error) {
      const i = input.cases.findIndex((c) => inspect(c).error);
      if (i >= 0) {
        select(i);
        if (inspect({ ...current(), after: undefined }).error) {
          side = 'before';
          drawEntry(current());
          results();
        }
      }
      notify(error.message);
    }
  }
  $('report').onclick = () => save(true);
  $('save').onclick = () => save();
  window.addEventListener('beforeunload', (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  render();
})();
