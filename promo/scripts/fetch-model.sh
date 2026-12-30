#!/usr/bin/env bash
set -euo pipefail
model_dir="${1:?Pass a directory for the Kokoro weights}"
manifest="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/sources.sha256"
mkdir -p "$model_dir"
cd "$model_dir"
if sha256sum --check --status "$manifest"; then exit 0; fi
while read -r expected file; do
  if printf '%s  %s\n' "$expected" "$file" | sha256sum --check --status; then continue; fi
  curl --fail --location --silent --show-error --retry 2 --max-time 180 \
    "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/$file" -o "$file.part"
  printf '%s  %s\n' "$expected" "$file.part" | sha256sum --check
  mv "$file.part" "$file"
done < "$manifest"
