// Mide el scroll horizontal de /kds en Chrome headless (1920x889).
// Uso: node measure-kds.mjs   (admin en http://localhost:3000, admin/admin). Solo lee.
// exit 0 = sin scroll horizontal; exit 1 = lo hay.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
const W = 1920, H = 889, PORT = 9355, BASE = 'http://localhost:3000';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'resto-modals-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let failed = 0, ws;
try {
  let t;
  for (let i = 0; i < 40 && !t; i++) { try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page'); } catch {} await sleep(250); }
  ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let id = 0; const pend = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) pend.get(m.id)?.(m.result ?? m); };
  const cmd = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (x) => { const r = await cmd('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); return r.exceptionDetails ? 'ERR ' + r.exceptionDetails.exception?.description : r.result?.value; };
  const go = async (u) => { await cmd('Page.navigate', { url: BASE + u }); await sleep(5000); };
  await cmd('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await go('/login');
  await ev(`(()=>{const s=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}))};const i=[...document.querySelectorAll('input')];s(i[0],'admin');s(i.find(x=>x.type==='password'),'admin');document.querySelector('button[type=submit]').click()})()`);
  await sleep(5000);

  const M=`(()=>{const o=[...document.querySelectorAll('*')].filter(e=>e.scrollWidth-e.clientWidth>1&&/auto|scroll/.test(getComputedStyle(e).overflowX)).map(e=>[e.tagName,e.dataset.component||e.className||'',e.scrollWidth-e.clientWidth]);return JSON.stringify({doc:document.documentElement.scrollWidth-innerWidth,o})})()`;
  await go('/kds');
  const m = JSON.parse(await ev(M)); const seen = await ev(`!!document.querySelector('[data-testid=kds-monitor-title]')`);
  if (!seen || m.doc > 0 || m.o.length) failed = 1;
  console.log(failed ? 'FALLA' : 'PASA', '/kds', seen ? '' : '(no cargo)', JSON.stringify(m));
} finally { try { ws?.close(); } catch {} chrome.kill(); }
process.exit(failed ? 1 : 0);
