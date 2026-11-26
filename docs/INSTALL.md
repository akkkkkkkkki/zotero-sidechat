# 安装指南

这份说明供 Codex 或手动安装使用。目标是在现有 Zotero 中安装插件并接入本机 Codex，保留用户的文献、笔记、设置和聊天记录。

## 1. 获取仓库

仓库地址：<https://github.com/akkkkkkkkki/zotero-sidechat>。

安装或排查过程中不要索要或输出私钥、API Key、Codex 认证文件。

```bash
git clone https://github.com/akkkkkkkkki/zotero-sidechat.git
cd zotero-sidechat
```

如果已有本地仓库，先检查分支与未提交修改，避免覆盖现有工作。

## 2. 检查依赖

- Zotero：已在 macOS + Zotero 10.0.6 验证。插件声明兼容 8–10，但其他平台与版本需单独验证。
- Node.js：推荐 24 LTS；使用仓库 `.nvmrc`。22 LTS 需至少 22.13。
- Codex CLI（使用 Codex 时）：`codex --version` 可运行，用户已完成登录。
- Poppler：`pdfinfo`、`pdftoppm` 可运行，用于按需读取 PDF 页面图像。

macOS 如已使用 Homebrew，可以通过 `brew install poppler`
安装 Poppler。先检查已有依赖，再按缺失项安装。

当前论文后端使用本机 `~/.codex/auth.json`
的登录状态。若尚未登录或认证仅存于其他位置，让用户通过官方 Codex 登录流程完成配置；不要把认证内容写进项目或对话。具体支持范围见
[使用指南](USAGE.md)。

## 3. 构建

```bash
npm ci
npm run build
npm run verify
npm run package
```

安装包位于 `dist/zotero-sidechat-v<版本号>.xpi`，扩展 ID 为
`zotero-sidechat@akkkkkkkkki.github.io`，界面名称为 SideChat for Zotero。

## 4. 安装到 Zotero

在 Zotero「工具 → 插件」中，通过齿轮菜单选择「从文件安装插件」，打开生成的 XPI。完全退出并重新打开 Zotero 后加载。

如果此前通过开发目录安装过插件，先检查实际安装位置并备份现有插件文件，再更新原安装或迁移到 XPI 安装；不要同时注册两份。不要删除 Zotero
profile、数据库或聊天目录，也不要强制结束正在写入数据的 Zotero 进程。

如果本机曾安装过旧扩展 ID（`zotero-ai-explain@vishnutskumar.github.io`）的本地构建或原版 Zotero AI
Explain，请先在插件管理页禁用或移除旧条目，避免两份侧栏同时启用；原有聊天记录与设置路径会自动保留。

## 5. 配置并验证文章聊天

1. 打开 PDF，从右侧聊天图标或「工具 → SideChat」打开面板。
2. 在输入框「… → 更多设置 → 连接与模型」选择 Codex（本机登录）或自定义 API，填写模型配置并保存。
3. 需要排查本机服务时，进入「高级设置 → 连接诊断」，查看状态、启动或重启服务；Node 路径和端口位于其中的「服务配置」。
4. 新建对话后，可在输入框底部选择当前聊天的模型与思考强度。
5. 用户同意使用该论文进行模型问答后，发送一个简短问题，确认能收到回答；重新打开同一文章，确认对话保留。

如果使用第三方 API，在「输入框 …
→ 更多设置」选择自定义 OpenAI 兼容接口并填写地址、Key 和模型，步骤见
[模型与阅读设置](PAPER-SETTINGS.md)。这种方式不需要登录 Codex；读取本地 PDF 文件/页面仍使用 Node 桥接服务，渲染页面需要 Poppler。

文章聊天不需要建立全库向量索引。翻译为可选功能，不配置百度凭据也能完成安装和聊天。

安装结束后告诉用户：安装位置、实际完成的验证、是否需要重启以及尚未完成的登录步骤。不要在尚未验证时声称模型连接成功。
