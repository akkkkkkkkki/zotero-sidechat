# 来源与许可状态

本项目基于 vishnutskumar 的 Zotero AI Explain 开发：

- 上游：https://github.com/vishnutskumar/zotero-ai-explain
- 基线标签：`v0.4.0`
- 基线提交：`20dd91c0c6bee7b2d13854e1ced5ed8f55b3cbe9`
- 原有代码归属上游作者；此处记录基线版本和来源。提交历史的展示方式不改变代码归属。

保留的基础包括：Zotero 插件启动与 UI 适配、provider 设置、模型服务桥接、文献库索引、检索逻辑、已有的测试与构建工具。新增和修改主要包括：独立文章聊天侧栏、多 chat 持久化、Codex 论文会话与按需页面图像、选段追问、笔记光标插入与原文定位、公式与表格渲染、百度划词翻译及其界面。

因此，当前代码应描述为“基于上游的维护/派生版本”，不能描述为从零独立开发。

## 上游许可尚未明确

截至 2026-10-20，在所取用的 v0.4.0 源码及上游仓库首页中未找到明确的开源许可证声明。本文件仅说明来源，不授予上游代码的使用、修改或再分发许可，也不替代原作者的授权。尚未给整个项目添加 MIT、Apache 等许可证；公开再分发前需要确认上游授权。

GitHub 对无许可证仓库及站内查看/fork 权利的说明：
https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository

可向原作者询问：

> I have developed a paper-reading variant based on Zotero AI Explain v0.4.0, adding persistent
> paper chats, note insertion, and selection translation. I would like to share the modified source
> and XPI with attribution and preserved history. I could not find a license in the repository.
> Would you consider adding an open-source license, or clarifying whether and under what terms I may
> redistribute this derivative version?

## 第三方组件

KaTeX 使用其自身的 MIT 许可证。`npm run build`
会把 KaTeX 的 LICENSE 与字体、样式一起放入插件资源中。其他依赖的许可保留在各依赖包中；它们不改变上游插件的许可状态。
