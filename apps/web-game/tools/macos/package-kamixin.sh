#!/bin/sh
set -eu
tools_dir="$(cd "$(dirname "$0")/.." && pwd)"
playtest_dir="$(cd "$tools_dir/../../.." && pwd)/playtest"
bundle="$playtest_dir/Kamixin.app/Contents"

node "$tools_dir/package-melee-review.mjs"
mkdir -p "$bundle/MacOS" "$bundle/Resources"
cp "$playtest_dir/Kamixin-20v20.html" "$bundle/Resources/battle.html"
xcrun clang -fobjc-arc -O2 -arch arm64 -arch x86_64 -mmacosx-version-min=13.0 \
  -framework Cocoa -framework WebKit "$tools_dir/macos/Kamixin.m" -o "$bundle/MacOS/Kamixin"
cat > "$bundle/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>dev.tdvm.kamixin.playtest</string>
  <key>CFBundleName</key><string>Kamixin</string>
  <key>CFBundleExecutable</key><string>Kamixin</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
plutil -lint "$bundle/Info.plist"
codesign --force --sign - --timestamp=none "$playtest_dir/Kamixin.app"
codesign --verify --strict "$playtest_dir/Kamixin.app"
