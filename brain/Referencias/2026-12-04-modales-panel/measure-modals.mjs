// Mide los modales del panel en Chrome headless (1920x889), con la pagina arriba y desplazada.
// Uso: node measure-modals.mjs   (admin en http://localhost:3000, admin/admin). Solo abre modales, no confirma nada.
// exit 0 = todos centrados y con sus botones visibles; exit 1 = alguno falla.
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
const W = 1920, H = 889, PORT = 9333, BASE = 'http://localhost:3000';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'resto-modals-'));
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
// [ruta, textos exactos de los botones que se pulsan en orden]
const CASES = [
  ['/dashboard', ['+ Nueva Mesa']], ['/dashboard', ['Zonas']], ['/dashboard', ['Reservar']],
  ['/dashboard', ['Ver QR']], ['/dashboard', ['Editar']], ['/dashboard', ['Eliminar']],
  ['/dashboard', ['Modo gestión', 'Crear en lote']],
  ['/ajustes', ['*Agregar']], ['/menu', ['*Nuevo producto']], ['/menu', ['*categoría']],
];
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
  const measure = `(()=>{const d=[...document.querySelectorAll('[role=dialog]')].pop();if(!d)return null;const c=getComputedStyle(d).position==='fixed'?d.firstElementChild:d;const r=c.getBoundingClientRect();const b=[...d.querySelectorAll('button')].map(x=>x.getBoundingClientRect().bottom);const vw=document.documentElement.clientWidth;return {top:Math.round(r.top),bottom:Math.round(r.bottom),dx:Math.round(r.left+r.width/2-vw/2),dy:Math.round(r.top+r.height/2-innerHeight/2),lastBtn:Math.round(Math.max(...b))}})()`;
  for (const [url, steps] of CASES) {
    await go(url);
    let label = '';
    for (const s of steps) {
      label = await ev(`(()=>{const s=${JSON.stringify(s)}.toLowerCase();const m=x=>{const t=x.textContent.trim().toLowerCase();return s[0]==='*'?t.includes(s.slice(1)):t===s};const b=[...document.querySelectorAll('button')].find(m);if(!b)return '';b.click();return b.textContent.trim()})()`);
      await sleep(900);
    }
    const a = await ev(measure); await ev('window.scrollTo(0,600)'); await sleep(300); const b = await ev(measure);
    const ok = [a, b].every((m) => m && Math.abs(m.dx) <= 2 && Math.abs(m.dy) <= 2 && m.top >= 0 && m.lastBtn <= H);
    if (!ok) failed++;
    console.log(ok ? 'PASA ' : 'FALLA', url, JSON.stringify(steps), label ? `[${label}]` : '[boton no encontrado]', 'arriba', JSON.stringify(a), 'scroll', JSON.stringify(b));
  }
} finally { try { ws?.close(); } catch {} chrome.kill(); }
console.log(failed ? `${failed} modales fallan` : 'Todos los modales centrados y visibles');
process.exit(failed ? 1 : 0);
