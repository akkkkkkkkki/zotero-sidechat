# SideChat for Zotero

平时读论文时，经常要在 PDF 和 AI 窗口之间来回复制粘贴；做摘录容易散在各处，偶尔遇到拿不准的词句也不想开全文翻译。

所以做了这个留在 Zotero 里的插件，把**侧栏提问、顺手记笔记、轻量查词**放在同一个界面里。

## 功能概览

1. **侧栏对话**：论文与 AI 同屏，划选原文点击「添加到提问」即可追问；支持直接问论文图表，回答附带页码可跳回原文。
2. **顺手记笔记**：PDF 原文或 AI 回答均可选中点击「插入到笔记光标处」，直接写入当前打开的笔记；原文摘录支持一键跳回对应选段。
3. **划词翻译**：轻量的查词与译句支持，不打扰正常阅读（图中演示为百度翻译免费额度 API）。

支持接入本机 **Codex** 或 **OpenAI 兼容 API**；每篇论文支持多个独立对话，记录保存在本地。

## 使用展示

### 划选提问 & 原文定位

选中句子加入提问；点击引用或回答中的页码（如 `第 3 页 ↗`），左侧 PDF 会自动跳回对应选段并高亮：

![划选提问与原文定位](docs/assets/quote-chat.png)

### 直接问图

不用手动截图也能直接询问论文里的图表（同时也支持 `⌘V / Ctrl+V` 粘贴截图提问）：

![直接问图](docs/assets/ask-figure.png)

### 一键插入笔记 & 跳回原文

论文原文和 AI 回答均可选中点击「插入到笔记光标处」写入笔记；原文摘录自带位置标记，`⌘/Ctrl + 点击`
即可跨页跳回对应选段并高亮：

![笔记摘录跳回原文选段](docs/assets/note-jump.gif)

### 划词翻译

选中单词自动显示释义，长句点击「翻译」按需翻译：

![划词翻译](docs/assets/selection-translate.png)

## 设置页面

### 文章聊天设置

![文章聊天设置](docs/assets/chat-settings.png)

### 划词翻译设置

![划词翻译设置](docs/assets/translate-settings.png)

## 安装与前置环境

- **前置环境**：Zotero 8–10、Node.js 22.13+、Poppler（macOS 可运行
  `brew install poppler`）；若使用 Codex 模式需先完成本机 Codex CLI 登录。
- **XPI 安装**：下载 [Releases](https://github.com/akkkkkkkkki/zotero-sidechat/releases) 中的
  `.xpi`（或本地运行 `npm ci && npm run build && npm run package`
  生成），在 Zotero「工具 → 插件 → 齿轮 → 从文件安装插件」导入并重启。
- **Codex 自动安装**：也可以直接让 Codex 按 [安装指南](docs/INSTALL.md)
  自动检查依赖、构建并安装到本机 Zotero。

[详细使用指南](docs/USAGE.md) · [安装指南](docs/INSTALL.md) ·
[模型与阅读设置](docs/PAPER-SETTINGS.md) · [常见问题](docs/TROUBLESHOOTING.md) ·
[数据与隐私](docs/PRIVACY.md) · [更新记录](CHANGELOG.md)

## TODO

- [ ] Obsidian 联动
- [ ] ChatGPT 网页端接入

## Acknowledgements

感谢 [Zotero AI Explain](https://github.com/vishnutskumar/zotero-ai-explain) 提供项目基础。
