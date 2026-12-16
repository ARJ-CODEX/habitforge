/* HabitForge preload: one narrow function, no raw IPC. Copyright (c) A.R.J. */
"use strict";
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("habitForgeDesktop", Object.freeze({
  notify: (title, body) => ipcRenderer.invoke("habitforge:notify", {
    title: String(title ?? "").slice(0, 80),
    body: String(body ?? "").slice(0, 240)
  })
}));
