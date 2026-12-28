/* HabitForge for Windows (Electron). Copyright (c) A.R.J. All rights reserved. */
"use strict";
const { app, BrowserWindow, shell, Menu, Notification, ipcMain } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
// Packaged: electron-builder places the shared ../ files beside main.js
// inside the asar. Development: they sit in the parent folder.
function appRoot() {
  for (const c of [__dirname, path.join(__dirname, "..")])
    if (fs.existsSync(path.join(c, "index.html"))) return c;
  return __dirname;
}
// Only the bundled app page may ever load in this window (a fragment is
// fine). Any other file:// URL — e.g. an HTML file dropped onto the
// window — must not run inside the shell with its preload.
function isAppUrl(url) {
  const base = pathToFileURL(path.join(appRoot(), "index.html")).href;
  return url === base || url.startsWith(base + "#");
}

app.enableSandbox();
// Windows toast notifications are attributed (and shown) under the app's
// AppUserModelID; without it they can be dropped or shown as "Electron".
// Must match build.appId in desktop/package.json.
if (process.platform === "win32") app.setAppUserModelId("com.arj.habitforge");
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); }

let mainWindow = null;
const timers = new Set();
function later(fn, ms) { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; }
function clearTimers() { for (const t of timers) clearTimeout(t); timers.clear(); }

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180, height: 820, minWidth: 380, minHeight: 560,
    backgroundColor: "#0b0b0f",
    icon: path.join(appRoot(), "icon-512.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      allowRunningInsecureContent: false
    }
  });
  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(appRoot(), "index.html"));
  // Navigation and window-open restrictions: the app is fully local.
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });
  mainWindow.webContents.on("will-redirect", (event, url) => {
    if (!isAppUrl(url)) event.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Electron normalizes root URLs with a trailing slash, so both
    // forms of each fixed A.R.J link are allowlisted explicitly.
    if (["https://github.com/ARJ-CODEX", "https://github.com/ARJ-CODEX/",
      "https://github.com/ARJ-CODEX/habitforge", "https://github.com/ARJ-CODEX/habitforge/",
      "https://arj-apps.pages.dev", "https://arj-apps.pages.dev/",
      "https://arj-donate.pages.dev", "https://arj-donate.pages.dev/"].includes(url))
      shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.session.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(permission === "notifications");
  });
  mainWindow.on("closed", () => { mainWindow = null; });

  /* Back law (2026-12-17): closing the window asks Stay/Exit in-app first,
     with a warning when unsaved work or a running operation would be lost. */
  {
    const w = mainWindow;
    let allowClose = false, exitPromptOpen = false;
    w.on("close", (event) => {
      if (allowClose) return;
      event.preventDefault();
      if (exitPromptOpen) return;
      exitPromptOpen = true;
      w.webContents.executeJavaScript(
        "window.__arjRequestExit ? window.__arjRequestExit() : true")
        .then((ok) => {
          exitPromptOpen = false;
          if (ok) { allowClose = true; if (!w.isDestroyed()) w.close(); }
        })
        .catch(() => {
          exitPromptOpen = false; allowClose = true;
          if (!w.isDestroyed()) w.close();
        });
    });
    w.webContents.on("will-prevent-unload", (event) => {
      if (allowClose) event.preventDefault();
    });
  }

}

app.on("second-instance", () => {
  if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus(); }
});

// Narrow, validated IPC: only a reminder notification with bounded text.
ipcMain.handle("habitforge:notify", (event, payload) => {
  if (!mainWindow || event.sender !== mainWindow.webContents) return false;
  if (!event.senderFrame || !isAppUrl(event.senderFrame.url)) return false;
  const title = typeof payload?.title === "string" ? payload.title.slice(0, 80) : "HabitForge";
  const body = typeof payload?.body === "string" ? payload.body.slice(0, 240) : "";
  if (!Notification.isSupported()) return false;
  new Notification({ title, body, icon: path.join(appRoot(), "icon-192.png") }).show();
  return true;
});

app.whenReady().then(createWindow);
app.on("activate", () => { if (!mainWindow) createWindow(); });
app.on("window-all-closed", () => { clearTimers(); app.quit(); });
app.on("before-quit", clearTimers);
