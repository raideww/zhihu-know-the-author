// Alibaba Cloud Function Compute (FC 3.0, event function + HTTP trigger, Node.js 20) wrapper for handler.js.
// Environment variables and API: see handler.js and proxy/README.md.

// In the FC zip these files sit next to this one (build.sh copies them); in the repo deepseek.js is one level up.
const DS = (() => { try { return require("./deepseek.js"); } catch { return require("../deepseek.js"); } })();
const KTA_PROXY = require("./handler.js");

exports.handler = async (event) => {
  let req;
  try { req = JSON.parse(Buffer.isBuffer(event) ? event.toString() : event); } catch { req = null; }
  const reply = (status, body) => ({ statusCode: status, headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify(body) });
  if (!req) return reply(400, { ok: false, error: "bad_event" });

  const headers = {};
  for (const [k, v] of Object.entries(req.headers || {})) headers[k.toLowerCase()] = v;
  let body = req.body || "";
  if (req.isBase64Encoded) body = Buffer.from(body, "base64").toString();
  const method = (req.requestContext && req.requestContext.http && req.requestContext.http.method) || req.httpMethod || "";

  const r = await KTA_PROXY.handle({ method, headers, body }, process.env, DS);
  return reply(r.status, r.body);
};
