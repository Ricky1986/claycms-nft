#!/usr/bin/env bash
# 将 build 构建产物部署到 html 目录
set -euo pipefail

# 以脚本所在目录为基准，避免受调用时的工作目录影响
BASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUILD_DIR="$BASE_DIR/build"
HTML_DIR="$BASE_DIR/html"

if [ ! -d "$BUILD_DIR" ]; then
  echo "错误：build 目录不存在：$BUILD_DIR" >&2
  exit 1
fi

if [ ! -d "$HTML_DIR" ]; then
  echo "错误：html 目录不存在：$HTML_DIR" >&2
  exit 1
fi

echo "==> step1: 清理 html 目录下的 *.txt、*.json、*.html 和 static 文件夹"
rm -rf "$HTML_DIR"/*.txt "$HTML_DIR"/*.json "$HTML_DIR"/*.html "$HTML_DIR"/static

echo "==> step2: 复制 build/* 到 html/"
cp -a "$BUILD_DIR"/. "$HTML_DIR"/

echo "==> 完成，html 目录内容："
ls -la "$HTML_DIR"
