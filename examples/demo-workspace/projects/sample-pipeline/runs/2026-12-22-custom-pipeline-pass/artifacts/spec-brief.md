# 自定义流水线可视化方案摘要

> 本文件为内置示例产物，展示 Markdown 产物预览能力。

## 核心目标

- [x] 像 GitHub Actions / PaaS 构建面板一样展示阶段状态条与每步折叠日志
- [x] 数据完全收敛在 `workspace/projects/<slug>/runs/<run-id>/`，不扫描外部仓库
- [x] 支持每个项目按实际研发流程自由定义阶段（`project.json` / `status.json`）

## 阶段契约

| 阶段      | 工具               | 输出产物         |
| --------- | ------------------ | ---------------- |
| `triage`  | brainstorming      | `spec-brief.md`  |
| `execute` | codex / grok-build | `steps/*.log`    |
| `verify`  | test / biome / tsc | 真实退出码与日志 |
