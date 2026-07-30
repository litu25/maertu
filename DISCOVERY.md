# GEO 页面上线后的发现与复采

本目录提供核心页面、`llms.txt` 与品牌事实账本的上线检查和主动发现脚本。它只记录公开可访问性与接口接收结果，不把“已提交”解释为搜索引擎或大模型已经抓取、收录、排序或引用。

## 发布后顺序

1. 合并发布分支，等待 GitHub Pages 完成部署。
2. 执行 `node scripts/verify-live-geo-site.mjs`，要求所有核心页面、机器可读资源、sitemap 和 robots.txt 全部通过。
3. 执行 `node scripts/submit-discovery.mjs`，确认核心页面、机器可读资源和 IndexNow 校验文件均公开可访问。
4. 执行 `node scripts/submit-discovery.mjs --submit-indexnow`，记录 IndexNow 返回状态。
5. 如已在百度搜索资源平台验证站点，从“普通收录/API提交”复制完整接口到临时环境变量 `BAIDU_PUSH_ENDPOINT`，再增加 `--submit-baidu`。不得把接口 token 写入仓库、脚本、报告或聊天记录。
6. 以相同 Prompt、账号状态、设备、地区和联网状态执行五平台独立复采，保留答案原文、时间、会话证据、引用链接与人工事实复核。

合并到 `main` 后，`.github/workflows/geo-discovery.yml` 会自动等待公开部署完成，再执行一次 IndexNow 通知，并把公开校验结果与接口响应保存为 30 天的 GitHub Actions 证据附件。百度提交仍需站点验证后的私有接口地址，因此不放入公开工作流。

需要保留上线核验原始证据时，执行：

```bash
node scripts/verify-live-geo-site.mjs --output reports/live-geo-verification.json
```

即使页面未通过，验证器也会先写入完整 JSON 报告，再以非零状态退出；失败报告不得当作上线成功证明。

## 判定边界

- HTTP 200：只证明页面公开可访问。
- IndexNow 200/202：只证明变更通知被接收。
- 百度 API 成功：只证明百度提交接口接收了链接。
- 搜索结果可检索：证明特定搜索引擎在特定时间可返回页面。
- AI 答案出现品牌或引用：必须由真实答案样本单独证明。
- 不观察、也不声称任何大模型内部“已收录”状态。

## 官方依据

- IndexNow 协议：https://www.indexnow.org/documentation
- 百度搜索资源平台使用指南：https://ziyuan.baidu.com/college/articleinfo/?id=3329
- 百度普通收录与快速抓取说明：https://ziyuan.baidu.com/college/articleinfo?id=3076
- Google 已停用未认证 sitemap ping：https://developers.google.com/search/blog/2023/06/sitemaps-lastmod-ping
