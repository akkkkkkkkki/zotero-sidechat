# SideChat for Zotero

1. 阅读论文的时候总是复制粘贴，在几个窗口间跳来跳去？
2. 想阅读时顺便整理笔记，而不是散落在文章各处？
3. 大部分单词都认识，不需要全文翻译；但偶尔遇到看不太懂的词句？

这款 Zotero 插件会完美匹配你的上述需求！

## 安装

把这句话发给 **Codex**：

> 请帮我安装 https://github.com/akkkkkkkkki/zotero-sidechat
> 到本机 Zotero，按照仓库 docs/INSTALL.md 检查依赖、构建安装并配置 Codex 文章聊天，保留已有文献、设置和对话。

安装完成并重启 Zotero 后，打开 PDF →「工具 → SideChat」→ 新建对话即可开始提问。

## 功能概览

1. **侧栏对话**：论文和 AI 对话框在一个界面里，论文划线点击「添加到提问」即可添加到下一次发送。
2. **一键添加笔记**：论文原文或对话结果均可选中点击「插入到笔记光标处」，直接添加到已打开的笔记中；添加的论文原文还能一键跳回原文。
3. **划词翻译**：轻量翻译支持（图中展示为百度翻译免费额度 API）。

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

选中 AI 回答内容，同样可以插入到笔记中的指定位置：

![选中回答插入笔记](docs/assets/insert-answer-note.gif)

### 划词翻译

选中单词自动显示释义，长句点击「翻译」按需翻译：

![划词翻译](docs/assets/selection-translate.png)

## 设置页面

### 文章聊天设置

![文章聊天设置](docs/assets/chat-settings.png)

### 划词翻译设置

![划词翻译设置](docs/assets/translate-settings.png)

## TODO

- [ ] Obsidian 联动
- [ ] ChatGPT 网页端接入

## Acknowledgements

感谢 [Zotero AI Explain](https://github.com/vishnutskumar/zotero-ai-explain) 提供项目基础。
