# Block Crush WeChat Mini Game

This is the native WeChat Mini Game package. It uses a single Canvas and the
existing Block Crush rules engine; it does not load the browser DOM/Vite site.

## Build

From the repository root:

```sh
npm run build:wechat
```

The build bundles the shared rules engine into `wechat-minigame/game.js` and
converts the tracked SVG art into PNG files under `wechat-minigame/assets/`.
When the ignored `public/local-reference/` study pack is present, the build also
copies it into the ignored `wechat-minigame/local-reference/` sidecar and uses
those same sprites and event samples in the local WeChat preview. A clean
checkout falls back to the tracked SVGs and built-in glyphs. Neither private
reference pack is committed to Git.

## Versioned test releases and rollback

Create an immutable, checksummed package folder for a test build:

```sh
npm run wechat:release -- prepare 0.1.0-preview.1 "drag and canvas performance"
npm run wechat:release -- verify 0.1.0-preview.1
```

The snapshot is written to `releases/wechat-mini-game/<version>/package/` and
records the source commit, dirty-tree status, package SHA-256 manifest, and
description. If the local research pack is installed, its sprites and sound
samples are copied into that snapshot so the archived build stays self-contained
and the checksum covers them. The private `package/local-reference/` directory
is git-ignored because its source and license are not recorded in this checkout;
keep a backup of that directory with the release folder. A clean clone without
the private pack cannot verify or upload a snapshot that references it. Import
the `package/` folder into WeChat DevTools to preview that archived build. Each
version is kept separately; the build script refuses to overwrite an existing
release.

To upload a development/experience build, set the local AppID and code-upload
private-key path for that command. The first upload downloads the pinned
`miniprogram-ci` package into npm's local cache; it does not add CI dependencies
to the game's runtime bundle:

```sh
WECHAT_APPID=wx... WECHAT_UPLOAD_KEY_PATH=/private/local/path/to/key npm run wechat:release -- upload 0.1.0-preview.1
```

The CI key is private and must stay outside this repository. The upload requires
the AppID's upload permission and WeChat's IP allowlist. Upload creates a
development/experience build only; platform review and production release stay
in the WeChat Mini Game console.

To roll back to an archived package, create a new upload version from that
snapshot:

```sh
WECHAT_APPID=wx... WECHAT_UPLOAD_KEY_PATH=/private/local/path/to/key npm run wechat:release -- rollback 0.1.0-preview.1 0.1.0-rollback.1
```

This preserves the old folder and checksums the new rollback snapshot. It
uploads the old package as a new development/experience version. Rolling back a
production release still requires selecting the approved version in WeChat's
management console. After a phone-tested build is accepted, tag that source
commit as a checkpoint and push the branch and tag together.

## Open in WeChat DevTools

Import this `wechat-minigame` directory as a **Mini Game** project. The checked-in
`project.config.json` is configured with the Mini Game test account AppID for
development and preview. Test-account projects are for development/testing;
publishing Block Crush requires a registered Mini Game account and its AppID,
with upload permission for that account.

The Mini Game `AppSecret` is a server-side credential. It is not needed by this
client-side game and must never be added to this project or its bundled files.

The WeChat code-upload private key is not part of this repository. For the
versioned CI workflow below, keep it in a private local path and pass only its
path via `WECHAT_UPLOAD_KEY_PATH`; never print, commit, or copy the key into a
release folder. WeChat DevTools login credentials remain in DevTools.

With a registered account, the first code upload creates an experience version.
Publishing it to the Mini Game platform's release channel remains an action in
the WeChat Mini Game management console after the upload has passed platform
review.
