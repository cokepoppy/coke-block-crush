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

## Open in WeChat DevTools

Import this `wechat-minigame` directory as a **Mini Game** project. The checked-in
`project.config.json` is configured with the Mini Game test account AppID for
development and preview. Test-account projects are for development/testing;
publishing Block Crush requires a registered Mini Game account and its AppID,
with upload permission for that account.

The Mini Game `AppSecret` is a server-side credential. It is not needed by this
client-side game and must never be added to this project or its bundled files.

The WeChat code-upload private key is not part of this repository. If using the
CLI, keep that key in WeChat DevTools' local configuration and logged-in
account; never commit it or place it in this project.

With a registered account, the first code upload creates an experience version.
Publishing it to the Mini Game platform's release channel remains an action in
the WeChat Mini Game management console after the upload has passed platform
review.
