import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
const Core=(await import("../core.js")).default||globalThis.HabitForgeCore;
test("Persian/Arabic digits normalize to English",()=>{assert.equal(Core.normalizeDigits("۱۵٤٫۵"),"154.5")});
test("numeric inputs are en/ltr with inputmode",()=>{const s=fs.readFileSync(new URL("../app.js",import.meta.url),"utf8");assert.match(s,/el\.lang = "en"; el\.dir = "ltr"/);assert.match(s,/inputMode/);assert.doesNotMatch(s,/toLocaleDateString\(undefined/);});
