/* Chromium interaction check via CDP. Copyright (c) A.R.J. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME || path.join(process.env.HOME, ".cache/ms-playwright/chromium_headless_shell-1259/chrome-headless-shell-linux64/chrome-headless-shell");
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon" };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  const file = path.join(root, url === "/" ? "index.html" : url);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const chrome = spawn(CHROME, ["--headless", "--disable-gpu", "--no-sandbox", "--remote-debugging-port=0",
  "--user-data-dir=/tmp/habitforge-chrome", "about:blank"], { stdio: ["ignore", "pipe", "pipe"] });
let wsUrl = null;
await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Chrome DevTools timeout")), 20000);
  chrome.stderr.on("data", (d) => {
    const m = String(d).match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) { wsUrl = m[1]; clearTimeout(timer); resolve(); }
  });
});
// Get a page target websocket
const httpPort = new URL(wsUrl).port;
const targets = await (await fetch(`http://127.0.0.1:${httpPort}/json/new?http://127.0.0.1:${port}/`, { method: "PUT" })).json();
const ws = new WebSocket(targets.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0; const pending = new Map(); const consoleErrors = [];
ws.addEventListener("message", (e) => {
  const msg = JSON.parse(e.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error")
    consoleErrors.push(msg.params.args.map((a) => a.value || a.description || "").join(" "));
  if (msg.method === "Runtime.exceptionThrown")
    consoleErrors.push("EXCEPTION: " + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
});
const send = (method, params = {}) => new Promise((resolve) => {
  const mid = ++id; pending.set(mid, resolve);
  ws.send(JSON.stringify({ id: mid, method, params }));
});
const evalJs = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
  return r.result.result.value;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(name) {
  const r = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync(path.join(root, "docs", name), Buffer.from(r.result.data, "base64"));
}
const checks = [];
const check = (name, cond) => { checks.push([name, !!cond]); if (!cond) console.error("FAIL:", name); };

try {
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 850, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${port}/` });
  await wait(1200);
  check("today renders habits", await evalJs(`document.querySelectorAll('.card').length >= 2`));
  check("first-run welcome explains samples", await evalJs(`document.body.textContent.includes('Welcome to HabitForge') && document.body.textContent.includes('sample habits')`));
  check("welcome offers keep/remove/create", await evalJs(`['Create my first habit','Keep the sample habits','Remove samples, start empty'].every(t=>[...document.querySelectorAll('button')].some(b=>b.textContent===t))`));
  check("flame ring present", await evalJs(`!!document.querySelector('.flame-ring')`));
  check("no horizontal overflow desktop", await evalJs(`document.documentElement.scrollWidth <= innerWidth + 1`));
  await shot("screenshot-desktop.png");
  // Complete a habit
  await evalJs(`document.querySelector('.check-btn[aria-pressed="false"]').click()`);
  await wait(400);
  check("check-in toggles done", await evalJs(`!!document.querySelector('.check-btn[aria-pressed="true"]')`));
  check("toast shown", await evalJs(`document.querySelector('#toast').textContent.length > 0`));
  // Create habit with unsaved-confirm flow
  await evalJs(`document.querySelector('#addBtn').click()`);
  await wait(300);
  check("editor modal opens", await evalJs(`!!document.querySelector('.modal')`));
  check("editor hides irrelevant fields for yes/no daily", await evalJs(`[...document.querySelectorAll('.modal label')].filter(l=>l.hidden).length >= 3 && document.body.textContent.includes('Only a name is required')`));
  check("editor optional fields under More options", await evalJs(`!!document.querySelector('.modal details.more-options') && !document.querySelector('.modal details.more-options').open`));
  await evalJs(`(()=>{const i=document.querySelector('.modal input');i.value='Drink water';i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await evalJs(`document.querySelector('.modal [aria-label="Close"]').click()`);
  await wait(300);
  check("unsaved changes ask first", await evalJs(`document.body.textContent.includes('unsaved changes')`));
  await evalJs(`[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Keep editing').click()`);
  await wait(300);
  await evalJs(`[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Create habit').click()`);
  await wait(400);
  check("habit created", await evalJs(`document.body.textContent.includes('Drink water')`));
  // Navigate all views
  for (const label of ["Habits", "Calendar", "Stats", "Goals", "Pro", "Guide", "Settings", "Today"]) {
    await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('${label}')).click()`);
    await wait(350);
    check(`view ${label} renders`, await evalJs(`document.querySelector('#view').children.length > 0`));
    check(`view ${label} no overflow`, await evalJs(`document.documentElement.scrollWidth <= innerWidth + 1`));
  }
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Calendar')).click()`);
  await wait(300); await shot("screenshot-calendar.png");
  await evalJs(`document.querySelector('.cal-day.today').click()`);
  await wait(300);
  check("day editor opens", await evalJs(`!!document.querySelector('.modal')`));
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await wait(400);
  check("escape closes modal", await evalJs(`!document.querySelector('.modal')`));
  // Browser back
  await evalJs(`history.back()`);
  await wait(400);
  check("browser back works", await evalJs(`document.querySelector('#viewTitle').textContent.length > 0`));

  // Pro path: honest placeholders, local license activation, gated extras, removal
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Stats')).click()`);
  await wait(350);
  check("free Stats shows locked advanced insights with Pro link", await evalJs(`document.body.textContent.includes('Advanced insights') && document.body.textContent.includes('Everything above stays free')`));
  await evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent==='See Pro and support').click()`);
  await wait(350);
  check("Pro screen shows free plan and complete-free promise", await evalJs(`document.body.textContent.includes('You are on the free plan') && document.body.textContent.includes('complete habit tracker')`));
  check("Pro cannot be bought yet, placeholders disabled", await evalJs(`document.body.textContent.includes('Pro cannot be bought yet') && [...document.querySelectorAll('button')].filter(b=>b.disabled && b.textContent.includes('not available yet')).length === 3`));
  check("no fake payment or wallet on Pro screen", await evalJs(`!/0x[0-9a-fA-F]{40}/.test(document.body.textContent) && document.body.textContent.includes('no payment is taken')`));
  check("local-only validation explained honestly", await evalJs(`document.body.textContent.includes('not copy protection') && document.body.textContent.includes('never stored')`));
  await shot("screenshot-pro.png");
  await evalJs(`(()=>{const i=document.querySelector('input[aria-label="HabitForge Pro license key"]');i.value='HF-PRO-TEST-KEY2-3456-7GCX';})()`);
  await evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Activate Pro').click()`);
  await wait(350);
  check("bad checksum key rejected with clear error, still free", await evalJs(`document.body.textContent.includes('failed its checksum') && document.body.textContent.includes('You are on the free plan')`));
  await evalJs(`(()=>{const i=document.querySelector('input[aria-label="HabitForge Pro license key"]');i.value='hf-pro-test-key2-3456-7gcb';})()`);
  await evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Activate Pro').click()`);
  await wait(400);
  check("valid key activates Pro, masked ending shown", await evalJs(`document.body.textContent.includes('HabitForge Pro is active') && document.body.textContent.includes('ending 7GCB') && !document.body.textContent.includes('TEST-KEY2')`));
  await send("Page.reload"); await wait(2500);
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Pro')).click()`);
  await wait(350);
  check("Pro persists after reload", await evalJs(`document.body.textContent.includes('HabitForge Pro is active')`));
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Stats')).click()`);
  await wait(350);
  check("Pro unlocks advanced insights", await evalJs(`document.body.textContent.includes('Best weekday overall') && document.body.textContent.includes('Most consistent habit')`));
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Today')).click()`);
  await wait(350);
  await evalJs(`document.querySelector('.habit-name').click()`);
  await wait(350);
  check("Pro extends habit heatmap to 52 weeks", await evalJs(`document.body.textContent.includes('Last 52 weeks')`));
  await evalJs(`document.querySelector('#backBtn').click()`);
  await wait(300);
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Pro')).click()`);
  await wait(350);
  await evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Remove Pro license')).click()`);
  await wait(350);
  check("remove-license confirm promises data untouched", await evalJs(`document.body.textContent.includes('habits and history stay exactly as they are')`));
  await evalJs(`[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Remove license').click()`);
  await wait(400);
  check("license removal returns to free, habits intact", await evalJs(`document.body.textContent.includes('You are on the free plan')`));
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Today')).click()`);
  await wait(350);
  check("habits intact after license removal", await evalJs(`document.querySelectorAll('.card').length >= 2`));
  // Hostile stored data reload
  await evalJs(`localStorage.setItem('habitforge.v1', JSON.stringify({habits:[{name:'<img src=x onerror=alert(1)>'}],checkins:{}}))`);
  await send("Page.reload"); await wait(1000);
  check("hostile name rendered as text", await evalJs(`!document.querySelector('#view img') && document.body.textContent.includes('<img')`));
  await evalJs(`localStorage.removeItem('habitforge.v1')`);
  await send("Page.reload"); await wait(1000);
  // Mobile viewport + reduced motion
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await wait(600);
  check("mobile bottom nav visible", await evalJs(`getComputedStyle(document.querySelector('#rail')).position === 'fixed'`));
  check("no horizontal overflow mobile", await evalJs(`document.documentElement.scrollWidth <= innerWidth + 1`));
  await shot("screenshot-mobile.png");

  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Pro')).click()`);
  await wait(400);
  check("mobile Pro view renders, 8-item nav fits", await evalJs(`document.body.textContent.includes('You are on the free plan') && document.querySelectorAll('.nav-item').length === 8 && document.documentElement.scrollWidth <= innerWidth + 1`));
  await shot("screenshot-pro-mobile.png");
  check("service worker registered", await evalJs(`navigator.serviceWorker.getRegistration().then(r=>!!r)`));
  check("manifest linked", await evalJs(`!!document.querySelector('link[rel="manifest"]')`));
  // New-user workflow on mobile: remove samples, empty states, first habit, first goal
  await evalJs(`localStorage.removeItem('habitforge.v1')`);
  await send("Page.reload"); await wait(2500);
  check("welcome returns for a brand-new user", await evalJs(`document.body.textContent.includes('Welcome to HabitForge')`));
  await evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Remove samples, start empty').click()`);
  await wait(300);
  check("remove-samples confirm names the action", await evalJs(`[...document.querySelectorAll('.modal button')].some(b=>b.textContent==='Remove samples')`));
  await evalJs(`[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Remove samples').click()`);
  await wait(500);
  check("empty Today explains next step", await evalJs(`document.body.textContent.includes('No habits yet') && [...document.querySelectorAll('button')].some(b=>b.textContent==='Create your first habit')`));
  for (const [label, needle] of [["Calendar","No habits to show"],["Stats","No statistics yet"],["Goals","Create a habit first"],["Habits","No habits yet"]]) {
    await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('${label}')).click()`);
    await wait(300);
    check(`empty ${label} is helpful`, await evalJs(`document.body.textContent.includes('${needle}')`));
    check(`empty ${label} no overflow`, await evalJs(`document.documentElement.scrollWidth <= innerWidth + 1`));
  }
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Goals')).click()`);
  await wait(300);
  check("no competing New habit button on Goals", await evalJs(`document.querySelector('#addBtn').hidden === true`));
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Today')).click()`);
  await wait(300);
  await evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Create your first habit').click()`);
  await wait(300);
  await evalJs(`(()=>{const i=document.querySelector('.modal input');i.value='Stretch';i.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await evalJs(`[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Create habit').click()`);
  await wait(500);
  check("first habit created with name only", await evalJs(`document.body.textContent.includes('Stretch') && !document.body.textContent.includes('Welcome to HabitForge')`));
  await evalJs(`document.querySelector('.check-btn[aria-pressed="false"]').click()`);
  await wait(400);
  check("first check-in completes the day", await evalJs(`document.body.textContent.includes('All due habits are done')`));
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Goals')).click()`);
  await wait(300);
  check("empty Goals offers first goal", await evalJs(`[...document.querySelectorAll('button')].some(b=>b.textContent==='Create your first goal')`));

  // Templates, daily note, future-day guard, delete undo
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Today')).click()`);
  await wait(300);
  check("daily note card on Today", await evalJs(`document.body.textContent.includes('Daily note')`));
  await evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Add note').click()`);
  await wait(300);
  await evalJs(`(()=>{const t=document.querySelector('.modal textarea');t.value='Good energy today';t.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await evalJs(`[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Save note').click()`);
  await wait(400);
  check("daily note saved and shown", await evalJs(`document.body.textContent.includes('Good energy today')`));
  await evalJs(`document.querySelector('#addBtn').click()`);
  await wait(300);
  check("templates offered in editor", await evalJs(`[...document.querySelectorAll('.modal button')].some(b=>b.textContent==='Walk 8000 steps')`));
  await evalJs(`[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Walk 8000 steps').click()`);
  await wait(200);
  check("template fills editor", await evalJs(`document.querySelector('.modal input').value==='Walk 8000 steps'`));
  await evalJs(`[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Create habit').click()`);
  await wait(400);
  check("template habit created", await evalJs(`document.body.textContent.includes('Walk 8000 steps')`));
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Calendar')).click()`);
  await wait(300);
  await evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Next')).click()`);
  await wait(300);
  await evalJs(`document.querySelectorAll('.cal-day')[20].click()`);
  await wait(300);
  check("future day cannot be checked in", await evalJs(`document.body.textContent.includes('future day') && [...document.querySelectorAll('.modal .check-btn')].every(b=>b.disabled)`));
  await evalJs(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
  await wait(400);
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Habits')).click()`);
  await wait(300);
  await evalJs(`[...document.querySelectorAll('button')].filter(b=>b.textContent==='Delete')[0].click()`);
  await wait(300);
  await evalJs(`[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Delete habit').click()`);
  await wait(400);
  check("delete offers undo", await evalJs(`!!document.querySelector('.toast-undo')`));
  await evalJs(`document.querySelector('.toast-undo').click()`);
  await wait(400);
  check("undo restores deleted habit", await evalJs(`document.body.textContent.includes('Stretch')`));
  // Import preview with merge
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Settings')).click()`);
  await wait(300);
  await evalJs(`(async()=>{
    const backup=JSON.stringify({app:'HabitForge',kind:'habitforge-backup',version:2,data:{
      habits:[{id:'imp1',name:'Imported habit',startDate:'2026-01-01'}],
      checkins:{imp1:{'2026-01-01':{status:'done',value:1,updatedAt:5}}},goals:[],dailyNotes:{},settings:{}}});
    const input=document.querySelector('input[type=file]');
    const dt=new DataTransfer(); dt.items.add(new File([backup],'backup.json',{type:'application/json'}));
    input.files=dt.files; input.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await wait(600);
  check("import preview shows counts and merge choice", await evalJs(`document.body.textContent.includes('Import backup — preview') && document.body.textContent.includes('Backup file: 1 habits, 1 check-ins') && [...document.querySelectorAll('.modal button')].some(b=>b.textContent==='Merge into my data')`));
  await evalJs(`[...document.querySelectorAll('.modal button')].find(b=>b.textContent==='Merge into my data').click()`);
  await wait(500);
  await evalJs(`[...document.querySelectorAll('.nav-item')].find(b=>b.textContent.includes('Habits')).click()`);
  await wait(300);
  check("merge keeps current and adds imported", await evalJs(`document.body.textContent.includes('Imported habit') && document.body.textContent.includes('Stretch')`));
  // Reminder banner + snooze persistence
  await evalJs(`(()=>{const s=JSON.parse(localStorage.getItem('habitforge.v1'));s.settings.notifications=true;
    s.habits.push({id:'rem1',name:'Reminder habit',type:'binary',schedule:'daily',weekdays:[1,2,3,4,5],category:'Health',target:1,unit:'',weeklyTarget:3,intervalDays:2,graceDays:1,cue:'',reminderTime:'00:00',startDate:'2020-01-01',archived:false,createdAt:1,sortOrder:99});
    localStorage.setItem('habitforge.v1',JSON.stringify(s));localStorage.removeItem('habitforge.reminders');})()`);
  await send("Page.reload"); await wait(1500);
  check("reminder banner appears", await evalJs(`document.body.textContent.includes('Reminder: Reminder habit')`));
  await evalJs(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Snooze 1 hour').click()`);
  await wait(400);
  check("snooze hides banner and persists", await evalJs(`!document.body.textContent.includes('Reminder: Reminder habit') && (localStorage.getItem('habitforge.reminders')||'').includes('until')`));
  await send("Page.reload"); await wait(1500);
  check("snooze survives restart", await evalJs(`!document.body.textContent.includes('Reminder: Reminder habit')`));
  // Quota failure is loud and persistent
  await evalJs(`(()=>{window.__origSet=localStorage.setItem.bind(localStorage);
    localStorage.setItem=(k,v)=>{if(k==='habitforge.v1')throw new DOMException('quota','QuotaExceededError');return window.__origSet(k,v);};})()`);
  await evalJs(`document.querySelector('.check-btn[aria-pressed="false"]')?.click()`);
  await wait(800);
  check("storage failure banner shown", await evalJs(`document.body.textContent.includes('Data safety warning') && document.body.textContent.includes('only in memory')`));
  await evalJs(`localStorage.setItem=window.__origSet`);
  // Corrupt stored data preserved with warning
  await evalJs(`localStorage.setItem('habitforge.v1','{corrupt!!');localStorage.removeItem('habitforge.corrupt-backup')`);
  await send("Page.reload"); await wait(1500);
  check("corrupt data warning + original preserved", await evalJs(`document.body.textContent.includes('Data safety warning') && localStorage.getItem('habitforge.corrupt-backup')==='{corrupt!!'`));
  await evalJs(`localStorage.removeItem('habitforge.v1');localStorage.removeItem('habitforge.corrupt-backup');localStorage.removeItem('habitforge.reminders');localStorage.removeItem('habitforge.pre-import')`);
} finally {
  ws.close(); chrome.kill("SIGKILL"); server.close();
}
const failed = checks.filter(([, ok]) => !ok);
console.log(`Browser checks: ${checks.length - failed.length}/${checks.length} passed`);
console.log("Console errors:", consoleErrors.length ? consoleErrors : "none");
if (failed.length || consoleErrors.length) process.exit(1);
