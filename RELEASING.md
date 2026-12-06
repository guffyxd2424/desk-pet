# Publishing a new version

Everyone who installed Desk Pet 2.1.0 or later checks this repository's **latest release** every 6 hours.
When it finds a newer version it downloads it, shows "New version! Click me to update", and installs it
by itself the next time the person is away from their computer for a few minutes.

1. Make the change, then bump `version` in `package.json` (e.g. 2.1.0 → 2.2.0) and commit.
2. Push a tag with the same version: `git tag v2.2.0 && git push origin main v2.2.0`.
3. The **Release** GitHub Action builds the Windows installer and both Mac zips and publishes the release.
   Watch it under the repository's **Actions** tab (about 10 minutes).

To build by hand instead: `./build-all.sh` (Linux with nsis and rcodesign) writes the three files to `release/`.

The updater only looks at the newest non-draft, non-prerelease release, and only updates when its version is higher.
Keep the file names: `DeskPet-Setup-<v>.exe`, `DeskPet-mac-arm64-<v>.zip`, `DeskPet-mac-x64-<v>.zip`.
