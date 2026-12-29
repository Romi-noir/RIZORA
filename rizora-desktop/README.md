# RIZORA Desktop

A native desktop shell for the existing RIZORA web application. The authenticated workspace, creator tools, music and NOIR remain first-party features at \`https://rizora.com.ng\`; this package adds operating-system integration without bundling server credentials or exposing Node.js to the remote page.

## Requirements

- Node.js 24 or later
- Windows 10+, macOS 12+, or a supported Linux desktop

## Develop

\`\`\`sh
cd rizora-desktop
npm install
npm start
\`\`\`

## Test and package

\`\`\`sh
npm test
npm run dist
\`\`\`

Build on each target operating system for the best native installer. The desktop release workflow creates Windows NSIS, macOS DMG/ZIP and Linux AppImage/DEB artifacts.

## Desktop features

- System tray menu with open, playback, import and mini-player actions.
- OS media play/pause, next and previous shortcuts.
- \`Ctrl+Shift+D\` toggles recording a private voice note and attaches it to NOIR through RIZORA's existing voice-note upload flow. On macOS use \`⌘+Shift+D\`.
- Native file picker imports audio into the existing private RIZORA Music Studio library.
- \`rizora://\` deep links resolve only allow-listed RIZORA routes and fall back to \`https://rizora.com.ng\`.
- Mini-player mirrors the current RIZORA player state.

## Security

- Node integration disabled, context isolation enabled and Chromium sandboxing enabled.
- Narrow IPC bridge; privileged requests validate the sender origin.
- In-app navigation pinned to the RIZORA HTTPS origin.
- Arbitrary external URLs and third-party AI hosts are not opened.
- Camera, microphone and notifications are only granted to the RIZORA origin.
- No backend keys, Supabase service keys or payment secrets are shipped in the desktop bundle.

macOS automatic updates require a signed and notarized release. The GitHub release workflow uses the repository's built-in workflow token; no token is stored in this package.
