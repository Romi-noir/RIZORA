"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("rizoraMiniPlayer", Object.freeze({
  command: name => ipcRenderer.send("desktop:mini-command", String(name)),
  getLogo: () => ipcRenderer.invoke("desktop:logo-data"),
  onState: callback => {
    if (typeof callback !== "function") return () => {};
    const listener = (_event, state) => callback(state);
    ipcRenderer.on("desktop:mini-state", listener);
    return () => ipcRenderer.removeListener("desktop:mini-state", listener);
  },
  close: () => ipcRenderer.send("desktop:mini-close")
}));
