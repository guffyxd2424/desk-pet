#!/bin/sh
# Builds every download for the current package.json version into release/
#   release/DeskPet-Setup-<v>.exe        Windows installer
#   release/DeskPet-mac-arm64-<v>.zip    Mac (Apple Silicon)
#   release/DeskPet-mac-x64-<v>.zip      Mac (Intel)
set -e
cd "$(dirname "$0")"
V=$(node -p "require('./package.json').version")
rm -rf release dist
npx electron-builder --win dir --x64 --publish never
cp installer/icon.ico release/win-unpacked/deskpet.ico
cp README.md release/win-unpacked/
(cd installer && makensis -V1 -DVERSION="$V" deskpet.nsi)
for A in arm64 x64; do
  npx @electron/packager . "Desk Pet" --platform=darwin --arch=$A --out=dist --icon=installer/icon.icns \
    --app-bundle-id=com.deskpet.app --app-version="$V" --ignore='^/(dist|release|installer)' --prune=true --overwrite \
    --extend-info=installer/extra.plist
  APP="dist/Desk Pet-darwin-$A/Desk Pet.app"
  # ad-hoc signature so Apple Silicon Macs will run it (no Apple developer account needed)
  rcodesign sign "$APP" >/dev/null
  (cd "dist/Desk Pet-darwin-$A" && zip -qry "../../release/DeskPet-mac-$A-$V.zip" "Desk Pet.app")
done
ls -la release/*.exe release/*.zip
