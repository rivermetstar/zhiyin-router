#!/bin/sh
set -eu
cd "$(dirname "$0")"
if ! command -v node > /dev/null 2>&1; then
  printf '%s\n' '请先从 https://nodejs.org/ 安装 Node.js 24 LTS，然后重新启动。'
  exit 1
fi
exec node scripts/serve.mjs --open
