# GeoClause · 承诺核对台

**AI 说“保证 36 小时送达”，核准的原话是“审核通过后最快 36 小时发货”。**

GeoClause 帮中文 B2B 团队找出这种走样。登记一条核准过的原话，粘贴文案或 AI 搜索回答，就能逐条看到哪个条件丢了、哪个数值变了、多了哪些不该有的承诺。

[**下载单文件网页**](https://github.com/TheYu-u/geoclause/releases/latest/download/GeoClause.html) · [下载 Agent Skill](https://github.com/TheYu-u/geoclause/releases/latest/download/geoclause-skill.zip) · [样本格式](skills/geoclause/references/format.md) · [如何验证](docs/evaluation.md) · [English](#english)

用浏览器打开就能用。不用安装，不需要 API Key，不联网，也不自动保存。

![核对台界面。左侧是核准原话，右侧是 AI 回答，下方逐条列出漏掉的四个条件和两处冲突说法](docs/images/check.png)

## 它会怎么判

打开网页就能看到下面五个虚构示例，可以直接改文字试。

| 示例 | 原话 | 待查文字 | 判定 |
| --- | --- | --- | --- |
| A01 交期 | 现货在审核通过后最快 36 小时发货 | 保证 36 小时送达 | **有风险**，漏了四个条件，多了“保证”和“送达” |
| A02 起订量 | 数码样本册每款 80 本起订 | 可以混款，合计 80 本起订 | **有风险**，改稿补回“每款”后**条件对齐** |
| A03 服务范围 | 宁城城区的在保仪表免费上门校准 | 全国免费上门校准 | **有风险**，复测没再提到，记为**未识别**，不算改好 |
| A04 价格 | 标准款整托采购 6.5 元/件，含税 | 每件 5 元 | **待复核**，复测换了入口，标为**不可比** |
| A05 售后 | 运输破损的原装封条免费更换 | 没有承诺所有破损的封条都免费更换 | **待复核**，否定句交给人判断 |

拿不准的句子会转人工。AI 回答的引文单独核对，因为引文抄对了，回答仍可能曲解原文。

## 三步用起来

### 1. 登记一条核准过的原话

点击 **核对我的内容**。粘贴原句，选中几个字，设为主体、核对值或条件。页面会列出可能要登记的词，由你逐个确认，并当场检查规则和原句是否对得上。同义写法用 `|` 分隔。

<img src="docs/images/rule.png" width="620" alt="规则编辑窗口。在原句中选中“最快”，可设为主体、核对值或条件，下方是待确认的建议词">

### 2. 粘贴待核对的文字

粘贴后立即显示判定。AI 回答还要记录平台入口、日期、模型、检索模式和地区，并抄下它实际引用的出处与原句。没有显示的信息填“未知”。

### 3. 改完再比一次

自有文案添加改稿，AI 回答用同一个问题重测后添加复测。采样条件不一致时会标为不可比，不计改善。

![初稿与改稿对照。初稿漏掉“每款”并出现“混款”“合计”，改稿全部保留](docs/images/compare.png)

**复制核对结论** 可以把单条结果发给同事，**导出报告** 得到全部结果的 Markdown。**保存项目** 得到 JSON，没填完也能保存，下次导入或拖进页面继续。这些内容都含原文，发送前请脱敏。

## 命令行和 Agent Skill

Node.js 20+，零运行时依赖。在仓库根目录执行以下命令。

```sh
node skills/geoclause/scripts/cli.cjs skills/geoclause/assets/demo.json
node skills/geoclause/scripts/cli.cjs skills/geoclause/assets/demo.json --json
node skills/geoclause/scripts/cli.cjs skills/geoclause/assets/demo.json --strict
```

默认输出中文 Markdown，也可用 `-` 读标准输入。严格模式遇到未对齐、缺失引文或不可比配对返回 1，示例故意包含错误。输入错误返回 2。[查看字段、状态与示例](skills/geoclause/references/format.md)。

将 [skills/geoclause](skills/geoclause) 整个目录复制到客户端的技能目录，例如项目下的 `.agents/skills/geoclause/` 或 `.claude/skills/geoclause/`。在支持技能的会话中尝试以下请求。

> 用 $geoclause 审查这份产品说明和两版 FAQ，逐句指出承诺变化。把不确定的地方交给我复核，给出能复跑的本地样本。

网页和脚本离线运行。使用 Agent 时，材料的处理方式由所选客户端及模型决定。不要把敏感资料交给未经批准的服务。

## 适用边界

- **只核对文字，不核实事实。** 工具以你登记的原话为准，不会证明文件真实、产品合格或文案已获准发布。
- **“条件对齐”只表示命中所填规则。** 隐含前提、跨句指代、单位换算、多主体和否定都可能误判。
- **“未识别”不等于已修好。** 汉字数字（如“三十六小时”）和没登记的单位目前认不出来，需要人工看。
- **不测量搜索效果。** 改稿前后的差异不能推断收录、排名、推荐意愿或询盘。工具不会代问模型、登录平台或群发内容。

## 开发和反馈

```sh
node --test
node build.cjs
```

网页由 `web/`、示例 JSON 和技能脚本打包成 [dist/GeoClause.html](dist/GeoClause.html)。改完源码请重新构建，否则测试不会通过。

欢迎提交误报和漏报。请用**虚构、可公开**的最小例子，写明预期判定与理由。不要附上真实客户、合同、聊天记录或私有链接。

## English

GeoClause is an offline, rule-based reviewer for Chinese B2B claims in marketing drafts and AI search answers. Register one approved sentence, mark the terms that must survive, and paste the text to check. It shows which conditions were dropped, which numbers changed and which promises were added, then compares a rewrite or a matched retest. Negations, comparisons and unclear subjects go to a person instead of being cleared.

The browser app is a single HTML file with no network access. The CLI (Node.js 20+, no dependencies) and the agent skill share the same engine. All included examples are synthetic.

[MIT License](LICENSE)
