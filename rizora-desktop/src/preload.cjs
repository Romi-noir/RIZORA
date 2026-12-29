"use strict";
const { contextBridge, ipcRenderer } = require("electron");
let pendingAudioImport = null;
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
    if (location.origin === "https://rizora.com.ng") location.assign("https://rizora.com.ng/studio");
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
function playerState() {
  const player = window.RIZORA_PLAYER;
  const title = document.getElementById("rzpNowTitle") || document.getElementById("rzpDockTitle");
  const artist = document.getElementById("rzpNowArtist") || document.getElementById("rzpDockArtist");
  const audio = player && player.audio;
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
  ["rzpNowTitle", "rzpNowArtist", "rzpDockTitle", "rzpDockArtist", "rzpPlayPause"].forEach(id => {
    const node = document.getElementById(id);
    if (node) observer.observe(node, { childList: true, subtree: true, characterData: true, attributes: true });
  });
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
      if (!input || !attachFile(input, file)) setVoiceStatus("Open NOIR and try the dictation shortcut again.");
      else setVoiceStatus("Voice note attached. NOIR will listen and respond to what you said.");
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
  importAudio: () => ipcRenderer.invoke("desktop:pick-audio"),
  showMiniPlayer: () => ipcRenderer.send("desktop:show-mini-player")
}));
ipcRenderer.on("desktop:media-command", (_event, command) => {
  const ids = { playPause: "rzpPlayPause", next: "rzpNext", previous: "rzpPrevious" };
  const button = document.getElementById(ids[String(command)]);
  if (button && !button.disabled) button.click();
  playerState();
});
ipcRenderer.on("desktop:dictation-toggle", toggleDictation);
ipcRenderer.on("desktop:audio-import", (_event, payload) => {
  if (!deliverAudioImport(payload)) ipcRenderer.send("desktop:audio-import-failed", "Open Music Studio before importing an audio file.");
});
window.addEventListener("DOMContentLoaded", () => {
  deliverPendingAudioImport();
  wirePlayerState();
  setTimeout(deliverPendingAudioImport, 400);
});
window.addEventListener("pagehide", () => {
  if (recorder && recorder.state !== "inactive") recorder.stop();
  if (recorderStream) recorderStream.getTracks().forEach(track => track.stop());
});
