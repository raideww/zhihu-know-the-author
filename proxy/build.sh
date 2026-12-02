#!/bin/sh
# Builds proxy/dist/kta-proxy.zip for upload to Alibaba Cloud Function Compute.
# The zip holds index.js, handler.js and a copy of ../deepseek.js (the same prompt the extension used to send).
set -e
cd "$(dirname "$0")"
rm -rf dist/pkg dist/kta-proxy.zip && mkdir -p dist/pkg
cp index.js handler.js dist/pkg/
cp ../deepseek.js dist/pkg/
(cd dist/pkg && zip -q ../kta-proxy.zip index.js handler.js deepseek.js)
rm -rf dist/pkg
echo "Built $(pwd)/dist/kta-proxy.zip"
