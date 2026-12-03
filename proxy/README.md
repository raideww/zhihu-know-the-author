# DeepSeek proxy for the jury build

The extension normally calls DeepSeek with the user's own key. For the jury we ship a build without a key: the extension sends the author payload to this proxy, and the proxy calls DeepSeek with a key that stays on the server.

Deployed on **Cloudflare Workers** (2026-12-02): `https://kta-proxy.amir-khairullin.workers.dev/`. Checked from outside China: health check 200, wrong token 401, a real analysis in 3.8 s.

`*.workers.dev` is blocked in mainland China, so the jury build uses **Alibaba Cloud FC in Hong Kong** (deployed 2026-12-03): `https://kta-proxy-vpcnoxdgeo.cn-hongkong.fcapp.run/`, function `kta-proxy`, Node.js 20, Amir's account. Checked: health 200 from HK / JP / SG / US / DE (check-host.net), wrong token 401, a real analysis in 4-7 s. Mainland China itself was not probed.

Some networks filter `*.fcapp.run` by name: TCP connects but the TLS handshake hangs (seen from Amir's network on 2026-12-03). To test from such a network, call the IP with the host header: `curl -k https://<IP>/ -H "Host: kta-proxy-vpcnoxdgeo.cn-hongkong.fcapp.run"` (`dig +short <host>` gives the IP).

Files: `handler.js` holds the logic for both platforms; `worker.js` is the Cloudflare wrapper; `index.js` is the Alibaba Cloud FC wrapper.

[Back to dev notes](../docs/dev/README.md)

## What it protects and what it does not

- The DeepSeek key is never in the extension or the repo.
- The proxy only classifies authors: the system prompt, model and output format are fixed on the server, so it is useless as a general chat relay.
- Besides classifying, it has one more fixed task for the demo tools: `{"task": "translate", "ai": {type, why, signals}}` translates a recorded verdict to English (short strings only, fixed prompt). `{"payload", "reasoning": "medium"}` is accepted for prompt evaluation; the extension always uses `low`.
- The prompt is bundled into the Worker: after changing `deepseek.js`, rebuild and paste `proxy/dist/worker.js` again, or the Worker keeps the old prompt.
- `KTA_TOKEN` is in the jury zip, so a juror who digs can find it. It only unlocks this proxy, which is capped by `DAILY_LIMIT` and by the DeepSeek balance. Change the token or delete the function after judging.

## Deploy on Cloudflare

1. Build one pasteable file and copy it:

   ```bash
   proxy/build-worker.sh && pbcopy < proxy/dist/worker.js
   ```

2. In the [Cloudflare dashboard](https://dash.cloudflare.com): **Workers & Pages → Create → Start with Hello World**, name `kta-proxy`, **Deploy**.
3. **Edit code**, replace everything with the clipboard, **Deploy**.
4. **Settings → Variables and Secrets**, add as **Secret**: `DEEPSEEK_KEY` (a separate low-balance key for the jury) and `KTA_TOKEN` (`openssl rand -hex 24`). Optional plain variable: `DAILY_LIMIT`.
5. The URL is `https://kta-proxy.<account-subdomain>.workers.dev/`.

`DAILY_LIMIT` is counted per Worker isolate, so on Cloudflare it is only a rough cap; the real cap is the jury key's balance.

## Deploy on Alibaba Cloud FC (Hong Kong)

You need an Alibaba Cloud account with real-name verification (实名认证).

1. Build the code package:

   ```bash
   proxy/build.sh
   ```

   This makes `proxy/dist/kta-proxy.zip` (`index.js` + `deepseek.js`).

2. Make a token (any long random string):

   ```bash
   openssl rand -hex 24
   ```

3. Open the [FC console](https://fc.console.aliyun.com), pick region **中国香港**, then **函数 → 创建函数 → 事件函数**:
   - 函数名称: `kta-proxy`
   - 运行环境: **Node.js 20** (the console defaults to Node.js 16, which has no global `fetch`)
   - 代码上传方式: **通过 ZIP 包上传代码**, choose `proxy/dist/kta-proxy.zip`
   - 请求处理程序 (handler): `index.handler`
   - 规格: the smallest is fine (e.g. 0.35 vCPU / 512 MB)
   - 执行超时时间: **60** seconds
   - 环境变量:
     - `DEEPSEEK_KEY` = a DeepSeek key made for the jury (keep a small balance on it)
     - `KTA_TOKEN` = the token from step 2
     - `DAILY_LIMIT` = `300` (analyses per day per instance)

4. Add a trigger: **触发器 → 创建触发器 → HTTP 触发器**
   - 认证方式: **无需认证** (the proxy checks `KTA_TOKEN` itself)
   - 请求方式: **GET, POST** (remove PUT and DELETE)

   Copy the public URL, it looks like `https://kta-proxy-xxxxxx.cn-hongkong.fcapp.run`.

5. Optional: limit instances so `DAILY_LIMIT` is a real cap: in the function's **弹性配置**, set the instance limit (实例数上限). Each instance takes one request at a time, so a limit of 1 makes parallel requests from several jurors fail; the deployed function has no limit and relies on the jury key's balance.

Secrets are trimmed by `handler.js`, so a trailing newline from `pbcopy < file` does no harm.

To update the code (for example after a prompt change in `deepseek.js`): `proxy/build.sh`, then in the function's **代码 (Code)** tab use **上传代码 → 上传 ZIP 包 (Upload Code → Upload ZIP Package)** and **保存并部署 (Save and Deploy)**.

Console labels change from time to time; if one is missing, look for the closest equivalent.

## Check it

```bash
curl <proxy URL>
```

should return `{"ok":true,"service":"know-the-author"}`.

```bash
curl -X POST <proxy URL> -H "Content-Type: application/json" -H "X-KTA-Token: <KTA_TOKEN>" -d '{"payload":{"author":{"url_token":"test","name":"测试","headline":"加我VX领取资料"}}}'
```

should return `{"ok":true,"result":{"type":...}}` after a few seconds.

## Build the jury zip

```bash
proxy/package-jury.sh <proxy URL> <KTA_TOKEN>
```

This makes `proxy/dist/know-the-author-jury.zip`: the extension files plus a `config.local.json` with `proxyUrl` and `proxyToken`, and no DeepSeek key. The jury unzips it and loads the folder with **Load unpacked**. `proxy/dist/` is git-ignored.

The extension uses its own DeepSeek key if one is set (options page or `deepseekKey` in `config.local.json`), and the proxy otherwise.

## Responses

| Status | `error` | Meaning |
|---|---|---|
| 200 | — | `result` is the author type |
| 401 | `token` | missing or wrong `X-KTA-Token` |
| 400 / 413 | `bad_json`, `bad_payload`, `too_large` | bad request |
| 429 | `limit` | `DAILY_LIMIT` reached for today (UTC) |
| 502 | `deepseek` | DeepSeek failed or timed out |
| 500 | `not_configured` | `DEEPSEEK_KEY` or `KTA_TOKEN` not set |

## After judging

Delete the Worker (or FC function), or change `KTA_TOKEN`, and revoke the jury's DeepSeek key.

Test: `node test/proxy.test.js` (both wrappers, DeepSeek mocked).
