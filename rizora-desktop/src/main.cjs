"use strict";

const path = require("node:path");
const fs = require("node:fs/promises");
const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain, dialog, shell, session, globalShortcut } = require("electron");
const { autoUpdater } = require("electron-updater");
const { ORIGIN, isRizoraUrl, canonicalizeRizoraUrl, resolveDeepLink, isAllowedExternalUrl } = require("./link-resolver.cjs");

const APP_URL = ORIGIN + "/";
const APP_HOST = "rizora.com.ng";
const MAX_AUDIO_BYTES = 120 * 1024 * 1024;
const ALLOWED_AUDIO = new Set([".mp3", ".wav", ".flac", ".aac", ".m4a", ".ogg", ".opus", ".webm"]);
let mainWindow = null, miniWindow = null, tray = null, isQuitting = false;
let playerState = { title: "RIZORA", artist: "Creator OS", playing: false, isAd: false, hasTrack: false };
let dictationState = "idle", appIcon = null;

function assetPath(...parts) {
  return app.isPackaged ? path.join(process.resourcesPath, ...parts) : path.join(__dirname, "..", "..", ...parts);
}
function ensureSender(event) {
  try {
    const url = new URL(event.senderFrame.url);
    return url.protocol === "https:" && url.hostname === APP_HOST && (url.port === "" || url.port === "443");
  } catch { return false; }
}
function sendToMain(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}
function notifyWindows() {
  const state = { ...playerState, dictation: dictationState };
  if (miniWindow && !miniWindow.isDestroyed()) miniWindow.webContents.send("desktop:mini-state", state);
  sendToMain("desktop:player-state", state);
  if (tray) {
    tray.setToolTip("RIZORA — " + String(playerState.title || "Creator OS").slice(0, 90));
    if (process.platform === "darwin" && tray.setTitle) tray.setTitle(playerState.playing ? "▶" : "");
  }
}
function loadIcon() {
  try { const image = nativeImage.createFromPath(assetPath("rizora-icon-128.png")); if (!image.isEmpty()) return image; } catch (_) {}
  return nativeImage.createEmpty();
}
function openExternalSafe(value) {
  try {
    const url = new URL(String(value));
    if (!isAllowedExternalUrl(url.toString())) return false;
    shell.openExternal(url.toString()).catch(() => {});
    return true;
  } catch { return false; }
}
function navigateApp(value) {
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
  const target = String(value || APP_URL);
  const destination = isRizoraUrl(target) ? canonicalizeRizoraUrl(target) : resolveDeepLink(target);
  mainWindow.loadURL(isRizoraUrl(destination) ? destination : APP_URL).catch(() => mainWindow.loadURL(APP_URL));
  mainWindow.show();
  mainWindow.focus();
}
function handleProtocol(value) { navigateApp(resolveDeepLink(value)); }
function openMiniPlayer() {
  if (miniWindow && !miniWindow.isDestroyed()) { miniWindow.show(); miniWindow.focus(); notifyWindows(); return; }
  miniWindow = new BrowserWindow({
    width: 360, height: 180, minWidth: 320, minHeight: 164, maxWidth: 460, maxHeight: 220,
    title: "RIZORA Player", frame: false, resizable: true, alwaysOnTop: true, skipTaskbar: true,
    backgroundColor: "#17151b", icon: appIcon,
    webPreferences: {
      preload: path.join(__dirname, "mini-player-preload.cjs"),
      nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true
    }
  });
  miniWindow.setMenuBarVisibility(false);
  miniWindow.loadFile(path.join(__dirname, "mini-player.html"));
  miniWindow.webContents.on("will-navigate", event => event.preventDefault());
  miniWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  miniWindow.on("closed", () => { miniWindow = null; });
  miniWindow.once("ready-to-show", notifyWindows);
}
function refreshTrayMenu() { if (tray) tray.setContextMenu(buildTrayMenu()); }
function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: "Open RIZORA", click: () => { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } else createMainWindow(); } },
    { type: "separator" },
    { label: playerState.playing ? "Pause" : "Play", click: () => sendToMain("desktop:media-command", "playPause") },
    { label: "Previous track", click: () => sendToMain("desktop:media-command", "previous") },
    { label: "Next track", click: () => sendToMain("desktop:media-command", "next") },
    { label: "Show mini player", click: openMiniPlayer },
    { label: "Import audio…", click: () => importAudioFile().catch(error => dialog.showErrorBox("Import failed", error.message || "RIZORA could not import that file.")) },
    { type: "separator" },
    { label: "Check for updates", click: checkForUpdates },
    { label: "About RIZORA", click: showAbout },
    { type: "separator" },
    { label: "Quit RIZORA", click: () => { isQuitting = true; app.quit(); } }
  ]);
}
function createTray() {
  if (tray || appIcon.isEmpty()) return;
  tray = new Tray(appIcon);
  tray.setToolTip("RIZORA");
  tray.setContextMenu(buildTrayMenu());
  tray.on("double-click", () => {
    if (mainWindow) { mainWindow.show(); mainWindow.focus(); } else createMainWindow();
  });
}
function showAbout() {
  dialog.showMessageBox(mainWindow || undefined, {
    type: "info", title: "About RIZORA", message: "RIZORA Creator OS",
    detail: "CREATE. CONNECT. GROW.\n\nThe creative workspace by RoMi Noir.\n\nVersion " + app.getVersion(), buttons: ["OK"]
  }).catch(() => {});
}
async function selectAudio() {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Import audio into RIZORA", properties: ["openFile"],
    filters: [{ name: "Audio", extensions: [...ALLOWED_AUDIO].map(ext => ext.slice(1)) }]
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const filePath = result.filePaths[0], extension = path.extname(filePath).toLowerCase();
  if (!ALLOWED_AUDIO.has(extension)) throw new Error("Unsupported audio file type.");
  const stat = await fs.stat(filePath);
  if (!stat.isFile() || stat.size <= 0 || stat.size > MAX_AUDIO_BYTES) throw new Error("Audio file must be 120 MB or smaller.");
  const mime = {
    ".mp3":"audio/mpeg", ".wav":"audio/wav", ".flac":"audio/flac", ".aac":"audio/aac",
    ".m4a":"audio/mp4", ".ogg":"audio/ogg", ".opus":"audio/ogg", ".webm":"audio/webm"
  }[extension];
  return { name: path.basename(filePath), type: mime, bytes: new Uint8Array(await fs.readFile(filePath)) };
}
async function importAudioFile() {
  const payload = await selectAudio();
  if (!payload) return;
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
  mainWindow.show();
  if (!isRizoraUrl(mainWindow.webContents.getURL())) navigateApp(APP_URL);
  else mainWindow.webContents.send("desktop:audio-import", payload);
}
function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
  mainWindow = new BrowserWindow({
    width: 1440, height: 940, minWidth: 980, minHeight: 640, show: false,
    title: "RIZORA", backgroundColor: "#111014", icon: appIcon, autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      nodeIntegration: false, contextIsolation: true, sandbox: true,
      webSecurity: true, allowRunningInsecureContent: false
    }
  });
  mainWindow.setMenuBarVisibility(true);
  mainWindow.loadURL(APP_URL);
  mainWindow.once("ready-to-show", () => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.show(); });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (isRizoraUrl(url)) return;
    event.preventDefault();
    openExternalSafe(url);
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isRizoraUrl(url)) { setImmediate(() => navigateApp(canonicalizeRizoraUrl(url))); return { action: "deny" }; }
    openExternalSafe(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-attach-webview", event => event.preventDefault());
  mainWindow.webContents.on("did-finish-load", notifyWindows);
  mainWindow.on("close", event => {
    if (!isQuitting && tray) { event.preventDefault(); mainWindow.hide(); }
  });
  mainWindow.on("closed", () => { mainWindow = null; });
  return mainWindow;
}
function configurePermissions() {
  const ses = session.defaultSession;
  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    let origin;
    try { origin = new URL(requestingOrigin).origin; } catch { return false; }
    if (origin !== ORIGIN) return false;
    return ["media", "microphone", "camera", "notifications"].includes(permission);
  });
  ses.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    const source = details && (details.requestingUrl || details.securityOrigin);
    callback(!!source && isRizoraUrl(source) && ["media", "microphone", "camera", "notifications"].includes(permission));
  });
}
function registerShortcuts() {
  [["MediaPlayPause", "playPause"], ["MediaNextTrack", "next"], ["MediaPreviousTrack", "previous"]]
    .forEach(([accelerator, command]) => { try { globalShortcut.register(accelerator, () => sendToMain("desktop:media-command", command)); } catch (_) {} });
  try { globalShortcut.register("CommandOrControl+Shift+D", () => sendToMain("desktop:dictation-toggle")); } catch (_) {}
  try { globalShortcut.register("CommandOrControl+Shift+M", openMiniPlayer); } catch (_) {}
}
function configureUpdater() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("update-available", info => {
    dialog.showMessageBox(mainWindow || undefined, {
      type: "info", title: "RIZORA update available", message: "A new version of RIZORA Desktop is available.",
      detail: "Version " + info.version + " is ready to download.", buttons: ["Download update", "Later"], defaultId: 0, cancelId: 1
    }).then(result => { if (result.response === 0) autoUpdater.downloadUpdate().catch(() => {}); }).catch(() => {});
  });
  autoUpdater.on("update-downloaded", () => {
    dialog.showMessageBox(mainWindow || undefined, {
      type: "info", title: "RIZORA update ready", message: "A new version has downloaded.",
      buttons: ["Restart and install", "Later"], defaultId: 0, cancelId: 1
    }).then(result => { if (result.response === 0) autoUpdater.quitAndInstall(); }).catch(() => {});
  });
  autoUpdater.on("error", () => {});
  autoUpdater.checkForUpdates().catch(() => {});
}
function checkForUpdates() {
  if (!app.isPackaged) {
    dialog.showMessageBox(mainWindow || undefined, { type: "info", message: "Updates are checked in packaged desktop releases." }).catch(() => {});
    return;
  }
  autoUpdater.checkForUpdates().catch(() => {});
}
function registerIpc() {
  ipcMain.handle("desktop:version", () => app.getVersion());
  ipcMain.handle("desktop:logo-data", event => event.sender === (miniWindow && miniWindow.webContents) && appIcon && !appIcon.isEmpty() ? appIcon.toDataURL() : "");
  ipcMain.handle("desktop:pick-audio", async event => {
    if (!ensureSender(event)) throw new Error("Untrusted desktop page.");
    return selectAudio();
  });
  ipcMain.on("desktop:player-state", (event, state) => {
    if (!ensureSender(event) || !state || typeof state !== "object") return;
    playerState = {
      title: String(state.title || "RIZORA").slice(0, 120),
      artist: String(state.artist || "Creator OS").slice(0, 120),
      playing: !!state.playing, isAd: !!state.isAd, hasTrack: !!state.hasTrack
    };
    refreshTrayMenu();
    notifyWindows();
  });
  ipcMain.on("desktop:dictation-state", (event, state) => {
    if (ensureSender(event) && ["idle", "recording", "stopping"].includes(state)) dictationState = state;
  });
  ipcMain.on("desktop:audio-import-failed", (event, message) => {
    if (ensureSender(event)) dialog.showMessageBox(mainWindow, { type: "warning", message: String(message || "Audio import failed.") }).catch(() => {});
  });
  ipcMain.on("desktop:show-mini-player", event => { if (ensureSender(event)) openMiniPlayer(); });
  ipcMain.on("desktop:mini-command", (event, command) => {
    if (!miniWindow || event.sender !== miniWindow.webContents) return;
    if (command === "open") { if (mainWindow) { mainWindow.show(); mainWindow.focus(); } return; }
    if (["playPause", "next", "previous"].includes(command)) sendToMain("desktop:media-command", command);
  });
  ipcMain.on("desktop:mini-close", event => { if (miniWindow && event.sender === miniWindow.webContents) miniWindow.hide(); });
}
function checkForProtocolArgument(argv) {
  const link = (argv || []).find(arg => String(arg).startsWith("rizora://"));
  if (link) handleProtocol(link);
}

app.setAsDefaultProtocolClient("rizora");
const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) {
  app.quit();
} else {
  app.on("second-instance", (_event, commandLine) => {
    const link = commandLine.find(arg => String(arg).startsWith("rizora://"));
    if (link) handleProtocol(link);
    else if (mainWindow) { mainWindow.show(); mainWindow.focus(); }
  });
  app.on("open-url", (event, url) => { event.preventDefault(); handleProtocol(url); });
  app.whenReady().then(() => {
    appIcon = loadIcon();
    configurePermissions();
    registerIpc();
    createTray();
    createMainWindow();
    registerShortcuts();
    configureUpdater();
    checkForProtocolArgument(process.argv);
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
      else if (mainWindow) { mainWindow.show(); mainWindow.focus(); }
    });
  }).catch(error => {
    dialog.showErrorBox("RIZORA could not start", error.message || "The desktop app failed to initialize.");
    app.quit();
  });
}
app.on("before-quit", () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  if (tray) { tray.destroy(); tray = null; }
});
