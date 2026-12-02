# 工具披露策略与缓存稳定机制

本文记录 `univer_*` 工具的披露策略、与 DSH 原生延迟加载管线的衔接方式，以及 PTC 会话的历史激活恢复机制。实现位于 [disclosure.ts](../../src/host/tools/disclosure.ts) 与 [tools/plugin.ts](../../src/host/tools/plugin.ts)。

## 一、DSH 原生延迟披露管线（为什么 `skill-gate` 不需要额外宿主端口）

依赖的 DSH（`0.2.3-alpha.3`）取消了 `register(definition, { when })` 的按步门控，改为按 Agent 分发工具。插件据此把 14 个 `univer_*` 工具注册进一个私有 `AgentToolRegistry`，再用 `ctx.tools.include()` 把它并入 `ctx.tools`；该注册表对每个 Agent 只放行 `set(agent, names)` 显式加过的名字。

1. 非活动步骤中，该 Agent 未出现在任何 `set` 集合里，`getAll(agent)` 返回空，14 个 `univer_*` 工具不出现在初始 `request/header` 中。
2. 当会话加载任一 `activationSkills` 后，下一个步骤开始前插件调用 `set(agent, 14 个名字)`。`dsh-agent-loop` 捕获到该步的活动工具集合新增了 14 个工具，自动向会话日志写入一条包含 14 个 `tool-addition` 块的 `developer/message` 与对应的 `headerSeq`。
3. `dsh-session` 的 `ToolHistoryProjection` 保持初始 `request/header` 的工具列表作为基线，并将该次 `developer/message` 折叠为增量更新记录（`session.toolHistory()`）。
4. `dsh-llm` 的 `projectToolUpdates` 在模型路由声明 `toolUpdate: 'addition-only'` 或 `'in-history'` 时，自动把新增工具声明投影为 `{ ...tool, deferLoading: true }` 并保留尾部 `tool-addition` 块，使新增工具接在缓存历史之后激活，不重写前序工具基线；在未声明 `toolUpdate` 的路由上，则剥离 `deferLoading` 并发送当前完整工具表。

因此，插件无需静态传入 `deferLoading: true` 或额外发明宿主激活端口。

## 二、策略解析

`resolveDisclosure(config)` 将配置项 `toolDisclosureMode` 折算为注册策略：

| 配置值 | 实际策略 | 说明 |
| --- | --- | --- |
| `skill-gate`（默认） | `skill-gate` | 注册进私有 `AgentToolRegistry`，按 Agent 挂载；支持 `toolUpdate` 的路由由 DSH 自动投影为 `deferLoading` + `tool-addition` |
| `always` | `always` | 直接注册进 `ctx.tools`，全部 14 个工具常驻；适合在不支持 `toolUpdate` 的路由上运行重度办公场景，以极低的常驻缓存成本换取 0 次中途缓存打穿 |
| 任意值 + `skills: false` 或 `activationSkills: []` | `always` | 没有可加载的激活技能时门控无意义 |

## 三、会话恢复、分叉与 PTC 兜底

`attachActivation(ctx, config, tools, names)` 维护 `Set<Agent>` 内存标记，并通过四条通道让已激活的 Agent 重新进入集合：

1. 实时监听 `tools/result`（成功的 `skill` 工具调用）与 `session/event`（`user/message` 且 `source.kind === 'skill-invocation'`，并校验 `agent.session === session` 防止同 ID 替换会话串扰）。
2. 原生执行器兜底：检查 `agent.session.requestHeader()?.tools` 是否已声明任一 `univer_*` 工具。
3. PTC 历史事件兜底（`createSessionActivationTracker`）：PTC 请求头仅含 `run_code`，无法从请求头恢复。插件使用按 `Session` 实例隔离的 `WeakMap` 增量缓存扫描 `session.snapshotEvents()`，命中已提交的 `skill-invocation` 或配对的 `tool/call`（`name === 'skill'`）+ 非错误 `tool/result` 即恢复解锁，均摊复杂度 O(1)。
4. 加载前已存在的 Agent：插件加载时遍历 `ctx.agents.list()` 并复用同一条 `accepts()` 判定，同时监听 `agent/created`；`agent/disposed` 负责从集合中移除。

`screenshot` 依赖附件存储，注册时机晚于其余 13 个工具；`attachActivation` 返回的句柄以 `add('univer_screenshot')` 把后注册的名字补进已激活 Agent 的集合，避免向 `set()` 传入未注册名字。

## 四、验证

- 单元测试：[tool-disclosure.test.ts](../../test/unit/host/tool-disclosure.test.ts) 覆盖 `resolveDisclosure` 的模式与边界条件、`Config` 对 `toolDisclosureMode` 的默认值与非法值拒绝，以及 `createSessionActivationTracker` 的用户技能调用、工具调用配对、失败结果过滤、增量缓存、同 ID 会话隔离、fork/replay 种子恢复与无快照会话。
- 集成测试：[skill-activation.test.ts](../../test/integration/skill-activation.test.ts) 通过 `ctx.tools.getAll(agent)` 断言各类激活与隐藏路径，并验证 `always` 首步常驻、`skill-gate` 触发后经 `projectToolUpdates(..., 'addition-only', toolHistory)` 正确产出 `deferLoading: true` 与 `tool-addition`，以及 PTC 请求头仅含 `run_code` 且重载插件清空内存标记后的自动恢复。
