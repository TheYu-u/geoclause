# GeoClause · 承诺核对台

**AI 说“保证 36 小时送达”，原文说的是“审核通过后最快 36 小时发货”。**

GeoClause 帮中文 B2B 团队在发稿前、检查 AI 搜索回答时，把交期、报价、起订量和服务范围与原始依据逐句对照。它会指出缺了哪个条件，单独核对引文，并记录改稿或同题复测结果。

[下载单文件 HTML](https://github.com/TheYu-u/geoclause/releases/latest/download/GeoClause.html) · [下载 Agent Skill](https://github.com/TheYu-u/geoclause/releases/latest/download/geoclause-skill.zip) · [样本格式](skills/geoclause/references/format.md) · [如何验证](docs/evaluation.md)

| 一个虚构的采购问题 | 青屿器材的接头最快多久能收到？ |
| --- | --- |
| 核准原话 | 青屿器材的**现货**接头在**审核通过后**，**最快** 36 小时**发货**。 |
| 待查回答 | 青屿器材的接头**保证** 36 小时**送达**。 |
| 检查结果 | 漏了现货、审核起算点和最快。把发货改成送达，又加了保证。 |
| 建议给采购方的答复 | 现货接头在审核通过后最快 36 小时发货。现有资料未给出到货时间，请另行确认运输安排。 |

## 第一次使用

下载 HTML 后直接用浏览器打开，也可以从本仓库打开 [dist/GeoClause.html](dist/GeoClause.html)。不需要安装 Python、Node、插件或 API Key。页面不发送数据，不读账号，不自动保存。

1. 先看虚构示例。选 A01 查看承诺扩大，A02 查看两版文案，A03 查看承诺消失，A04 查看入口变化，A05 查看否定句。
2. 点击 **新建项目**。选自有文案或 AI 搜索回答，用一条原话和出处定义规则。把“审核通过后”这样的起算条件写完整。每行一组必备条件，同义写法可用 `|` 分隔。
3. 粘贴实际文字。若是 AI 回答，另填它真正引用的出处和打开来源后看到的原句。即使引文匹配，回答也可能曲解原文。页面不会自行访问链接。
4. 用 **人工复核备注** 保留判断。用 **添加改稿** 比较自有稿，用 **添加复测** 记录同题新回答。有复测时请重新填写入口、模型、模式和地区。
5. **保存项目** 下载 JSON，未填完的样本也能保存。补齐后可 **导出报告**。两种文件都含原文，发送前请脱敏。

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

- 以人工登记的事实为准。只做中文句内词组、条件、同类单位、冲突词及引文比对。工具不会证明文件真实、产品合格或文案已取得发布授权。
- “条件齐全”表示命中所填规则。隐含前提、跨句指代、单位换算、多主体和否定均可能误判。原文需合并多个脚注时先做人工核实。没有识别到目标承诺也不能当作修好。
- 自有稿和 AI 实答分开统计。改稿前后不能推断收录率、排名、推荐意愿或新增询盘。这里只处理你提供的快照，没有代问模型、登录平台或群发服务。

## 开发和复核

```sh
node --test
node build.cjs
```

网页从 `web/`、示例 JSON 与技能脚本打包。修改后重新生成单文件。欢迎用**虚构、可公开**的最小例子提交误报和漏报，附预期判定与理由。请勿附上真实客户、合同、聊天记录或私有链接。

## English

GeoClause is a local, rule-based reviewer for Chinese B2B claims in marketing drafts and AI search answers. Register one approved statement, its qualifiers and conflicting phrases. Paste a sample and, optionally, a matched retest. Review missing terms, changed numbers, source excerpts and inconclusive cases separately. The single-file app runs offline. The CLI and agent skill share the same engine. All included examples are synthetic.

[MIT License](LICENSE)
