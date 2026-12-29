"use strict";
const { contextBridge, ipcRenderer } = require("electron");
let pendingAudioImport = null;
let pendingVoiceNote = null;
let recorder = null;
let recorderStream = null;
let recorderChunks = [];
let recorderStartedAt = 0;
let recordingState = "idle";

function setVoiceStatus(message) {
  const status = document.querySelector(".rz-ai-attachment-status");
  if (status) status.textContent = message;
}
function attachFile(input, file) {
  if (!input || !file) return false;
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}
function deliverAudioImport(payload) {
  if (!payload || !payload.name || !payload.bytes) return false;
  const bytes = payload.bytes instanceof Uint8Array ? payload.bytes : new Uint8Array(payload.bytes);
  const file = new File([bytes], payload.name, { type: payload.type || "audio/mpeg", lastModified: Date.now() });
  const input = document.getElementById("rzaAudioFile");
  if (!input) {
    pendingAudioImport = file;
    watchForImportTargets();
    if (location.origin === "https://rizora.com.ng" && !/^\\/studio(?:\\/|$)/.test(location.pathname)) location.assign("https://rizora.com.ng/studio");
    return true;
  }
  return attachFile(input, file);
}
function deliverPendingAudioImport() {
  if (!pendingAudioImport) return;
  const input = document.getElementById("rzaAudioFile");
  if (!input) return;
  const file = pendingAudioImport;
  pendingAudioImport = null;
  attachFile(input, file);
}
function deliverPendingAudioImport() {
  if (!pendingAudioImport) return;
  const input = document.getElementById("rzaAudioFile");
  if (!input) return;
  const file = pendingAudioImport;
  if (attachFile(input, file)) pendingAudioImport = null;
}
function deliverPendingVoiceNote() {
  if (!pendingVoiceNote) return;
  const input = document.querySelector('#aiForm input[type="file"][accept="audio/*"]');
  if (!input) return;
  const file = pendingVoiceNote;
  if (attachFile(input, file)) {
    pendingVoiceNote = null;
    setVoiceStatus("Voice note attached. NOIR will listen and respond to what you said.");
  }
}
function watchForImportTargets() {
  const root = document.documentElement;
  if (!root || root.__rizoraDesktopImportWatcher) return;
  root.__rizoraDesktopImportWatcher = new MutationObserver(() => {
    deliverPendingAudioImport();
    deliverPendingVoiceNote();
    if (!pendingAudioImport && !pendingVoiceNote) {
      root.__rizoraDesktopImportWatcher.disconnect();
      root.__rizoraDesktopImportWatcher = null;
    }
  });
  root.__rizoraDesktopImportWatcher.observe(root, { childList: true, subtree: true });
}
function playerState() {
  const player = window.RIZORA_PLAYER;
  const title = document.getElementById("rzpNowTitle") || document.getElementById("rzpDockTitle");
  const artist = document.getElementById("rzpNowArtist") || document.getElementById("rzpDockArtist");
  const audio = player && player.audio;
  if (audio && !audio.__rizoraDesktopEvents) {
    audio.__rizoraDesktopEvents = true;
    ["play", "pause", "ended", "loadedmetadata", "timeupdate"].forEach(name => audio.addEventListener(name, playerState));
  }
  ipcRenderer.send("desktop:player-state", {
    title: title ? String(title.textContent || "").trim() : "RIZORA",
    artist: artist ? String(artist.textContent || "").trim() : "Creator OS",
    playing: !!(audio && !audio.paused),
    isAd: !!(player && player.isAd),
    hasTrack: !!(player && player.current)
  });
}
function wirePlayerState() {
  const observer = new MutationObserver(playerState);
  const observed = new WeakSet();
  const observePlayerNodes = () => {
    ["rzpNowTitle", "rzpNowArtist", "rzpDockTitle", "rzpDockArtist", "rzpPlayPause"].forEach(id => {
      const node = document.getElementById(id);
      if (node && !observed.has(node)) {
        observed.add(node);
        observer.observe(node, { childList: true, subtree: true, characterData: true, attributes: true });
      }
    });
  };
  observePlayerNodes();
  const documentObserver = new MutationObserver(observePlayerNodes);
  documentObserver.observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("click", event => {
    if (event.target.closest("#rzpPlayPause,#rzpNext,#rzpPrevious")) setTimeout(playerState, 80);
  }, true);
  playerState();
}
async function startDictation() {
  if (recordingState !== "idle") return;
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    setVoiceStatus("Microphone recording is not available on this device.");
    return;
  }
  try {
    recorderStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recorderChunks = [];
    recorder = new MediaRecorder(recorderStream);
    recorder.ondataavailable = event => { if (event.data && event.data.size) recorderChunks.push(event.data); };
    recorder.onstop = () => {
      const mime = recorder?.mimeType || "audio/webm";
      const ext = mime.includes("ogg") ? "ogg" : mime.includes("mp4") ? "m4a" : "webm";
      const blob = new Blob(recorderChunks, { type: mime });
      recorderChunks = [];
      if (recorderStream) recorderStream.getTracks().forEach(track => track.stop());
      recorderStream = null;
      recorder = null;
      if (!blob.size) {
        recordingState = "idle";
        setVoiceStatus("No voice note was captured.");
        return;
      }
      if (blob.size > 5.5 * 1024 * 1024) {
        recordingState = "idle";
        setVoiceStatus("Voice note exceeds NOIR's 5.5 MB limit. Record a shorter note.");
        return;
      }
      const file = new File([blob], "rizora-desktop-voice-note." + ext, { type: mime });
      const input = document.querySelector('#aiForm input[type="file"][accept="audio/*"]');
      if (!input || !attachFile(input, file)) {
        pendingVoiceNote = file;
        watchForImportTargets();
        if (location.origin === "https://rizora.com.ng" && !location.search.includes("open=ai")) location.assign("https://rizora.com.ng/?open=ai");
        setVoiceStatus("Opening NOIR to attach your voice note…");
      } else setVoiceStatus("Voice note attached. NOIR will listen and respond to what you said.");
      recordingState = "idle";
      ipcRenderer.send("desktop:dictation-state", "idle");
    };
    recorder.start(250);
    recordingState = "recording";
    recorderStartedAt = Date.now();
    setVoiceStatus("Recording voice note… Press Ctrl + Shift + D again to finish and send it to NOIR.");
    ipcRenderer.send("desktop:dictation-state", "recording");
  } catch (error) {
    if (recorderStream) recorderStream.getTracks().forEach(track => track.stop());
    recorderStream = null;
    recordingState = "idle";
    setVoiceStatus(error && error.message ? error.message : "Microphone access was denied.");
    ipcRenderer.send("desktop:dictation-state", "idle");
  }
}
function stopDictation() {
  if (recordingState !== "recording" || !recorder) return;
  if (Date.now() - recorderStartedAt < 700) {
    setVoiceStatus("Speak for at least a second, then press Ctrl + Shift + D to finish.");
    return;
  }
  recordingState = "stopping";
  setVoiceStatus("Finishing voice note…");
  recorder.stop();
}
function toggleDictation() {
  if (recordingState === "idle") startDictation();
  else if (recordingState === "recording") stopDictation();
}
contextBridge.exposeInMainWorld("rizoraDesktop", Object.freeze({
  platform: process.platform,
  version: () => ipcRenderer.invoke("desktop:version"),
  importAudio: async () => {
    const payload = await ipcRenderer.invoke("desktop:pick-audio");
    return payload ? deliverAudioImport(payload) : false;
  },
  showMiniPlayer: () => ipcRenderer.send("desktop:show-mini-player")
}));
ipcRenderer.on("desktop:media-command", (_event, command) => {
  const player = window.RIZORA_PLAYER;
  const media = player && player.audio;
  if (command === "playPause") {
    if (media) {
      if (media.paused) {
        if (player.current) media.play().catch(() => {});
        else { const button = document.getElementById("rzpPlayPause"); if (button && !button.disabled) button.click(); }
      } else media.pause();
    } else { const button = document.getElementById("rzpPlayPause"); if (button && !button.disabled) button.click(); }
  } else if (command === "next" && player && typeof player.nextTrack === "function") player.nextTrack();
  else if (command === "previous" && player && typeof player.previousTrack === "function") player.previousTrack();
  setTimeout(playerState, 100);
});
ipcRenderer.on("desktop:dictation-toggle", toggleDictation);
ipcRenderer.on("desktop:audio-import", (_event, payload) => {
  if (!deliverAudioImport(payload)) ipcRenderer.send("desktop:audio-import-failed", "Open Music Studio before importing an audio file.");
});
window.addEventListener("DOMContentLoaded", () => {
  deliverPendingAudioImport();
  deliverPendingVoiceNote();
  watchForImportTargets();
  wirePlayerState();
  setTimeout(() => { deliverPendingAudioImport(); deliverPendingVoiceNote(); }, 400);
});
window.addEventListener("pagehide", () => {
  if (recorder && recorder.state !== "inactive") recorder.stop();
  if (recorderStream) recorderStream.getTracks().forEach(track => track.stop());
});
