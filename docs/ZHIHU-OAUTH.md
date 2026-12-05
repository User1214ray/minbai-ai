# 知乎黑客松授权 / Zhihu Hackathon authorization

## 中文

明白 AI 可匿名试读。启用知乎授权后，首页另外显示「使用知乎账号授权」。此流程只验证授权，服务端不读取知乎账号资料、关注或收藏，也不保存知乎访问令牌。退出会清除本站授权会话。

1. 在已提交作品的「编辑项目」页查看作品分配的 App ID 和 App Key。体验链接填写 `https://minbai-ai.onrender.com/`，知乎登录回调填写 `https://minbai-ai.onrender.com/auth/callback`。
2. 在 Render 服务的环境变量中配置 `ZHIHU_OAUTH_APP_ID`、`ZHIHU_OAUTH_APP_KEY` 和 `ZHIHU_OAUTH_REDIRECT_URI`。回调与比赛后台完全一致。App Key 只填入托管平台的服务端环境变量。现有知乎检索仍使用独立的 `ZHIHU_ACCESS_SECRET`。
3. 部署后检查 `GET /api/v1/auth/zhihu` 返回 `configured: true`，然后从首页发起授权。使用同一个浏览器完成知乎确认并回到产品，再检查页面显示「知乎账号已授权」。

知乎的官方资料记录过不回传 `state` 的情况。明白 AI 要求回传值与当前浏览器的签名 Cookie 一致。签名 Cookie 可跨 Render 休眠恢复，`HEAD /auth/callback` 就绪探测不消耗授权码。平台没有回传相匹配的值时，流程回到首页提示无法核对，匿名试读仍可用。已连接的会话存在当前服务进程中，服务重启会清除。

## English

Anonymous reading stays available. When configured, the home page also offers optional Zhihu account authorization. The server verifies authorization without reading Zhihu profile data, follows or collections, and discards the upstream access token. Signing out clears the local session.

1. Open the published entry's edit form to retrieve its assigned App ID and App Key. Use `https://minbai-ai.onrender.com/` as the demo URL and `https://minbai-ai.onrender.com/auth/callback` as the Zhihu callback.
2. Set `ZHIHU_OAUTH_APP_ID`, `ZHIHU_OAUTH_APP_KEY` and `ZHIHU_OAUTH_REDIRECT_URI` in the Render service environment. The callback must match the contest registration exactly. Store the App Key only in the server environment. Existing Zhihu search uses a separate `ZHIHU_ACCESS_SECRET`.
3. Deploy and check that `GET /api/v1/auth/zhihu` returns `configured: true`. Start authorization on the home page and finish it in the same browser. Check that the home page shows the authorized status on return.

Zhihu documentation reports callbacks that omit `state`. Mingbai requires this value to match the same browser's signed cookie. The pending cookie survives Render hibernation, and `HEAD /auth/callback` probes readiness without consuming an authorization code. If the provider omits the matching value, the application shows a retry message and keeps anonymous reading available. Connected sessions are cleared on server restart.

[知乎黑客松官方接入资料 / Official integration material](https://zhstatic.zhihu.com/skill/zhihu-hackathon-skill_v2026s2.zip)
