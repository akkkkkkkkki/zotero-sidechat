# SideChat for Zotero

边读论文，边在 Zotero 侧栏提问。选中原文或回答可以继续追问，也可以整理进笔记；每篇文章支持多个独立对话，聊天自动保存在本地。

读论文时，在 PDF 阅读器和 AI 对话界面之间来回切换、复制粘贴，总觉得有点麻烦，所以做了这个可以留在 Zotero 里边读边问的插件。

## 效果展示

以下截图使用
**[Mean Flows for One-step Generative Modeling](https://arxiv.org/abs/2505.13447)**，在真实 Zotero 窗口中展示完整的论文与侧栏布局。

### 论文在左，聊天在右

打开 PDF 后，从右侧聊天图标或「工具 → SideChat」进入。可以直接围绕整篇文章提问，不必先划选文字。

示例问题：**MeanFlow 为什么能一步生成？用三点简要解释。**

![MeanFlow 论文与右侧问答面板](docs/assets/meanflow-chat.png)

### 选中原文，添加到提问

在 PDF 中选中想讨论的内容，点击「添加到提问」。选段会以小卡片加入右侧输入框，写好问题后再发送。缩小输入框时，卡片也会同步缩小；悬停可查看完整引用。

![在完整阅读窗口中选择 MeanFlow 原文](docs/assets/meanflow-selection.png)

![原文引用已加入右侧问题输入框](docs/assets/meanflow-quote.png)

### 回答也能继续追问或存入笔记

选中回答中的一段，可以「添加到提问」「插入到笔记光标处」或「复制」。也支持 Ctrl+C / ⌘C。

![选中回答后继续提问或整理笔记](docs/assets/meanflow-answer-selection.png)

### 粘贴截图，直接问图

截图复制后，在输入框按 **⌘V / Ctrl+V**，写下问题再发送。截图按 Fig. 1、Fig.
2 编号，可拖动排序（或选中卡片后按 Alt＋左右方向键），发送时保持相同顺序。缩略图可以移除，也可以只贴图直接发送；每条问题最多 3 张图片，随对话保存在本地。需要使用支持图片的模型；自定义接口请先验证图片能力。

![在 Zotero 侧栏粘贴截图并提问](docs/assets/meanflow-image-paste.png)

## 怎么用

把这句话发给 **Codex**：

> 请帮我安装 https://github.com/akkkkkkkkki/zotero-sidechat
> 到本机 Zotero，按照仓库 docs/INSTALL.md 检查依赖、构建安装并配置 Codex 文章聊天，保留已有文献、设置和对话。

当前仓库为私有仓库，Codex 所在电脑需要有访问权限。安装完成并重启 Zotero 后，打开 PDF →「工具 →
SideChat」→ 新建对话，即可开始提问。顶部可切换、重命名对话；点击垃圾桶并确认即可删除当前对话，文献和笔记会保留。

已验证环境：macOS + Zotero 10.0.6。模型和思考强度可在输入框底部选择；可用选项取决于当前 Codex 账号。

[详细使用指南](docs/USAGE.md) · [安装指南](docs/INSTALL.md) · [常见问题](docs/TROUBLESHOOTING.md)

## 可选：模型与阅读设置

在输入框的「…
→ 更多设置」中配置接入方式、模型、回答偏好和论文阅读范围。支持本机 Codex，以及 OpenAI 兼容格式的 API。

- 每个问题可额外查看的页数支持手动填写 0–16；0 表示不补页。
- 新聊天首次提供的论文内容放在高级设置，支持全文文字、文字加前 N 页图片、文字加全部页面图片。
- 模型和思考强度可在输入框底部切换；生成中修改从下一问生效。

输入支持按连接和模型分别记录。Codex 读取模型信息；兼容 API 可使用测试材料检查，不上传用户论文。服务端会话可减少重复传输，但不代表历史上下文免费。详见[模型与阅读设置](docs/PAPER-SETTINGS.md)。

## 可选：划词翻译

只想快速查单词时，可以单独配置百度翻译，不需要向聊天模型提问。

1. 在百度翻译开放平台开通对应文本翻译服务，准备 **APPID** 和 **API Key**。
2. Zotero「工具 → 划词翻译设置」，填入凭据并开启「启用划词翻译」。
3. 在接口区域点击「测试连接」，确认成功后点击底部「保存」。测试不会保存设置。选中英文单词后可自动显示翻译；长句点击「翻译」。

![Zotero 中的可选划词翻译设置](docs/assets/meanflow-translation-settings.png)

插件调用百度接口的 NMT 机器翻译模式，只发送选中文字。设置中的每月上限是本机请求限制，实际服务额度以百度控制台为准。不配置翻译也能正常使用文章聊天。

## TODO

- [ ] Obsidian 联动
- [ ] ChatGPT 网页端接入

数学公式由 KaTeX 渲染。

[数据与隐私](docs/PRIVACY.md) · [更新记录](CHANGELOG.md) · [开发与维护](docs/MAINTAINING.md)

## Acknowledgements

感谢 [Zotero AI Explain](https://github.com/vishnutskumar/zotero-ai-explain) 提供项目基础。
