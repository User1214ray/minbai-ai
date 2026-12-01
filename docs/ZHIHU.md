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

本地策略为单进程 180 秒、最多 128 个公开查询，合并并发请求。官方业务码 20001 表示鉴权失败，30001 表示限频。无授权、网络失败、超时、无结果分别处理。具体账号额度取决于授权。

The single-process cache retains up to 128 public queries for 180 seconds and coalesces in-flight requests. Authentication failures, rate limits, empty lists and outages have distinct outcomes. Account-specific quotas and a successful live search require an authorized credential.

## 配置与自检 / Configure and verify

密钥不在仓库里，只能由持有人在本地写入 `server/.env`。这一步留白不是疏漏：把凭据写进代码或镜像等于公开它。

```bash
# 1. 写入密钥（server/.env 已在 .gitignore 内，不会进版本库）
ZHIHU_ACCESS_SECRET=<知乎开放平台访问密钥>

# 2. 自检，确认能真的查到知乎原始回答
cd server
./.venv/Scripts/python.exe check_zhihu.py
./.venv/Scripts/python.exe check_zhihu.py 如何高效阅读   # 可指定查询词

# 3. 重启服务，界面里的「知乎参考」由「暂未开启」恢复为可点击
```

`check_zhihu.py` 只读本地 `.env`、只发一次 GET，凭据在输出中始终打码，结果会直接告诉你问题出在哪一层：未配置、连不上、HTTP 非 200、业务码非 0（附 20001/30001 的中文解释）、还是查到了但没有可用的原始回答。

未配置时链路的表现（已实测）：界面把「查找相关回答」替换为一行说明，后端 `/api/sources` 返回 `status:"unavailable"` 与「本站尚未配置知乎官方授权」，阅读和解释完全不受影响。

已实测的契约验证：先用一个 16 位假密钥调用官方端点，返回 `HTTP 200` 且 `Code=20001 Authorization failed`，确认端点地址、`Authorization: Bearer`、`X-Request-Timestamp`、`Query`/`Count` 参数形态均正确。

2026-12-01 晚间取得持有人提供的 40 位访问密钥并完成真实检索验收：

| 检查 / Check | 结果 / Result |
| --- | --- |
| 自检 `check_zhihu.py` | `HTTP 200`、`Code=0 success`，凭据按 40 位打码显示 |
| 查询 `如何高效阅读` | 10 条返回，6 条可用（过滤后仅保留原始回答链接） |
| 查询 `计算机 缓存` | 经 `POST /api/sources` 返回 `status:"ok"`、1 条可用回答 |
| 链接形态 | `https://www.zhihu.com/question/<id>/answer/<id>?utm_medium=openapi_platform&utm_source=…`，保留上游溯源参数 |
| 界面 | 概念卡「查找相关回答」可点击，返回的原始回答链接正常展示；结果出现后卡片自动滚动到可见位置 |

密钥只写入 `server/.env`（已忽略，不入版本库），未出现在代码、文档或日志中。

A 40-character credential supplied by the holder produced a live `Code=0` search on 2026-12-01: ten results, six canonical answer links with upstream attribution parameters, surfaced through `/api/sources` and rendered in the card. The secret stays in the gitignored `server/.env`.

[官方发布清单 / Official manifest](https://developer-cdn.zhihu.com/zhihu-cli/releases/beta/manifest.json) · [官方开发者中心 / Developer portal](https://developer.zhihu.com/profile)
