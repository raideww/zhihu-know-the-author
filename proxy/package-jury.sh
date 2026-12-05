#!/bin/sh
# Builds proxy/dist/know-the-author-jury.zip: the extension plus config.local.json with the proxy settings.
# Usage: proxy/package-jury.sh https://kta-proxy-xxxx.cn-hongkong.fcapp.run/ <KTA_TOKEN>
# The zip never contains a DeepSeek key; analysis goes through the proxy.
set -e
URL="$1"; TOKEN="$2"
if [ -z "$URL" ] || [ -z "$TOKEN" ]; then
  echo "Usage: $0 <proxyUrl> <proxyToken>" >&2; exit 1
fi
cd "$(dirname "$0")/.."
OUT="proxy/dist/know-the-author-jury"
rm -rf "$OUT" "$OUT.zip" && mkdir -p "$OUT"
cp manifest.json background.js deepseek.js lib.js core.js content.js content.css zhida.js zhida.css options.html options.js "$OUT/"
cp -R icons "$OUT/"
printf '{"proxyUrl": "%s", "proxyToken": "%s"}\n' "$URL" "$TOKEN" > "$OUT/config.local.json"
if grep -Eq "sk-[A-Za-z0-9]{20,}" "$OUT"/*.js "$OUT"/*.json; then
  echo "Refusing: a DeepSeek key (sk-...) ended up in the package" >&2; rm -rf "$OUT"; exit 1
fi
# Files at the zip root, no folder inside (#74): Windows "Extract all" and macOS both unpack into a folder
# named after the zip (know-the-author/) with manifest.json directly inside, which is what "Load unpacked" needs.
(cd "$OUT" && zip -qr ../know-the-author-jury.zip .)
rm -rf "$OUT"
echo "Built $(pwd)/$OUT.zip"
