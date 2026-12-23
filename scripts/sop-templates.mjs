/**
 * Standard SOP templates for superpowers-viewer runs.
 *
 * Adapted from obra/superpowers workflow discipline (brainstorming,
 * writing-plans, using-git-worktrees, executing-plans, requesting-code-review,
 * verification-before-completion, finishing-a-development-branch) for the
 * multi-tool Jarvis / Otty / Codex / grok / Git / Test / Tana / Feishu flow.
 * Zero dependencies.
 */

export const DEFAULT_SOP_TEMPLATE = 'standard'

function stage(
  order,
  key,
  label,
  stepTitle,
  defaultTool,
  superpowersRef,
  description,
  checklist,
) {
  return {
    key,
    label,
    order,
    description,
    superpowersRef,
    defaultTool,
    stepId: [String(order).padStart(2, '0'), key].join('-'),
    stepTitle,
    checklist,
  }
}

const TAIL_STAGES = {
  verify: (order = 6) =>
    stage(
      order,
      'verify',
      '测试校验',
      '运行单测、Biome、tailwind:lint、typecheck 与 git diff --check',
      'test',
      'verification-before-completion',
      '单测、Biome、tailwind:lint、typecheck 与 git diff --check，保留真实输出',
      [
        '运行定向/全量单测并记录通过数',
        '运行 Biome（lint）与 tailwind:lint',
        '运行 typecheck（tsc --noEmit）',
        '运行 git diff --check',
        '区分本次引入的问题与既有问题，不得虚报通过',
      ],
    ),
  accept: (order = 7) =>
    stage(
      order,
      'accept',
      '验收总结',
      '产出验收总结并等待用户确认',
      'jarvis',
      'receiving-code-review',
      '产出 artifacts/final-report.md，等待用户确认是否合并推送',
      [
        '汇总根因/方案、改动文件、验证结果与提交 SHA',
        '写入 artifacts/final-report.md 并 attach-artifact',
        '明确标注“待用户确认是否合并推送”，不得自行 push',
      ],
    ),
  ship: (order = 8, label = '合并推送') =>
    stage(
      order,
      'ship',
      label,
      '经用户授权后提交、推送并合并，核验远端 SHA',
      'git',
      'finishing-a-development-branch',
      '经用户授权后 commit / push / merge 或 cherry-pick，并核验远端 SHA',
      [
        '确认已获得用户明确授权',
        '推送同名远程分支（勿误推 origin/main）',
        '合并或 cherry-pick 到目标分支，冲突需如实记录',
        '用 git ls-remote 核验远端 SHA',
      ],
    ),
  sync: (order = 9) =>
    stage(
      order,
      'sync',
      '状态同步',
      '同步 Tana 与飞书 Agent’s log',
      'jarvis',
      'custom closure',
      '已验证推送后同步 Tana「已完成」与飞书 Agent’s log',
      [
        '确认 ship 已完成且远端 SHA 已核验',
        'Tana：任务移至「已完成」并追加完成记录',
        '飞书：向 Agent’s log 增量追加本次记录并读回核对',
      ],
    ),
}

export const SOP_TEMPLATES = {
  standard: {
    name: 'standard',
    label: '标准 SOP（9 阶段）',
    description:
      '默认流程：需求核对 → 方案设计 → 工作区 → 终端执行 → 代码审查 → 测试校验 → 验收总结 → 合并推送 → 状态同步',
    stages: [
      stage(
        1,
        'triage',
        '需求核对',
        '明确目标、范围、关联工单与基线分支',
        'jarvis',
        'brainstorming',
        '明确目标、范围、关联工单与基线分支',
        [
          '记录任务来源与关联工单',
          '确认目标与不在范围内的事项',
          '核对基线分支及最新 SHA',
        ],
      ),
      stage(
        2,
        'design',
        '方案设计',
        '产出方案与验收标准',
        'jarvis',
        'writing-plans',
        '产出方案与验收标准至 artifacts/plan.md',
        [
          '拆解实现步骤与涉及文件',
          '写明验收标准与验证命令',
          '写入 artifacts/plan.md 并 attach-artifact',
        ],
      ),
      stage(
        3,
        'worktree',
        '工作区',
        '创建独立 worktree/分支并准备预览服务',
        'git',
        'using-git-worktrees',
        '创建独立 worktree/分支、安装依赖与起预览服务',
        [
          '基于最新基线创建独立 worktree 与分支',
          '安装依赖',
          '启动预览服务并记录端口（可绑定 Otty 窗格）',
        ],
      ),
      stage(
        4,
        'execute',
        '终端执行',
        'Otty 终端 Agent 执行实现',
        'codex',
        'executing-plans / subagent-driven-development',
        'Otty 终端 Agent（codex / grok）执行实现并实时绑定窗格',
        [
          '在 Otty 中启动终端 Agent，并用 --otty-tab / --otty-pane 绑定窗格',
          '按方案实现，过程日志实时 append',
          '只做本地提交，不 push、不合并',
        ],
      ),
      stage(
        5,
        'review',
        '代码审查',
        '核对 git diff 范围、边界与副作用',
        'codex',
        'requesting-code-review',
        '核对 git diff 范围、边界与副作用',
        [
          '检查 git diff 是否只包含预期改动',
          '检查边界条件与副作用',
          '记录审查结论或需修复项',
        ],
      ),
      TAIL_STAGES.verify(),
      TAIL_STAGES.accept(),
      TAIL_STAGES.ship(),
      TAIL_STAGES.sync(),
    ],
  },
  bugfix: {
    name: 'bugfix',
    label: '缺陷修复 SOP（9 阶段）',
    description:
      '缺陷流程：缺陷复现 → 根因与方案 → 隔离分支 → 终端修复 → 回归审查 → 测试校验 → 验收总结 → 合并推送 → 状态同步',
    stages: [
      stage(
        1,
        'triage',
        '缺陷复现',
        '复现缺陷并核对工单、旧分支与最新基线',
        'jarvis',
        'systematic-debugging',
        '复现缺陷，确认工单范围、旧分支与最新基线分支差异',
        [
          '记录缺陷现象与复现步骤',
          '核对关联工单与历史修复分支',
          '确认缺陷在最新基线分支仍存在',
        ],
      ),
      stage(
        2,
        'design',
        '根因与方案',
        '定位根因并产出修复方案与回归测试点',
        'jarvis',
        'systematic-debugging / writing-plans',
        '定位根因，产出修复方案、修改边界与回归测试点至 artifacts/plan.md',
        [
          '定位根因而非仅处理表象',
          '写明修改边界与回归测试点',
          '写入 artifacts/plan.md 并 attach-artifact',
        ],
      ),
      stage(
        3,
        'worktree',
        '隔离分支',
        '基于最新基线创建隔离 worktree/分支',
        'git',
        'using-git-worktrees',
        '基于最新基线创建独立 worktree/分支，保留旧修复分支，安装依赖与起预览服务',
        [
          '基于最新基线创建新 worktree 与分支',
          '不覆盖、不删除旧修复分支',
          '安装依赖并启动预览服务（可绑定 Otty 窗格）',
        ],
      ),
      stage(
        4,
        'execute',
        '终端修复',
        'Otty 终端 Agent 修复缺陷并补充回归测试',
        'codex',
        'test-driven-development / executing-plans',
        'Otty 终端 Agent（codex / grok）修复缺陷、补充回归测试并实时绑定窗格',
        [
          '先补失败的回归测试，再修复',
          '用 --otty-tab / --otty-pane 绑定终端窗格',
          '只做本地提交，不 push、不合并',
        ],
      ),
      stage(
        5,
        'review',
        '回归审查',
        '审查修复 diff、遗漏点与回归风险',
        'codex',
        'requesting-code-review',
        '核对 git diff 范围、同类遗漏点、边界与副作用',
        [
          '检查 git diff 是否只包含预期修复',
          '排查同类遗漏点',
          '评估回归风险并记录结论',
        ],
      ),
      TAIL_STAGES.verify(),
      TAIL_STAGES.accept(),
      TAIL_STAGES.ship(),
      TAIL_STAGES.sync(),
    ],
  },
  ui: {
    name: 'ui',
    label: 'UI 优化 SOP（8 阶段）',
    description:
      'UI 流程：需求核对 → 视觉方案 → 预览工作区 → 终端实现 → 视觉审查 → 测试校验 → 验收总结 → 提交合并',
    stages: [
      stage(
        1,
        'triage',
        '需求核对',
        '明确 UI 目标、参考风格与范围',
        'jarvis',
        'brainstorming',
        '明确 UI 目标、参考风格、涉及页面与基线分支',
        ['记录 UI 目标与参考风格', '确认涉及页面与组件', '核对基线分支'],
      ),
      stage(
        2,
        'design',
        '视觉方案',
        '产出视觉与交互方案及验收标准',
        'jarvis',
        'writing-plans',
        '产出布局、视觉细节、交互动效与验收标准至 artifacts/plan.md',
        [
          '写明布局、视觉细节与动效要求',
          '注明 prefers-reduced-motion 等可访问性要求',
          '写入 artifacts/plan.md 并 attach-artifact',
        ],
      ),
      stage(
        3,
        'worktree',
        '预览工作区',
        '准备预览工作区与开发服务',
        'git',
        'using-git-worktrees',
        '准备独立工作区/分支，安装依赖并启动预览服务',
        [
          '准备工作区与分支',
          '启动预览服务并记录端口（可绑定 Otty 窗格）',
          '避免与正在运行的构建冲突',
        ],
      ),
      stage(
        4,
        'execute',
        '终端实现',
        'Otty 终端 Agent 实现 UI 改动',
        'codex',
        'executing-plans / subagent-driven-development',
        'Otty 终端 Agent（codex / grok）实现 UI 改动并实时绑定窗格',
        [
          '用 --otty-tab / --otty-pane 绑定终端窗格',
          '按视觉方案实现，过程日志实时 append',
          '只做本地提交，不 push、不合并',
        ],
      ),
      stage(
        5,
        'review',
        '视觉审查',
        '审查视觉还原、交互细节与响应式表现',
        'jarvis',
        'requesting-code-review',
        '核对视觉还原、交互/动效细节、响应式与明暗主题表现',
        [
          '对照参考风格检查视觉还原',
          '检查交互与动效细节、明暗主题',
          '检查 git diff 范围与副作用',
        ],
      ),
      TAIL_STAGES.verify(),
      TAIL_STAGES.accept(),
      TAIL_STAGES.ship(8, '提交合并'),
    ],
  },
}

export function listSopTemplates() {
  return Object.values(SOP_TEMPLATES)
}

export function getSopTemplate(name = DEFAULT_SOP_TEMPLATE) {
  const key = name ?? DEFAULT_SOP_TEMPLATE
  const template = Object.hasOwn(SOP_TEMPLATES, key) ? SOP_TEMPLATES[key] : null
  if (!template) {
    throw new Error(
      'Unknown SOP template "' +
        key +
        '" (available: ' +
        Object.keys(SOP_TEMPLATES).join(', ') +
        ')',
    )
  }
  return template
}

/** Stage definitions as stored in project.json / status.json. */
export function toStageDefinitions(stages) {
  return stages.map((s) => ({
    key: s.key,
    label: s.label,
    order: s.order,
    description: s.description,
    superpowersRef: s.superpowersRef,
    defaultTool: s.defaultTool,
    stepId: s.stepId,
    stepTitle: s.stepTitle,
    ...(Array.isArray(s.checklist) ? { checklist: s.checklist } : {}),
  }))
}
