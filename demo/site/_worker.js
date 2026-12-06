// Cloudflare Pages static assets on *.pages.dev return 200 OK without Accept-Ranges / 206 Partial Content,
// which stops browsers from seeking MP4 videos. This worker handles byte-range requests only for the demo video
// (scoped by _routes.json) so judges can scrub forward and backward freely.

let sizeByEtag = { etag: "", total: 0 };

function parseRange(header, total) {
  const m = /^bytes=(\d*)-(\d*)$/i.exec((header || "").trim());
  if (!m || (!m[1] && !m[2])) return null;
  let start, end;
  if (!m[1]) {
    const suffix = Number(m[2]);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = Number(m[1]);
    end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= total || start > end) return null;
  return { start, end };
}

function sliceStream(body, start, end) {
  const reader = body.getReader();
  let pos = 0;
  return new ReadableStream({
    async pull(controller) {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) { controller.close(); return; }
          const chunkStart = pos;
          const chunkEnd = pos + value.byteLength - 1;
          pos += value.byteLength;
          if (chunkEnd < start) continue;
          const sliceStart = Math.max(0, start - chunkStart);
          const sliceEnd = Math.min(value.byteLength, end - chunkStart + 1);
          controller.enqueue(
            sliceStart === 0 && sliceEnd === value.byteLength
              ? value
              : value.subarray(sliceStart, sliceEnd)
          );
          if (chunkEnd >= end) {
            controller.close();
            reader.cancel().catch(() => {});
          }
          return;
        }
      } catch (err) {
        controller.error(err);
        reader.cancel().catch(() => {});
      }
    },
    cancel() {
      return reader.cancel().catch(() => {});
    },
  });
}

export default {
  async fetch(request, env) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return env.ASSETS.fetch(request);
    }
    const cleanReq = new Request(request.url, { method: "GET" });
    const asset = await env.ASSETS.fetch(cleanReq);
    if (!asset.ok || !asset.body) return asset;

    const etag = asset.headers.get("etag") || "";
    let total = Number(asset.headers.get("content-length"));
    let buf = null;

    if (!Number.isFinite(total) || total <= 0) {
      if (etag && sizeByEtag.etag === etag && sizeByEtag.total > 0) {
        total = sizeByEtag.total;
      } else {
        buf = new Uint8Array(await asset.arrayBuffer());
        total = buf.byteLength;
        if (etag && total > 0) sizeByEtag = { etag, total };
      }
    }

    const headers = new Headers();
    headers.set("Accept-Ranges", "bytes");
    headers.set("Content-Type", asset.headers.get("content-type") || "video/mp4");
    headers.set("Cache-Control", "public, max-age=86400");
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Content-Length", String(total));
    if (etag) headers.set("ETag", etag);
    const lm = asset.headers.get("last-modified");
    if (lm) headers.set("Last-Modified", lm);

    if (request.method === "HEAD") {
      try { if (!buf && asset.body) await asset.body.cancel(); } catch {}
      return new Response(null, { status: 200, headers });
    }

    const rangeHeader = request.headers.get("range");
    if (!rangeHeader) {
      return new Response(buf || asset.body, { status: 200, headers });
    }

    const range = parseRange(rangeHeader, total);
    if (!range) {
      if (!buf) asset.body.cancel().catch(() => {});
      headers.set("Content-Range", `bytes */${total}`);
      headers.delete("Content-Length");
      return new Response(null, { status: 416, headers });
    }

    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${total}`);
    headers.set("Content-Length", String(range.end - range.start + 1));
    const sliceBody = buf
      ? buf.subarray(range.start, range.end + 1)
      : sliceStream(asset.body, range.start, range.end);
    return new Response(sliceBody, { status: 206, headers });
  },
};
