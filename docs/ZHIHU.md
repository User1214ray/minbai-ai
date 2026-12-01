# 知乎开放能力 / Official Zhihu integration

2026-12-01 核对官方发行清单及 Skill 0.8.0-beta.20261126084151 内的 references/http-api.md、references/hackathon.md。官方 ZIP 的 SHA-256 为 adba75528fcf4322d46a1f78fcfd39c0b4e0fd7bc9a8f36dbe1eee23c7846c65。

The official distribution manifest and verified skill archive define the contracts below. The implementation uses the site-search endpoint only.

| 能力 / Capability | 官方接口 / Official API | 使用 / Use |
| --- | --- | --- |
| 站内搜索 / Site search | GET /api/v1/content/zhihu_search | 手动查询、显示原始回答链接 / Explicit lookup of original answers |
| 全网搜索 / Global search | GET /api/v1/content/global_search | 已调研 / Reviewed |
| 热榜 / Trending | GET /api/v1/content/hot_list | 已调研 / Reviewed |
| 直答 / Zhida Agent | POST /v1/chat/completions | 已调研 / Reviewed |

站内搜索请求发送至 developer.zhihu.com。凭据来自服务端 ZHIHU_ACCESS_SECRET，使用 Authorization Bearer 和秒级 X-Request-Timestamp。Query 必填，Count 最大 10。Code 为 0 时从 Data.Items 读取 ContentType、Title、Url。只有 HTTPS 知乎原始回答链接可以展示，保留上游 URL 的溯源参数。客户端展示官方排序中的回答，不从模型输出构造来源或作者。

The adapter requests up to ten results, filters by answer type and canonical HTTPS answer path, deduplicates answer IDs, preserves upstream attribution parameters and ranking. Original titles remain separate from generated explanations.

本地策略为单进程 180 秒、最多 128 个公开查询，合并并发请求。官方业务码 20001 表示鉴权失败，30001 表示限频。无授权、网络失败、超时、无结果分别处理。具体账号额度取决于授权。本站未配置知乎密钥，真实搜索成功返回仍待验收。

The single-process cache retains up to 128 public queries for 180 seconds and coalesces in-flight requests. Authentication failures, rate limits, empty lists and outages have distinct outcomes. Account-specific quotas and a successful live search require an authorized credential.

[官方发布清单 / Official manifest](https://developer-cdn.zhihu.com/zhihu-cli/releases/beta/manifest.json) · [官方开发者中心 / Developer portal](https://developer.zhihu.com/profile)
