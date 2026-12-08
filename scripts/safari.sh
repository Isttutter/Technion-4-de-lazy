#!/usr/bin/env bash
# Builds the extension and wraps it in an Xcode project for Safari on iPhone, iPad and Mac.
# Needs a Mac with Xcode. Then: open the project, pick your iPhone (or "My Mac") and press Run.
# On iPhone/iPad: Settings → Apps → Safari → Extensions → turn on "Technion 4 de lazy" and allow it on technion.ac.il.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v xcrun >/dev/null || { echo "This step needs macOS with Xcode (xcrun not found)."; exit 1; }
npx vite build
xcrun safari-web-extension-converter dist \
	--project-location safari \
	--app-name "Technion 4 de lazy" \
	--bundle-identifier il.liadsimchony.technion4delazy \
	--swift --copy-resources --no-prompt --force
echo "✓ Xcode project in ./safari — open it, choose your device and press ▶ Run."
