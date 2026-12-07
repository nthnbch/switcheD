#!/usr/bin/env bash
# Package src/ into dist/switched-<version>.xpi
set -euo pipefail
cd "$(dirname "$0")/.."

version=$(grep -m1 '"version"' src/manifest.json | sed -E 's/.*"([0-9][^"]*)".*/\1/')
out="dist/switched-${version}.xpi"

mkdir -p dist
rm -f "$out"
(cd src && zip -qr -X "../$out" . -x '.*')
echo "Built $out"
