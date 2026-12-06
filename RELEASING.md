# Publishing a new version

Everyone who installed Desk Pet 2.1.0 or later checks this repository's **latest release** every 6 hours.
When it finds a newer version it downloads it, shows "New version! Click me to update", and installs it
by itself the next time the person is away from their computer for a few minutes.

1. Make the change, then bump `version` in `package.json` (e.g. 2.1.0 → 2.2.0).
2. Run `./build-all.sh` (Linux with nsis, wine-free; needs `rcodesign` for the Mac builds). It writes:
   - `release/DeskPet-Setup-<v>.exe`
   - `release/DeskPet-mac-arm64-<v>.zip`
   - `release/DeskPet-mac-x64-<v>.zip`
3. Create a GitHub release with tag `v<version>` and attach those three files. Keep the file names exactly.

The updater only looks at the newest non-draft, non-prerelease release, and only updates when its version is higher.
