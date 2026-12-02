#!/bin/sh
# Builds proxy/dist/worker.js: one file (deepseek.js + handler.js + worker.js) to paste into the Cloudflare Worker editor.
set -e
cd "$(dirname "$0")"
mkdir -p dist
{
  echo "// Built by proxy/build-worker.sh from deepseek.js, proxy/handler.js and proxy/worker.js. Do not edit."
  grep -v 'module.exports' ../deepseek.js
  grep -v 'module.exports' handler.js
  cat worker.js
} > dist/worker.js
echo "Built $(pwd)/dist/worker.js"
