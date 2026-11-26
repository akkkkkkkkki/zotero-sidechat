# 仓库维护与发布

## 当前准备状态

维护仓库为 [akkkkkkkkki/zotero-sidechat](https://github.com/akkkkkkkkki/zotero-sidechat)，工作分支为
`main`，当前包版本为 0.5.0。源码、构建、安装和使用说明都以本仓库为准，构建不需要克隆其他项目。

来源记录保留在
[NOTICE](../NOTICE.md)。插件沿用原扩展 ID，以便更新现有安装并保留已有设置和聊天；不要只为修改显示名称而更换 ID。

## 获取当前项目

```bash
git clone git@github.com:akkkkkkkkki/zotero-sidechat.git
cd zotero-sidechat
npm ci
```

当前为私有仓库，需要已有 GitHub 访问权限。完整安装步骤见
[INSTALL.md](INSTALL.md)。仓库链接和发布配置已指向当前项目，日常维护无需重新绑定其他仓库。

## 平时修改

```bash
npm ci
npm run verify
npm run build
npm run package
```

`npm run verify`
包含类型检查、Lint、格式和单元/集成测试。插件安装包包含编译后的插件与本地桥接服务，普通用户不需要保留源码目录。生成的 bundle、KaTeX 资源和 XPI 不提交到 Git。

## 发布新版本

1. 修改 `package.json`、`package-lock.json`（包括根包版本）及 `addon/manifest.json`，保持版本一致。
2. 更新 CHANGELOG，并完成 `npm run verify`、构建、打包及真实 Zotero 冒烟检查。
3. 提交修改后创建对应版本的 tag，例如 `git tag v0.5.0`，然后 `git push origin v0.5.0`。
4. GitHub Release 工作流重新检查并打包，生成 **Draft Release**。
5. 检查 XPI、更新元数据和说明，确认有权分发后再手动发布。

本地打包未配置仓库时不生成 `updates.json`。Zotero 要求安装包包含更新地址，因此先使用
`https://zotero-paper-chat.invalid/updates.json`
占位（无法获取更新）。配置后更新地址只指向自己的 GitHub Release。Release 包携带 SHA-256 校验值。

GitHub 私有仓库的 Release 下载需要权限，Zotero 自动更新不能依赖浏览器的 GitHub 登录状态。因此私有阶段主要使用手动安装；不要承诺其他用户能直接自动更新。

## 当前验证范围

0.5.0 整理时，1260 项单元/集成测试通过，并以独立 Zotero 配置验证了聊天、笔记与翻译。V8 覆盖率统计中，行覆盖率约 83.5%、语句约 81.7%，但函数约 76.3%、分支约 69.2%，尚未达到保留的上游覆盖率门槛（函数 80%、分支 75%）。因此完整
`pre-push`
检查中的覆盖率项仍会失败；正式发布前需补齐相关测试。当前 CI 执行类型、格式、Lint、测试和打包，不把覆盖率检查通过作为已完成的验证。

## 检查界面与行为

每次修改 Zotero UI，至少实测：

- 重启后可以打开文章侧栏，切换文章/chat，旧记录仍存在。
- PDF 选段加入提问不会自动发请求；回答可选择、复制。
- Markdown 表格和公式正常；窄侧栏不横向溢出。
- 目标笔记光标插入和带坐标摘录跳转正常。
- 翻译开关、自动单词/手动句子、错误提示与缓存正常。
- 翻译整行最右侧可点击；设置弹窗按钮文字没有被 Zotero 原生样式裁切。

上游的真实 Zotero 和跨平台 Ollama 工作流保留为手动运行，新增功能的跨平台结果需单独记录。自动 CI 只代表其实际执行的检查通过，不代表所有原生界面和真实模型均已验证。
