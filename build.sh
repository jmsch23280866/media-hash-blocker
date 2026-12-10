#!/usr/bin/env bash
# Build the Firefox extension package (.xpi) into dist/.
# Works on Linux and macOS. Needs either `zip` or `python3`.
# Usage: ./build.sh
set -euo pipefail
cd "$(dirname "$0")"

# Files that go into the package. Add new source files here (and in build.ps1).
REQUIRED=(manifest.json shared.js background.js content.js options.html options.css options.js icon.png)
OPTIONAL=(LICENSE)

for f in "${REQUIRED[@]}"; do
  if [[ ! -f "$f" ]]; then
    echo "ERROR: required file not found: $f" >&2
    exit 1
  fi
done

FILES=("${REQUIRED[@]}")
for f in "${OPTIONAL[@]}"; do
  if [[ -f "$f" ]]; then FILES+=("$f"); fi
done

# Read "version" from manifest.json (only top-level key matches at line start).
VERSION="$(sed -n 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' manifest.json | head -n 1)"
if [[ -z "$VERSION" ]]; then
  echo "ERROR: could not read \"version\" from manifest.json" >&2
  exit 1
fi

OUT_DIR="dist"
OUT="$OUT_DIR/media-hash-blocker-$VERSION.xpi"
mkdir -p "$OUT_DIR"
rm -f "$OUT"

if command -v zip >/dev/null 2>&1; then
  zip -X -q "$OUT" "${FILES[@]}"
elif command -v python3 >/dev/null 2>&1; then
  python3 - "$OUT" "${FILES[@]}" <<'PY'
import sys, zipfile
out, files = sys.argv[1], sys.argv[2:]
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for f in files:
        z.write(f, f)
PY
else
  echo "ERROR: neither 'zip' nor 'python3' was found. Please install one of them." >&2
  exit 1
fi

# Sanity check: manifest.json must sit at the root of the archive.
if command -v unzip >/dev/null 2>&1; then
  unzip -Z1 "$OUT" | grep -qx 'manifest.json' || { echo "ERROR: manifest.json is not at the archive root" >&2; exit 1; }
fi

echo "Built $OUT"
echo "Files:"
printf '  %s\n' "${FILES[@]}"
