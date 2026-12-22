# superpowers-viewer

纯本地、无数据库、无登录的 **GitHub Actions / PaaS 构建日志风格** 研发流水线可视化面板。

> **定位说明**：本项目用于可视化你自己的定制多工具研发流水线（Codex、Grok Build、Otty、Git、测试与审查脚本等）。所有项目配置、运行状态、步骤日志与产物均收敛在本仓库的 `workspace/` 目录下，**不会扫描外部代码仓库，也不会耦合或读取原版 `obra/superpowers` 的目录约定**。

## 快速开始

```bash
bun install
bun run dev
```

启动后访问 `http://localhost:3000`（默认中文，支持右上角切换中/英文与浅色/深色主题）。

## 本地工作区结构

真实本地运行保存在 `workspace/`（已加入 `.gitignore`，不污染 Git）；同时内置了只读的 `examples/demo-workspace/` 示例数据，界面中以 **本地 / 示例** 标签明确区分。

可通过环境变量 `FLOW_VIEWER_WORKSPACE`（或 `SP_VIEWER_WORKSPACE`）覆盖本地工作区路径。

```text
workspace/
└── projects/
    └── <project-slug>/
        ├── project.json                  # 可选：项目名称、自定义阶段列表、关联仓库路径元信息
        └── runs/
            └── <run-id>/
                ├── status.json           # 运行与步骤状态（原子写入）
                ├── steps/
                │   └── <step-id>.log     # 步骤日志（支持 ANSI 彩色与关键词筛选）
                └── artifacts/
                    └── <name>.md         # 产物文档（Markdown / Diff / Text 安全预览）
```

### 自定义阶段（Flexible Stages）

每个项目可以在 `project.json` 或单次运行的 `status.json` 里定义任意阶段（例如 `triage`、`plan`、`worktree`、`execute`、`review`、`verify`、`e2e`、`accept`、`ship` 等）；未显式配置时，面板会按 `steps[].stage` 出现顺序动态生成阶段流水线图。

## 使用 `scripts/sp-log.mjs` 写入真实运行

零外部依赖的 Node CLI，任何 Agent 或终端脚本都可直接调用（`status.json` 采用临时文件 + 原子 `rename` 写入，配合 SSE 自动刷新面板）：

```bash
# 1. 初始化一次流水线运行
node scripts/sp-log.mjs init \
  --project ai-fmv \
  --run 2026-12-22-subtree-fix \
  --title "修复子树导出与回归验证" \
  --branch test \
  --actor "Codex + Git"

# 2. 开始一个自定义阶段步骤
node scripts/sp-log.mjs start \
  --project ai-fmv \
  --run 2026-12-22-subtree-fix \
  --step 01-verify \
  --stage verify \
  --stage-label "回归验证" \
  --title "运行 Vitest 与 Biome" \
  --tool vitest

# 3. 追加日志（支持 --text 或管道 stdin）
node scripts/sp-log.mjs append \
  --project ai-fmv \
  --run 2026-12-22-subtree-fix \
  --step 01-verify \
  --text "PASS 532 tests"

# 4. 挂载 Markdown/Diff 产物（可选）
node scripts/sp-log.mjs attach-artifact \
  --project ai-fmv \
  --run 2026-12-22-subtree-fix \
  --step 01-verify \
  --name report.md \
  --text "# 验证报告\n\n- [x] Vitest 全部通过"

# 5. 结束步骤与整条运行
node scripts/sp-log.mjs finish \
  --project ai-fmv \
  --run 2026-12-22-subtree-fix \
  --step 01-verify \
  --status pass \
  --exit-code 0 \
  --summary "532 tests passed"

node scripts/sp-log.mjs run-status \
  --project ai-fmv \
  --run 2026-12-22-subtree-fix \
  --status pass \
  --summary "全部验证通过"
```

## 常用开发命令

```bash
bun run lint        # Biome 检查
bun run format      # Biome 自动格式化
bun run test        # Vitest 单元测试
bunx tsc --noEmit   # TypeScript 类型检查
bun run build       # Next.js 生产构建
```
