# 维护与贡献

当前是基于上游的维护版，许可状态请先阅读 [NOTICE.md](NOTICE.md)。

1. 使用 Node.js 22.13+（22 LTS）或 24 LTS，运行 `npm ci`。
2. 修改前阅读所在目录的 AGENTS.md。UI 在 `src/ui/`，Zotero 适配在 `src/platform/`，模型会话桥接在
   `scripts/llm-proxy/backends/`。
3. 对行为修改添加有意义的回归检查；样式修改应在真实 Zotero 中验证。
4. 运行 `npm run verify`、`npm run build`、`npm run package`。
5. 不提交生成的 bundle、XPI、真实文献或用户配置。新增截图使用演示内容并标明。

源码使用 TypeScript 严格检查、ESLint、Prettier 和 Vitest。现有 pre-commit 配置可通过
`python3 -m pip install pre-commit detect-secrets` 安装所需工具后使用；推荐放在独立虚拟环境中。

PR 描述说明问题、变更后的行为、验证结果及涉及的 Zotero 版本。UI 变更应提供截图。当前没有稳定的跨平台新增功能验证结论，避免把单个平台结果推广到所有版本。
