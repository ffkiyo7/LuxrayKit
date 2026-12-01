# AGENTS.md — Agent 工作规则

适用于在本仓库工作的所有 coding agent（Codex / Claude Code 等）。

工程事实（架构、数据流、Worker、脚本、部署）以 [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md) 为权威来源，按需阅读。本文件只收录**推断不出、且改错代价高**的规则——本文件每次会话全量载入，请保持精简，细节一律沉到开发指南。**禁止**用 `@path` 语法导入开发指南等大文件（会把整份文件塞进每个会话），普通 Markdown 链接即可。

## 1. 业务机制（勿按主线宝可梦知识"纠正"）

- **Champions SP 不是主线 EV**：每项 0–32、总计上限 66（`src/lib/statPoints.ts`）；速度为 `floor((种族值 + SP + 20) × 性格修正)`（`src/lib/calculations.ts`）。这是已确认的固定机制，不要向主线 EV / IV / 等级公式"纠偏"。
- **Regulation 与 Season 是两条独立时间轴**：规则（M-A / M-B…）决定可用池子，赛季（M-1…）是排位周期。一律读 `src/data/schedule.ts` 与 `src/data/seed/regMA/metadata.ts` 的 `currentRuleSet`，**不要在任何地方硬编码当前赛季或规则**。
- **`regMA/` 是历史目录名**，与当前规则无关（承载的是 `currentRuleSet` 对应的当前规则数据）。
- **产品边界**：伤害计算保持"实验性近似"，不要扩展成战斗流程模拟器。详见 `docs/product/PRODUCT_SCOPE_AND_TOOL_BOUNDARIES.md`。

## 2. 部署与数据红线

- **合并进 `main` 即上线**：部署只走 Cloudflare Workers Builds。`main` 由 ruleset 保护（只能经 PR 合并，必需 check 为 test 与 visual）。GitHub Actions 只做 CI、daily auto-merge 与每周队伍库刷新 PR，不部署；auto-merge 仅限 `automation/pokedb-environment-refresh` 与 `automation/vgcpastes-team-refresh` 两个分支、且只改生成数据文件的 PR。自动化推送与合并用仓库 GitHub App 的 token，不用 `GITHUB_TOKEN`（见 DEVELOPER_GUIDE）。
- **preview 与生产共享同一 KV namespace**：在 preview 上一律把 KV 当生产数据，只读。
- **IndexedDB 库名 `pokemon-champions-assistant` 永不可改**（改名 = 老用户本地数据全丢）。

## 3. PR 与验证

- Agent 创建的功能 PR **默认 Draft**，除非用户明确要求 ready for review。
- 提交前至少跑 `npm test`；涉及前端行为的改动跑 `npm run build`（含 `tsc -b` 全量类型检查）。
- **视觉回归是 CI-only**：开发在 macOS，本机无法产出 Linux 基线（且 Playwright 快照名只带平台不带架构，arm64 会静默覆盖 CI 的 amd64 基线）。校验靠 CI 的 `visual` 阻塞门禁，重建走 `gh workflow run visual-baseline.yml --ref <当前分支>`。
- 视觉用例吃冻结数据（fixture + 固定时钟），**不要为了"让截图跟上最新数据"去改用例或放宽阈值**——这层解耦是为了让日常数据刷新不卡住 auto-merge。
- **视觉改动由用户肉眼验收**：凡涉及视觉的改动，Agent 交付时说明改了哪些页面 / 状态、怎么看到（路由 + 操作步骤），由用户自己看。验收环境就是 preview：push 任意非 `main`、非 `automation/` 分支 → 影子 Worker 构建 → 预览链接自动推到 Discord `luxraykit-dev`（链接形如 `<分支 slug>-luxraykit-app-preview.ffkiyo7.workers.dev`，同一分支地址固定；preview 无留言箱 DO，留言接口恒 503）。**禁止**用 computer use、浏览器截图或临时 Playwright 脚本自行"验收"视觉；也不要为视觉改动新增回归用例——基线保持少而稳，只有用户明确要求时才增删。

## 4. 文件操作规范

- 修改文件内容时，Codex 使用 `apply_patch`，Claude Code 使用 `Edit`。仅当改动可以用同一条规则机械地应用于大量文件（通常 ≥10 个）时，才编写 Python 脚本，脚本执行后必须用 `git diff` 检查结果；少量文件、各处改动内容不同，一律逐个使用编辑工具。
- Bash 只用于文件系统操作（mv / mkdir / chmod）、文本搜索和运行测试；禁止使用 `sed` 或 heredoc 修改文件内容。
- 读取文件使用专用的查看或读取工具（如 `View` / `Read`），不要使用 `cat`。

## 5. 生成产物

带 `Auto-generated` 头的文件、`src/data/speedTiers.ts`、`src/data/external/vgcpastes/**`、`src/data/external/pokeapi/**`、`public/data/pokedb/*.json`、Worker 类型声明等均由 `scripts/` 或 wrangler 生成：**改脚本，不手改产物**（对应命令见 `package.json` 的 `data:*` / `worker:*`）。

**例外**：`src/data/external/` 下的两个 `.ts` 名称映射（`pokedbItemNameMap.ts` / `pokedbResourceKeyMap.ts`）**没有生成脚本，就是手写的**——PokeDB 用日文名报道具/招式，映射只能人工确认。缺映射会触发 Worker 零容忍审计（`workerStatus` 变 degraded），补一行即可；`dataAudit.test.ts` 有门禁保证 Mega 石不漏。

## 6. 进度文档

`docs/plans/` / `docs/progress/` 里的任务状态用统一符号：清单 `[ ]` / `[x]` / `[-]`；表格状态列与 `- ✅ xxx` 列表用 ✅ 完成 / ❌ 取消 / 🚧 进行中 / 🎮 待验 / ⬜ 未开始，符号放最前、后接依据（commit / 日期）。完成项的删除线按 `strike-done` 脚本的判定加（它会列出该划哪几行），不自己数 `~~`。
