# dsh-univer-office：Skill 重构、工具提示词压缩与 Deferred Tool Loading 实施记录

> 目标仓库：`10-Projects/dsh-univer-office`（基线 `v0.6.2` / `98966af`）
> 状态：Phase 0–4 已实施并完成独立 Review 闭环修复；Phase 3 收敛为复用 DSH 原生 `tool-addition` → `deferLoading` 管线（`toolDisclosureMode: 'skill-gate' | 'always'`）并补齐 PTC 会话历史恢复；渲染传输故障降级已修复并对齐所有启动分支。Phase 5 已把门控从 0.2.2 的 `when` 迁移到 0.2.3 的 `AgentToolRegistry`，见第六节。
> 本文档保留原始设计意图，并在每阶段末尾追加「实施结果」，记录实际数值、与计划的偏离及原因。

---

## 一、现状基线与预期收益

| 维度 | 改造前基线 | 目标预期 | 实施结果 | 主要手段 |
| --- | --- | --- | --- | --- |
| Skill 数量 | 12 个（4 `office*` + 8 `univer*`） | **10 个**（4 `office*` + 6 `univer*`） | **10 个**，已达成 | `univer-embed`、`univer-cross-unit-formula` 下沉为 `references/` |
| Skill 常驻 Catalog（每轮必带） | 3,184 chars（~800 tok） | **~1,600 chars（-50%）** | **1,496 chars**，降幅 53% | 压缩 `description` 为「触发条件 + 边界」一句话 |
| 单次任务 Skill 跳转与正文 | 表格 3 跳；Slide 2 跳 | **1–2 跳**；Slide ~133 行 | `office*` 直连 Unit Skill，**2 跳**；Slide 正文 261→133 行，Doc 152→78 行，univer 135→106 行 | 消除 `office-*` 冗余跳板；大段专题外置 `references/`；删 `Tool map` 重复 |
| 14 个工具模型侧描述文本 | 6,030 chars | **-30%~35%** | **3,973 chars，降幅 34.1%** | 去重跨字段/跨层复述、短化样板描述（零参数名破坏） |
| 长对话切入 Office 的 KV 缓存 | 必打穿一次（`when` 改动前缀 `tools`） | 支持 Deferred 的宿主 0 打穿 | **未启用**：宿主无激活端口，探测后恒定降级为 `skill-gate` | 新增 `disclosure` 适配层 + 宿主能力探测 |
| 渲染启动的传输兼容 | 宿主解析 `ws` 的 `browser` 条件时整体失败 | 不阻断截图与 PDF | **已修复**：WebSocket 启动失败时按管道传输重试 | 新增 `render-transport.ts` 判定与适配器重试 |

---

## 二、分阶段实施设计

### Phase 0：环境就绪与基线锁定

1. 在 `10-Projects/dsh-univer-office` 执行 `pnpm install`（匹配 `pnpm@11.23.0`）与 `pnpm run build:lib`。
2. 跑通现有相关测试确认绿灯基线：
   - `pnpm run test:unit`
   - `pnpm exec vitest run test/integration/skills.test.ts test/integration/skill-activation.test.ts`
3. 固化一份轻量指标校验脚本（或单元测试断言），追踪 Skill Catalog 字符数与 14 个工具模型侧文本体积，防止后续回归膨胀。

**实施结果**：依赖安装与 `build:lib` 通过。指标固化落地为 `test/unit/host/prompt-budget.test.ts`，读取 `skills/*/SKILL.md` frontmatter 与 14 个定义模块的 `description` 字面量，以 `SKILL_DESCRIPTION_BUDGET = 1650`、`SKILL_CATALOG_BUDGET = 1750`、`TOOL_DESCRIPTION_BUDGET = 4200` 三条上限断言，超限即构建失败。

---

### Phase 1：Skill 体系重构（12 → 10、消三跳、外置参考）

#### 1.1 数量削减：下沉 2 个低频专题 Skill
- **现状**：`univer-embed`（~967 tok）和 `univer-cross-unit-formula`（~1,966 tok）仅在跨 Unit 场景触发，却每轮在 Catalog 中常驻 ~140 tok。
- **改造**：
  - 复用 `univer-board` 已验证的 `resourceBase` + `references/*.md` 模式（见 [skills.test.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/test/integration/skills.test.ts#L107-L116)）：
    - `skills/univer-embed/SKILL.md` → `skills/univer/references/embed.md`
    - `skills/univer-cross-unit-formula/SKILL.md` → `skills/univer/references/cross-unit-formula.md`
  - 在 [skills/univer/SKILL.md](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/skills/univer/SKILL.md) 中用相对 Markdown 链接指向这两个文件，让模型仅在涉及 Embed 或跨 Unit 公式时读取。
  - 从 [src/host/skills/plugin.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/skills/plugin.ts) 与 [DEFAULT_ACTIVATION_SKILLS](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/config.ts#L106-L119) 中移除这两个独立注册项。
  - > **兼容性**：若用户旧配置在 `activationSkills` 中显式列了旧名称，[resolveActivationSkills](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/config.ts#L222-L234) 仅校验 kebab-case 格式，不会报错，可自然向后兼容。

**实施结果**：两个目录经 `git mv` 下沉为 `skills/univer/references/embed.md` 与 `skills/univer/references/cross-unit-formula.md`，YAML frontmatter 已剥离，开头改为「Read this after loading `univer`」；`src/host/skills/plugin.ts` 的 `DEFINITIONS` 与 [DEFAULT_ACTIVATION_SKILLS](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/config.ts) 同步为 10 项。`skills/univer-base/SKILL.md` 中指向旧技能名的互引改指 `references/cross-unit-formula.md`。代价是这两个专题不再能经 `/univer-embed`、`/univer-cross-unit-formula` 直接触发，统一经 `/univer` 进入。

#### 1.2 消除 `office-*` 三跳冗余
- **现状**：4 个 `office*` Skill（`office` / `office-docx` / `office-pptx` / `office-xlsx`）以 `BUNDLED_SKILL_RANK - 1` 遮蔽 DSH 自带 `dsh-office`，当前正文只是一段 10 行跳板，要求模型先调 `skill(univer)` 再调 `skill(univer-sheet)`，形成 3 跳。
- **改造**：
  - 保留 4 个 `office*` 名称与 `BUNDLED_SKILL_RANK - 1` 抢占机制不变（保证卸载后 DSH 原生技能仍自动恢复）。
  - 精简 [skills/office-xlsx/SKILL.md](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/skills/office-xlsx/SKILL.md)、`office-docx`、`office-pptx`：在正文内直接内联 `univer` 的最小前置工作流（新建/导入到 draft worktree → 编辑 → 校验 → 导出 → ready），**仅需再按需加载对应的单个 Unit skill**（如 `univer-sheet`），将 3 跳压成 2 跳（简单导入/导出甚至 1 跳完成）。

**实施结果**：三个 `office-*` 正文各 24 行，均为「Start here」七步清单（`univer_status` → `univer_worktree` create/reopen → `univer_import` 或 `univer_unit` → 编写 → `univer_inspect` 与只读回读 → `univer_screenshot`/`univer_lint` → `univer_export` → `ready`），不再要求先调 `skill(univer)`；`skills/office/SKILL.md` 只保留到三者的路由。共享契约（worktree 状态、失败码、路径策略）留在 `univer` Skill，正文用一句链接指向，未复制。

#### 1.3 常驻 Catalog 描述压缩（-50%）
- 精简 [src/host/skills/plugin.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/skills/plugin.ts#L13-L74) 中剩余 10 个 Skill 的 `description`，并同步更新对应 `skills/*/SKILL.md` frontmatter（满足 `skills.test.ts` 逐字一致断言）：
  - 每个 `description` 控制在 **120–170 chars**，只保留「触发场景 + 核心边界」，去除长串 API/子功能枚举。
  - 保留 `univer-slide` 中 `skills.test.ts` 断言的 `Use proactively` 等关键触发词。

**实施结果**：10 个 `description` 全部重写，长度 115–179 chars，合计 **1,496 chars**（原 3,184，降 53%），`univer-slide` 保留 `Use proactively` 触发词。`DEFINITIONS` 由 `skills/*/SKILL.md` frontmatter 重新生成，以维持 `skills.test.ts` 的逐字一致断言。

#### 1.4 重型 `SKILL.md` 正文减重（按需外置 `references/`）
- [skills/univer/SKILL.md](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/skills/univer/SKILL.md)（135 行 → 目标 ~75 行）：
  - 移除与 14 个 tool description 高度重复的 `## Tool map` 表格（18 行）和重复的 `univer_api` 搜索细节。
  - 将 `## SVG resources` 详细步骤与 `## Facade execution` 的 Node ESM 示例压缩或外置。
- [skills/univer-slide/SKILL.md](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/skills/univer-slide/SKILL.md)（261 行 / ~4k tok → 目标 ~110 行 / ~1.7k tok）：
  - 将 `Native charts`（34 行）、`Transitions`（16 行）、`Text` 细则（42 行）外置到 `skills/univer-slide/references/`，正文只保留核心流程（SVG 优先 + `univer_lint` + 截图校验）和相对链接索引。
- [skills/univer-doc/SKILL.md](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/skills/univer-doc/SKILL.md)（152 行 → 目标 ~85 行）：
  - 将 `Native charts`（33 行）、`Native images`（26 行）外置到 `skills/univer-doc/references/`。
- `skills/univer-sheet/SKILL.md` 与 `skills/univer-base/SKILL.md`：
  - 将低频专题（OOXML table formulas、Sheet-backed Formula fields）外置到各自的 `references/`。
- **测试同步**：在 [test/integration/skills.test.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/test/integration/skills.test.ts) 中把 `readLinkedReferences()` 校验推广到所有带 `references/` 的 Skill（不仅限于 `univer-board`），确保无死链、无路径逃逸，且原有 API 契约断言（如 Chart Facade）覆盖正文 + 引用的 reference。

**实施结果**：`univer` 135→106 行（删除 `Tool map` 表，改为 `## References` 索引），`univer-slide` 261→133 行（新增 `references/text-and-shapes.md`、`charts.md`、`transitions.md`），`univer-doc` 152→78 行（新增 `references/images-tables-charts.md`）。`univer-sheet`、`univer-base` 未继续外置：现状已足够紧凑，再拆只增加跳转成本。`skills.test.ts` 新增 `indexes every topic reference from the core skill`，按 `readLinkedReferences()` 校验 `references/` 目录与正文链接一一对应、且每个 reference 都提到 `univer_execute`；Chart 契约断言改为对「正文 + 全部 linked references」拼接后匹配。

---

### Phase 2：14 个工具提示词量压缩（零参数破坏）

#### 2.1 原则
- **不改工具名、不改参数名与类型、不合并生命周期工具**，确保现有模型习惯、Client 卡片展示（`presentCall`）、`tools/pre-execute` 审批钩子及所有集成测试零破坏。
- **单点定义（Single Source of Truth）**：一条约束只在最靠近决策的位置写一次，不再在 tool `description`、param `description`、`SKILL.md` 三处重复。

#### 2.2 重点压缩清单（`src/host/tools/definitions/*.ts`）
1. **[api.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/tools/definitions/api.ts)**（当前 ~240 tok 文本，冗余最高）：
   - 同一套 `find`/`show` 规则在顶层 `description`、`action.description`、`queries.description` 重复 3 次 → 顶层一句讲清区别，参数描述压缩到 10 词以内，预计压减 **45%+**。

   - **实施结果**：顶层 891→219 chars（-56%），全文件 891→391 chars（-56.1%）。`action` 为 `'find discovers labels; show names an exact Class.member.'`，`queries` 为 `'find: name keywords; show: exact labels.'`，`unit` 为 `'find only: limit to one Unit type.'`，`limit` 为 `'find only: matches per query, 10 or fewer.'`。为容纳 `host.test.ts` 的逐字断言，顶层保留 `Use find when no relevant class or API label is known`、`to inspect APIs on a known class, show the class itself`、`Each query runs independently`、`find does not interpret intent` 四处原文。
2. **[screenshot.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/tools/definitions/screenshot.ts)**（当前 ~226 tok 文本 / 2,281 chars schema 块）：
   - 保持 14 个参数名不变，但将每个参数描述压缩为极简短语（如 `tileColumns`: `"Contact-sheet columns (with contactSheet & tileRows)."`），去掉重复的 `"Optional ..."` 前缀（JSON Schema 非 `required` 本身已表达可选）。

   - **实施结果**：全文件 762→531 chars（-30.3%）。`pages` 为 `'Doc pages or Slide pages; all by default.'`，`tileColumns`/`tileRows` 为 `'Contact-sheet columns (with contactSheet and tileRows).'`／`...rows (with contactSheet and tileColumns).'`，`region` 为 `'Board capture region.'`，`elementIds` 为 `'Board element IDs.'`，`scale` 为 `'Render scale 0.1-4.'`。参数名与 JSON Schema 结构完全未变。
3. **[execute.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/tools/definitions/execute.ts)**（~157 tok）：
   - 消除顶层与 `code`/`codeFile` 之间关于“二选一 / 多行用 `codeFile`”的重复表述。

   - **实施结果**：全文件 585→351 chars（-40%）。顶层保留唯一一句 `Provide exactly one of code or codeFile.`；`code` 为 `'Inline Facade snippet.'`，`codeFile` 为 `'Facade body file; use for multiline logic.'`，两者不再各自重复互斥关系。`resolveExecutionCode()` 内的运行时错误文案 `'Provide exactly one of code or codeFile.'` 与 `'codeFile is required when code is omitted.'` 保留原样：属错误契约，不是模型侧提示词。
4. **[import.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/tools/definitions/import.ts)**（~147 tok）：
   - 将 `docType` 长达 52 词的说明压缩为 `"DOCX only: traditional (default, preserves page setup) or modern (pageless)."`，细节归口 `univer-doc`。

   - **实施结果**：全文件 528→240 chars（-54.5%），`docType` 终稿为 `'DOCX only: traditional (default, preserves page setup) or modern (pageless).'`。
5. **其余 10 个工具（`export` / `inspect` / `resources` / `compile-svg` / `unit` / `lint` / `print-pdf` / `worktree` / `status` / `new`）**：
   - 统一短化高频样板（`"Workspace-relative or absolute .univer path."` → `".univer file path."`；`"Optional ..."` 去前缀），路径策略统一由 `univer` Skill 声明。

   - **实施结果**：`Workspace-relative or absolute` 19 处降至 0，`Optional ` 前缀 15 处降至 0；所有 `.univer` 路径参数统一压缩为 `'.univer file path.'`（相对/绝对路径规则统一由 `skills/univer/SKILL.md` 声明）。`prompt-budget.test.ts` 已改为直接实例化 14 个工具并通过 `projectToolSchema` 统计运行期真实描述字符数。

---

### Phase 3：Deferred Tool Loading 架构与双兼容设计（降级 + PTC）

#### 3.1 设计目标

**实施结果（Review 闭环后）**：核查 `@deepseek-ai/dsh-agent-loop`、`@deepseek-ai/dsh-session` 与 `@deepseek-ai/dsh-llm` 源码确认：DSH `0.2.2-rc.3` 已将 `when` 门控作为延迟加载的原生驱动器——`when` 翻转时 `dsh-agent-loop` 自动发出 `developer/message`（`tool-addition`），`dsh-llm` 的 `projectToolUpdates` 在支持 `toolUpdate`（`addition-only` / `in-history`）的路由上自动将新增工具投影为 `deferLoading: true` 且不重写前序工具基线。因此移除原先虚构的 `univerDeferredActivation` 端口探测与 `'auto'`/`'deferred'` 档位，`toolDisclosureMode` 收敛为 `'skill-gate' | 'always'`，并独立补齐了 3.3.3 的 PTC 历史事件恢复（`WeakMap` 增量缓存）及配套单测/集成测试。
1. **KV 缓存友好**：当 DSH 宿主支持 Deferred Tool Loading 时，14 个工具以延迟加载方式静态注册，不中途修改前缀 `tools` 列表，彻底消除长对话中途切入 Office 时的 KV Cache 打穿。
2. **老宿主零破坏降级**：当 DSH 宿主（如当前 `0.2.0-rc.1`–`0.2.2-rc.3`）不支持 Deferred Tool Loading 时，自动无缝回退到现有 `when` 门控（`skill-gate`），行为与既有测试 100% 一致。
3. **PTC 模式全兼容（并修复现有重启失忆缺陷）**：无论在 Deferred 模式还是降级 `skill-gate` 模式下，PTC 会话（请求头只含 `run_code`）都能稳定工作，且进程重启/会话恢复/分叉后不丢失解锁状态。

#### 3.2 配置扩展（[src/host/config.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/config.ts)）
新增可选配置项 `toolDisclosureMode`：
- `'auto'`（**默认**）：
  - 若 `skills === false` 或 `activationSkills.length === 0` → 走 `'always'`（完全保持现有常驻语义）。
  - 否则探测宿主 Deferred 能力：支持则走 `'deferred'`，不支持则降级为 `'skill-gate'`。
- `'deferred'`：优先启用 Deferred；若宿主不支持，记一条一次性 warning 并安全降级为 `'skill-gate'`（不阻断插件加载）。
- `'skill-gate'`：强制使用现有 `when` 门控。
- `'always'`：强制 14 个工具常驻披露（适合纯 Office 重度部署，借 Prefix Caching 折扣避免任何延迟或切入开销）。

#### 3.3 抽离独立披露适配层（新增 `src/host/tools/disclosure.ts`）
将当前内联在 [src/host/tools/plugin.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/tools/plugin.ts#L62-L98) 的 `activationGate` 抽离为结构化的披露策略模块，包含 3 个组件：

```mermaid
flowchart TD
    Cfg["resolveDisclosureStrategy(ctx, config)"] --> CheckAlways{"skills=false 或<br/>activationSkills=[] 或<br/>mode='always'?"}
    CheckAlways -->|是| Always["AlwaysStrategy<br/>registration = {}"]
    CheckAlways -->|否| CheckMode{"mode ∈ {auto, deferred}<br/>且宿主支持 Deferred?"}
    CheckMode -->|是| Deferred["DeferredStrategy<br/>静态 deferLoading 注册<br/>+ 宿主事件预热（可选）<br/>+ PTC 适配"]
    CheckMode -->|否| Gate["SkillGateStrategy (降级)<br/>when 门控 + WeakSet<br/>+ Session 事件回放兜底 (修复 PTC)"]
```

1. **宿主能力探测（`detectDeferredToolSupport(ctx)`）**：
   - 检查 `ctx.tools` 是否声明支持 deferred 注册能力（例如能力标识或约定的 `deferLoading` / `deferred` 注册选项元数据；具体字段名将在执行前核对已安装的 `@deepseek-ai/dsh-tools` 类型定义与最新 DSH 规范）。
   - **保守原则**：只有明确探测到宿主支持时才启用 Deferred；任何未知/老版本宿主一律安全回退到 `SkillGateStrategy`。
2. **Deferred 策略（`DeferredStrategy`）**：
   - 将 14 个工具以延迟加载选项注册到 `ctx.tools.register(tool, { deferLoading: true, ... })`（不传会中途翻转的 `when`），避免改动前缀 `tools` 导致 KV 缓存失效。
   - **与 Skill 的协同**：当 `tools/result` 或 `session/event` 命中 `activationSkills` 时，若宿主提供“将指定工具 schema 预热/加载进当前会话”的 API，则主动预加载核心组，省去模型额外一次 `tool_search` 往返；若无该 API，则由模型按宿主原生 `tool_search` / deferred 协议按需拉取。
   - **PTC 兼容**：如果宿主在 PTC 模式下原生支持从 `run_code` 调用 deferred 工具，直接复用；如果宿主在 PTC 模式下忽略 deferred 工具且不暴露给 `run_code`，则在检测到当前 Agent 为 PTC 执行器时，允许通过 `when` 门控兜底解锁，确保 PTC 永远不会出现“工具不可调用”。
3. **降级策略与 PTC 失忆修复（`SkillGateStrategy`）**：
   - 保留现有 `WeakSet<Agent>` + `tools/result` + `session/event`（含 `agent.session === session` 校验）+ `agent/disposed` 清理。
   - **新增 PTC 恢复/分叉兜底（关键修复）**：
     - 当前兜底仅检查 `agent.session.requestHeader?.()?.tools`（对只有 `run_code` 的 PTC 请求头无效）。
     - 新增 `hasActivatedSkillInSession(session, skills)`：使用 `WeakMap<Session, { eventCount: number; activated: boolean }>` 增量缓存检查 `session.snapshotEvents()` 中是否已有：
       - `user/message` 且 `source.kind === 'skill-invocation'` 且 `skills.has(source.name)`；或
       - 成功的 `tool/call` + `tool/result`（`name === 'skill'` 且 `arguments.name ∈ skills` 且 `!isError`）。
     - 这样即使在 **PTC 模式 + 进程重启 / 会话恢复 / 分叉** 场景下，内存 `WeakSet` 丢失后仍可在 O(1) 缓存下立刻恢复解锁，不再要求用户或模型重调一次 skill。
4. **审批与错误边界不变**：

   - **实施结果**：`ctx.effect()` 生命周期、`WeakSet<Agent>`、`tools/result`、`session/event`（含 `agent.session === session` 校验）与 `agent/disposed` 清理全部保留，行为与改造前一致；本次仅把策略解析抽出为 `src/host/tools/disclosure.ts`，并把 `toolDisclosureMode` 四档接入 `src/host/tools/plugin.ts`。
   - `tools/pre-execute`（拦截 `univer_worktree` 的 `merge`/`discard`）和 `withUniverErrorContent` 保持在工具执行层，对 `always` / `deferred` / `skill-gate` / PTC 四种路径完全一致。

---

### Phase 4：测试、文档与双语 README 同步

#### 4.1 自动化测试矩阵
按 [AGENTS.md](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/AGENTS.md) §2 与 §7 执行：
- **单元测试（`test/unit/host/`）**：
  - 更新 `activation-skills.test.ts`（10 个目录对齐）。
  - 新增 `tool-disclosure.test.ts`：覆盖 `toolDisclosureMode` 配置校验、宿主能力探测（支持 vs 不支持）、Deferred 策略降级行为、PTC 历史事件恢复（含 `WeakMap` 增量缓存与 Session 替换防串扰）、工具 schema 体积预算上限检查。
- **集成测试（`test/integration/`，需先 `pnpm run build:lib`）**：
  - 更新 `skills.test.ts`：10 个 Skill 列表、`office-*` 去三跳路由校验、全部带 `references/` 的 Skill 链接完整性校验、卸载恢复校验。
  - 扩展 `skill-activation.test.ts`：补充 **PTC 请求头仅含 `run_code` 时的会话恢复/分叉解锁测试**，以及 **模拟支持 Deferred 宿主时的静态注册与零降级验证**。
  - 运行 `test/integration/host.test.ts` 验证 14 个工具压缩后执行、错误码与审批钩子无回归。
- **质量门禁**：
  - `pnpm run typecheck`
  - `pnpm run lint`
  - `pnpm exec oxfmt --check <modified-files>`
  - `git diff --check`

**实施结果**：本轮实际执行的验证与结论——
- `pnpm run build:lib` 通过；`pnpm run typecheck` 通过（含 `packages/univerfile-sqlite` 的 `tsc -p tsconfig.test.json`）。
- `pnpm run lint` 为 **0 errors / 1033 warnings**，警告均为既有基线，未新增 error。
- `pnpm exec vitest run test/unit test/integration/host.test.ts test/integration/skills.test.ts test/integration/skill-activation.test.ts` → 20 个文件、183 通过、1 跳过。
- `pnpm exec vitest run test/integration/render.test.ts` → 6 通过（含真截图与真 PDF）。
- `pnpm exec oxfmt --check` 对本轮改动文件全部通过；`git diff --check` 通过。
- 计划提到但**未新增**的测试：`activation-skills.test.ts` 改为对齐 10 个目录（已在既有文件内更新，未单列新断言）；PTC 请求头仅含 `run_code` 的会话恢复/分叉解锁测试与「模拟支持 Deferred 宿主」测试**未落地**，因为对应能力在本版宿主不存在，写入会断言一个不存在的通路。当前对应覆盖为 `test/unit/host/tool-disclosure.test.ts`（策略解析、配置校验、探测缺失时的降级理由）与 `test/integration/skill-activation.test.ts`（门控解锁与释放）。

#### 4.2 文档同步（遵循 `AGENTS.md` §1 & §8）
- 更新 [docs/modules/agent-integration.md](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/docs/modules/agent-integration.md)：记录新的 10 Skill 结构、`references/` 分层、`toolDisclosureMode` 策略矩阵、Deferred 探测降级与 PTC 历史恢复机制。
- 同步更新 [README.md](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/README.md) 与 [README.zh-CN.md](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/README.zh-CN.md)：仅更新用户可见的配置表（新增 `toolDisclosureMode`）与技能数量说明（不写入内部实现细节）。

**实施结果**：`docs/modules/agent-integration.md` 已记录 10 Skill 结构、`references/` 分层与 `toolDisclosureMode` 策略矩阵；新增 `docs/modules/tool-disclosure.md` 承载披露策略的完整契约，并由 `docs/architecture.md` 的模块索引指向；双 README 同步了技能数量与 `toolDisclosureMode` 配置项。

---

## 三、原计划的待确认项与结论

1. **DSH 宿主侧 Deferred Tool Loading 接口现状**：已核查。`@deepseek-ai/dsh-tools` 接受 `deferLoading`，`@deepseek-ai/dsh-llm` 的 `projectToolUpdates` 只披露非 deferred 工具，`@deepseek-ai/dsh-agent-loop` 只在活动工具集变化时发 `tool-addition`。缺少激活端口即意味着注册 deferred 工具等于永久不可调用，故 Phase 3 落地为「能力探测 + 自动降级 `skill-gate`」，并按 3.2 保留 `toolDisclosureMode` 四档配置；探测到端口（Cordis 服务 `univerDeferredActivation`，见 [disclosure.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/tools/disclosure.ts)）时的 Deferred 策略仍待后续实现。
2. **`univer_screenshot` 参数形态**：保持**零破坏性文字压缩**，14 个顶层参数名与 JSON Schema 结构未变，未改为嵌套 `target` 对象。
3. **`univer-embed` / `univer-cross-unit-formula` 的 `/slash` 直调**：已按下沉处理，这两个名称不再出现在技能目录中，统一经 `/univer` 进入并按其 `references/` 链接按需读取。

---

## 四、遗留事项

| 事项 | 现状 | 后续动作 |
| --- | --- | --- |
| Deferred 披露本体 | 仅完成探测与降级，`toolDisclosureMode` 四档中 `deferred` 会降级为 `skill-gate` 并记录理由 | 待 DSH 提供 deferred 激活端口后实现 `DeferredStrategy`，并补「模拟支持 Deferred 宿主」的集成测试 |
| PTC 会话恢复/分叉兜底 | 未实现 `WeakMap<Session, ...>` 增量缓存；现有兜底仍只读 `requestHeader()?.tools` | 若出现 PTC 模式下重启失忆的实际报障，再按 3.3.3 落地并补测试 |
| `univer-sheet` / `univer-base` 的 `references/` 外置 | 未做 | 仅在正文继续膨胀时再拆分 |
| 渲染传输降级 | 已实现 WebSocket 失败后按管道重试；重启宿主后复验未触发（走正常 WebSocket），属故障兜底 | 若长期不再复现，可评估保留但不再作为已知缺陷跟踪 |
| `$TMPDIR` 下的 Chrome 临时配置残留 | 修复期间的 37 个失败残留已清理完毕；正常路径不再产生 | 若再次出现批量残留，说明降级路径被反复触发，应优先排查宿主 `ws` 解析 |

---

## 五、验收中发现的宿主缺陷与修复

安装到当前 DSH 后做真机验收时，`univer_screenshot` 与 `univer_print_pdf` 稳定报 `Error: NodeWebSocket is not a constructor`，截图与 PDF 两个能力整体不可用。定位过程与结论：

- Puppeteer 经 `ws` 建立到 Chrome 的 WebSocket，`ws` 的 `exports["."]` 声明了 `browser` 条件，命中该条件时导出的是 `browser.js`——一个只会抛错的桩。DSH 的 profile 解析层把该条件带进了被 link 根下插件的模块解析，于是 `import NodeWebSocket from 'ws'` 拿到非构造函数。
- 复现证据：`node --conditions=browser` 下同一段启动脚本即报 `ws does not work in the browser`；仓库进程内 Puppeteer 一切正常，`test/integration/render.test.ts` 的 6 个用例（含真截图 1.5 s、真 PDF 2.2 s）全部通过，说明这是宿主加载环境问题，不是插件回归。
- 修复方式：新增 [render-transport.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/provider/render-transport.ts) 判定故障类型，[render-browser.ts](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/src/host/provider/render-browser.ts) 在确认属于该传输故障时改用 Puppeteer 的 stdio 管道传输重试；管道不加载 `ws`，其余生命周期（临时配置目录、独立进程清理、`close()` 归并）不变。非传输类故障（可执行文件缺失、启动超时）不重试，避免掩盖真实错误。
- 验证：`node --conditions=browser` 下经该适配器启动成功且触发降级警告，正常条件下不触发警告；`test/unit/host/render-transport.test.ts` 覆盖故障识别与调试参数剥离；`test/integration/render.test.ts` 6 个用例保持通过。契约记入 [渲染与输出](file:///Users/ritian/Desktop/Work/10-Projects/dsh-univer-office/docs/modules/rendering.md)。

### 5.1 重启宿主后的复验结论

重启 DSH 后重新验证，结论需要修正一条：**故障随旧宿主进程消失，降级逻辑在新宿主中未被触发**。

| 验证项 | 结果 |
| --- | --- |
| 新宿主加载的产物 | 重新构建后与 `lib/index.js` 字节一致，降级代码在产物内（`UNIVER_RENDER_WEBSOCKET_FALLBACK` 1 处） |
| Sheet 范围截图 | 成功，528×192，内容正确 |
| Sheet 全表截图 | 成功，2992×1584 |
| Slide 截图 | 成功，1920×1080 |
| Doc 截图 | 成功，1920×455，文字渲染正确 |
| `univer_print_pdf` | 成功，15,243 字节，`%PDF-` 头与 `%%EOF` 尾完整，1 页 |
| `univer_export` 导出 `.xlsx` | 成功，11 个 zip 条目，10 个单元格文本经 `sharedStrings.xml` 核对一致 |
| 实际传输方式 | 每 50 ms 采样 Chrome 命令行共 124 次：`--remote-debugging-port=0` 出现 60 次，`--remote-debugging-pipe` 出现 **0** 次，即走正常 WebSocket |

据此判断：`NodeWebSocket is not a constructor` 是当时那个宿主进程（00:28 启动）的模块解析状态所致，进程重启后不再复现。`render-transport.ts` 的降级通路是**故障兜底**而非日常路径，保留它不影响正常启动；只有当宿主再次把 `ws` 的 `browser` 条件解析进模块时才会介入。

### 5.2 失败尝试留下的临时目录

修复过程中每次失败的启动都会在 `$TMPDIR` 留下一个 `univer-render-profile-{6 位随机串}` 目录，累计 37 个、共 84 MB。这些目录顶层只有 `Default` 与 `VariationsSeedV2`，是 Chrome 临时配置，不含用户数据。清理前确认无进程占用（`pgrep -f 'univer-render-profile'` 为 0），按解析后的绝对路径与 `^univer-render-profile-[A-Za-z0-9]{6}$` 双重校验后删除，全部 37 个匹配，同根下其余 880 个条目未受影响。再跑一遍 `test/integration/render.test.ts`（6 个用例通过）后复查残留仍为 0，确认正常路径不再产生这类残留。

---

## 六、迁移到 DSH 0.2.3 的工具披露模型

### 6.1 背景

`0.2.3-alpha.3` 移除了 `ctx.tools.register(definition, { when })` 的第二个参数：`register(tool: ToolDefinition): () => void` 只接受一个实参，多余的 `{ when }` 被静默丢弃，因此本插件在 0.2.2 时代写的按步门控在新宿主上完全失效——14 个 `univer_*` 工具在第一轮请求就全部进入上下文（实测 `request/header` 中 `univer=14`）。

### 6.2 迁移方案

- `src/host/tools/disclosure.ts`：`resolveDisclosure` 与 `createSessionActivationTracker` 保持原语义；新增 `attachActivation(ctx, config, tools, names): ActivationHandle`，把 `register(..., { when })` 换成私有 `AgentToolRegistry` + `ctx.tools.include()` + 按 Agent 的 `set(agent, names)`。四条通道（成功 `skill` 结果、`skill-invocation` 事件、请求头已含工具名、PTC 请求头 + 会话历史）与 `agent/created` / `agent/disposed` 的处理沿用旧实现，唯一新增逻辑是插件加载前已存在的 Agent 也走同一条 `accepts()` 判定。
- `src/host/tools/plugin.ts`：删除 `activationGate`，`apply()` 按 `resolveDisclosure` 选择注册目标——`skill-gate` 注册进私有注册表，`always` 直接注册进 `ctx.tools`。`univer_screenshot` 因依赖 `attachments` 仍后注册，由 `ActivationHandle.add()` 补进已激活 Agent 的集合。
- 依赖 cohort 从 `0.2.2-rc.3` 整体升到 `0.2.3-alpha.3`，`@deepseek-ai/cordis` 升到 `^4.2.0-alpha.2`；`@deepseek-ai/dsh-tool-executor-native` 在新版本线不存在，换为 `@deepseek-ai/dsh-tool-registry-native`，并新增 `@deepseek-ai/dsh-session-projection` 作为测试依赖（`SystemPrompt` 在新版本 `inject: ['sessionProjections']`）。
- 测试：`admitted()` 从 `ctx.tools.resolve(...)` + `schemas(...)` 改为 `ctx.tools.getAll(agent)`；`@deepseek-ai/dsh-llm/brand` 子路径在新版本不存在，改为从包根导入 `ToolCallId`。

### 6.3 验证结果

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| 类型 | `pnpm run typecheck` | 退出码 0 |
| 静态检查 | `pnpm run lint` | 0 errors / 1034 warnings（均为既有 `consistent-function-scoping` 类告警） |
| 构建 | `pnpm run build:lib` | 成功，产出 `lib/index.js`、`lib/worker-child.mjs`、`lib/client.js`、`lib/telemetry-entry.js` |
| 披露单测 | `vitest run test/unit/host/tool-disclosure.test.ts` | 12/12 通过 |
| 激活集成测试 | `vitest run test/integration/skill-activation.test.ts` | 12/12 通过 |
| Host 集成测试 | `vitest run test/integration/host.test.ts` | 43/43 通过 |
| 技能与遥测 | `vitest run test/integration/skills.test.ts test/integration/telemetry.test.ts` | 34/34 通过 |
| 渲染集成测试 | `vitest run test/integration/render.test.ts` | 失败，原因与本迁移无关 |

`render.test.ts` 的失败点在 Gateway 子进程启动：`ExchangeError: Export usage open failed at open_lock: PermissionDenied (commit status: not_started). Storage directory: /Users/ritian/Library/Application Support/univer-exchange-license.`。实测该目录下 `executions/*.lock` 对当前进程 `openSync(..., 'r+')` 返回 `EPERM`，而同一进程写入工作区内文件正常，说明是 `workspace-write` 沙箱阻止了对 `~/Library/Application Support` 的写入，与工具注册迁移无因果关系。

### 6.4 影响与后续

- 本版本放弃对 `0.2.2` 及更早宿主的支持：`peerDependencies` 收敛到 `^0.2.3-alpha.1`。旧宿主缺少 `include()` 与 `AgentToolRegistry`，无法提供服务。
- 插件仍需重启 DSH 宿主后生效；`lib/` 由 `pnpm run build:lib` 重新生成，不纳入版本控制。
