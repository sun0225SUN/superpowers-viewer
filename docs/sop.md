# 标准 SOP 流程（基于 superpowers）

本项目的流水线看板以**任务（Run）**为单位记录过程。为避免新任务临时只凑几个步骤，这里把一套基于 [obra/superpowers](https://github.com/obra/superpowers) 工程纪律的**标准 SOP** 固化到 `scripts/sop-templates.mjs`，并由 `scripts/sp-log.mjs` 在创建任务时自动预填全部阶段（未开始的阶段显示为 `pending`）。

## 与 superpowers 的关系

- **借鉴的是流程纪律**：先澄清需求、再写方案、隔离工作区、按计划执行、代码审查、用真实证据验证、收尾交付。每个阶段都标注了对应的 superpowers 技能（`superpowersRef`）。
- **不做目录耦合**：所有数据只写入本项目的 `workspace/projects/<project>/runs/<run>/`（`status.json`、`steps/*.log`、`artifacts/*`），不扫描、不依赖任何外部仓库的 `docs/superpowers/` 或 `.superpowers/`。
- **适配多工具协作**：阶段的默认执行方覆盖 Jarvis、Otty、Codex / grok、Git、Test、Tana、Feishu，并支持把 Otty 终端窗格绑定到步骤上实时查看。

## standard：标准 9 阶段（默认）

| #   | 阶段               | superpowers 参考                                  | 执行方                 | 产出                                                             | 门禁规则                                                     |
| --- | ------------------ | ------------------------------------------------- | ---------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------ |
| 1   | `triage` 需求核对  | `brainstorming`                                   | Jarvis                 | 目标、范围、关联工单、基线分支与 SHA                             | 范围与基线未确认不进入方案设计                               |
| 2   | `design` 方案设计  | `writing-plans`                                   | Jarvis                 | `artifacts/plan.md`（方案 + 验收标准）                           | 必须有可验证的验收标准                                       |
| 3   | `worktree` 工作区  | `using-git-worktrees`                             | Git / Otty             | 独立 worktree 与分支、依赖、预览服务端口                         | 不在主工作区直接改动；可绑定 Otty 运行窗格                   |
| 4   | `execute` 终端执行 | `executing-plans` / `subagent-driven-development` | Otty + Codex / grok    | 实现代码、本地提交、实时日志                                     | 只做本地提交；绑定 `--otty-tab` / `--otty-pane`              |
| 5   | `review` 代码审查  | `requesting-code-review`                          | Codex / grok / Jarvis  | 审查结论（diff 范围、边界、副作用）                              | 有问题回到终端执行修复                                       |
| 6   | `verify` 测试校验  | `verification-before-completion`                  | Test                   | 单测、Biome、`tailwind:lint`、typecheck、`git diff --check` 输出 | 没有真实输出不得标记通过；区分既有问题                       |
| 7   | `accept` 验收总结  | `receiving-code-review`                           | Jarvis                 | `artifacts/final-report.md`                                      | 等待用户确认是否合并推送                                     |
| 8   | `ship` 合并推送    | `finishing-a-development-branch`                  | Git                    | 远程分支、目标分支合并/cherry-pick 后的远端 SHA                  | **未经用户明确授权不得 ship**；推送后用 `git ls-remote` 核验 |
| 9   | `sync` 状态同步    | 自定义收尾                                        | Jarvis + Tana + Feishu | Tana「已完成」、飞书 `Agent's log` 增量记录                      | **仅在 ship 完成且远端已核验后同步**；未推送不得标记已完成   |

## 预设模板

| 模板               | 阶段数 | 阶段                                                                                                                                                          |
| ------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `standard`（默认） | 9      | 需求核对 → 方案设计 → 工作区 → 终端执行 → 代码审查 → 测试校验 → 验收总结 → 合并推送 → 状态同步                                                                |
| `bugfix`           | 9      | 缺陷复现 → 根因与方案 → 隔离分支 → 终端修复 → 回归审查 → 测试校验 → 验收总结 → 合并推送 → 状态同步（参考 `systematic-debugging` + `test-driven-development`） |
| `ui`               | 8      | 需求核对 → 视觉方案 → 预览工作区 → 终端实现 → 视觉审查 → 测试校验 → 验收总结 → 提交合并                                                                       |

查看全部模板：

```bash
node scripts/sp-log.mjs templates
node scripts/sp-log.mjs templates --json
```

## 阶段来源优先级（`init`）

1. 显式 `--template <standard|bugfix|ui>`
2. `project.json` 中非空且合法的 `stages`
3. 默认 `standard`

`--empty` 可创建没有任何预填步骤的任务。对已有步骤的任务再次 `init` 不会覆盖已有步骤。

## 常用命令

```bash
# 1. 创建项目并写入 bugfix 模板阶段
node scripts/sp-log.mjs init-project --project ai-fmv --name ai-fmv --template bugfix

# 2. 创建任务：自动预填全部 SOP 阶段为 pending，并生成带检查清单的占位日志
node scripts/sp-log.mjs init --project ai-fmv --run games-500 --title "GAMES-500 ..." \
  --branch fix/games-500 --actor "Jarvis + Otty + grok"

# 3. 开始某阶段（按 id 匹配；id 不存在时复用同阶段的 pending 预填步骤，不会重复）
node scripts/sp-log.mjs start --project ai-fmv --run games-500 --step 01-triage --stage triage
node scripts/sp-log.mjs append --project ai-fmv --run games-500 --step 01-triage --text "已复现缺陷"
node scripts/sp-log.mjs finish --project ai-fmv --run games-500 --step 01-triage --status pass --summary "..."

# 4. 终端执行：绑定 Otty 实时窗格
node scripts/sp-log.mjs start --project ai-fmv --run games-500 --step 04-execute --stage execute \
  --tool grok --otty-tab t_1a29c7fec38_1 --otty-pane p_1a29c8cb1ea_2

# 后续 start / finish 省略 Otty 参数时，已有 ottyTabId / ottyPaneId 会保留
node scripts/sp-log.mjs finish --project ai-fmv --run games-500 --step 04-execute --status pass

# 5. 不需要的阶段标记为 skipped
node scripts/sp-log.mjs finish --project ai-fmv --run games-500 --step 09-sync --status skipped --summary "无需同步"

# 6. 产物
node scripts/sp-log.mjs attach-artifact --project ai-fmv --run games-500 --step 02-design \
  --name plan.md --from ./plan.md

# 7. 整个任务状态
node scripts/sp-log.mjs run-status --project ai-fmv --run games-500 --status pass --summary "..."
```

UI 类任务可在创建时指定 `--template ui`：

```bash
node scripts/sp-log.mjs init --project superpowers-viewer --run ui-next --title "UI ..." --template ui
```

## 数据约定

- 预填步骤字段：`id`（如 `04-execute`）、`stage`、`stageLabel`、`title`、`tool`、`superpowersRef`、`status: "pending"`、`logFile`。
- 任务的 `status.json` 会记录 `sopTemplate` 与 `stages` 快照，保证流程图按 SOP 顺序展示。
- Otty 绑定：`ottyTabId` 需匹配 `/^t_[A-Za-z0-9_]+$/`，`ottyPaneId` 需匹配 `/^p_[A-Za-z0-9_]+$/`。
- 所有 JSON 写入均使用临时文件 + 原子重命名；项目、任务、步骤名均做路径穿越校验。

## 关联 Agent 会话（关闭终端后仍可查看历史）

Otty 的 `ottyTabId` / `ottyPaneId` 只在终端窗格存在时有效，窗格关闭后就无法再定位。因此步骤还可以绑定执行它的 **agent 会话**：`agentSession: { kind: "codex" | "grok", id, cwd?, boundAt? }`。Codex 与 grok 的会话记录保存在本机磁盘（`~/.codex/sessions/`、`~/.codex/archived_sessions/`、`~/.grok/sessions/`），关闭终端后依然存在。

- **自动识别**：`init` / `start` / `finish` / `bind-session` 带 `--otty-pane` 时，会通过 `otty pane list --json` 读取该窗格的 agent 类型与 `agent_session_id` 并写入 `agentSession`。Otty 不可用、窗格已关闭或窗格里没有 codex/grok 会话时只给出提示，不影响记录。
- **显式指定**：`--agent-session <codex|grok>:<id>`，或 `--agent <codex|grok> --agent-session-id <id>`，适合窗格已经关闭后再补绑。
- **补绑已有步骤**：

```bash
# 使用步骤上已保存的 ottyPaneId 向 Otty 查询会话
node scripts/sp-log.mjs bind-session --project ai-fmv --run games-442-ste-042 --step 04-execute

# 窗格已关闭时显式指定会话
node scripts/sp-log.mjs bind-session --project superpowers-viewer --run ui-motion-polish \
  --step 02-motion-polish --agent-session codex:01a29c8d-4976-76f1-b8dc-c9b17c572d6c
```

`bind-session` 只写入绑定，不修改步骤状态、时间或日志。后续 `start` / `append` / `finish` 省略会话参数时，已有 `agentSession` 会保留。

- **看板展示**：步骤绑定了 `agentSession` 时，终端页默认显示实时 Otty 画面；窗格关闭或连接不可用时自动切换到「历史会话」，也可以手动在「实时终端 / 历史会话」之间切换。没有 `ottyPaneId` 时直接显示历史会话。历史通过只读接口 `GET /api/sessions/<kind>/<id>`（仅限本机访问）读取，输出中的密钥会被脱敏。
