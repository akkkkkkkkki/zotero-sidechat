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

## 安装

把这句话发给 **Codex**：

> 请帮我安装 https://github.com/akkkkkkkkki/zotero-sidechat
> 到本机 Zotero，按照仓库 docs/INSTALL.md 检查依赖、构建安装并配置 Codex 文章聊天，保留已有文献、设置和对话。

安装完成并重启 Zotero 后，打开 PDF →「工具 → SideChat」→ 新建对话即可开始提问。

## TODO

- [ ] Obsidian 联动
- [ ] ChatGPT 网页端接入

## Acknowledgements

感谢 [Zotero AI Explain](https://github.com/vishnutskumar/zotero-ai-explain) 提供项目基础。
