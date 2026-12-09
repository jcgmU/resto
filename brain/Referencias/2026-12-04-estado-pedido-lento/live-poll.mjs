// Mide en la PWA real cada cuanto se consulta el pedido. Derivado de ../2026-12-04-texto-tras-cobro/live-check.mjs. Uso: node live-poll.mjs
import { spawn } from 'node:child_process';
import os from 'node:os'; import path from 'node:path'; import fs from 'node:fs';
const G='http://localhost:4000', PWA='http://localhost:3001', PORT=9345, OUT=process.argv[2]||os.tmpdir();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const j=async(m,u,b,h={})=>{const r=await fetch(G+u,{method:m,headers:{'Content-Type':'application/json',...h},body:b?JSON.stringify(b):undefined});const t=await r.text();let d;try{d=JSON.parse(t)}catch{d=t}return{s:r.status,d}};
let fail=0; const check=(ok,n,x)=>{if(!ok)fail++;console.log(ok?'PASA ':'FALLA',n,x===undefined?'':JSON.stringify(x))};
const digits=s=>Number(String(s).replace(/[^0-9]/g,''));
const A={Authorization:'Bearer '+(await j('POST','/v1/auth/login',{email:'admin',password:'admin'})).d.tokens.accessToken};
const settings=(await j('GET','/v1/tenant/settings',null,A)).d;
const busy=new Set((await j('GET','/v1/sessions',null,A)).d.filter(s=>s.status!=='closed').map(s=>s.tableId));
const rawT=(await j('GET','/v1/tables',null,A)).d, tables=Array.isArray(rawT)?rawT:rawT.data;
const products=(await j('POST','/v1/graphql',{query:'{products{id name price isAvailable modifierGroups{id name isRequired options{id name priceDelta}}}}'},A)).d.data.products;
const prod=products.find(p=>p.isAvailable&&p.modifierGroups?.length>=2&&p.modifierGroups.some(g=>g.isRequired)&&p.modifierGroups.some(g=>g.options.some(o=>Number(o.priceDelta)>0)));
if(!prod) throw new Error('ningun producto con 2 grupos de modificadores y recargo');
const picks=prod.modifierGroups.map(g=>g.options.find(o=>Number(o.priceDelta)>0)||g.options[0]);
const expected=Number(prod.price)+picks.reduce((a,o)=>a+Number(o.priceDelta||0),0);
let tableId, qr;
for(const t of tables){const id=t.tableId||t.id; if(busy.has(id)||t.status==='INACTIVE'||t.status==='inactive')continue; const r=await j('GET',`/v1/tables/${id}/qr`,null,A); if(r.s===200){tableId=id;qr=r.d;break}}
const link=(JSON.stringify(qr).match(/\/t\/[^"\\]+\?k=[^"\\&]+/)||[])[0];
if(!link) throw new Error('sin enlace QR: '+JSON.stringify(qr).slice(0,200));
console.log('producto',prod.name,'opciones',picks.map(o=>o.name+' +'+o.priceDelta).join(', '),'esperado',expected);
let chrome, ws, sid, orderId;
try{
  console.log('modo hybrid',(await j('PATCH','/v1/tenant/settings',{operatingMode:'hybrid'},A)).s);
  const prof=fs.mkdtempSync(path.join(os.tmpdir(),'resto-live-'));
  chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+prof,'--no-first-run','about:blank'],{stdio:'ignore'});
  let t; for(let i=0;i<40&&!t;i++){try{t=(await(await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(x=>x.type==='page')}catch{} await sleep(250)}
  ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
  let id=0; const pend=new Map(), reqs=[], gets=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id)pend.get(m.id)?.(m.result??m); else if(m.method==='Network.requestWillBeSent'&&m.params.request.method==='GET')gets.push({u:m.params.request.url,t:Date.now()})};
  const cmd=(method,params={})=>new Promise(r=>{const i=++id;pend.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
  const ev=async x=>{const r=await cmd('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});return r.exceptionDetails?'ERR '+r.exceptionDetails.exception?.description:r.result?.value};
  const until=async(x,ms=15000)=>{for(let i=0;i<ms/250;i++){const v=await ev(x);if(v&&!String(v).startsWith('ERR'))return v;await sleep(250)}return null};
  const click=(txt,sel='button')=>ev(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(sel)})].filter(x=>x.textContent.includes(${JSON.stringify(txt)})&&!x.disabled).pop();if(!b)return null;b.click();return b.textContent.trim().slice(0,50)})()`);
  const shot=async n=>{const s=await cmd('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(OUT,n+'.png'),Buffer.from(s.data,'base64'))};
  await cmd('Network.enable'); await cmd('Page.enable');
  await cmd('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await cmd('Page.navigate',{url:PWA+link});
  await until(`location.pathname.endsWith('/menu')&&document.body.innerText.includes(${JSON.stringify(prod.name)})`,40000);
  await sleep(1500);
  sid=(await j('GET','/v1/sessions',null,A)).d.find(s=>s.tableId===tableId&&s.status!=='closed')?.sessionId;
  check(!!sid,'sesion QR abierta',sid);

  await ev(`(()=>{const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0&&x.textContent.trim()===${JSON.stringify(prod.name)}).pop();let n=e;while(n&&n.tagName!=='BUTTON'&&n.getAttribute('role')!=='button')n=n.parentElement;(n||e).click()})()`);
  check(await until(`!!document.querySelector('[role=dialog] input[type=checkbox]')`),'hoja de producto abierta');
  for(const o of picks) await ev(`(()=>{const c=document.querySelector('[role=dialog] input[aria-label=${JSON.stringify(o.name)}]');if(c&&!c.checked)c.click()})()`);
  await sleep(300); console.log('click',await click('Añadir al carrito')); await sleep(2500);
  await ev(`document.querySelector('[aria-label^="Carrito con"]')?.click()`); await sleep(1000);
  console.log('click',await click('Enviar Pedido'));
  const order=await until(`document.querySelector('[data-testid="session-orders-list"]')?.innerText`);
  const list=(await j('GET','/v1/orders',null,A)).d, mine=list.find(o=>o.sessionId===sid); orderId=mine?.id;

  const t0=Date.now(); await sleep(26000);
  const hits=gets.filter(g=>g.t>=t0&&g.u.split('?')[0].endsWith('/v1/orders/'+orderId)).map(g=>g.t);
  const marks=[t0,...hits,Date.now()], gaps=marks.slice(1).map((v,k)=>+((v-marks[k])/1000).toFixed(1));
  console.log('consultas del pedido',hits.length,'huecos s',gaps.join(' '),'consultas de carrito',gets.filter(g=>g.t>=t0&&/cart/.test(g.u)).length);
  check(hits.length>=4&&Math.max(...gaps)<=6.5,'el estado se consulta cada ~5 s',{n:hits.length,max:Math.max(...gaps)});
  await j('PATCH','/v1/orders/'+orderId+'/status',{status:'IN_KITCHEN'},A); const c0=Date.now();
  const seen=await until('document.querySelector("[data-testid=session-orders-list]")?.innerText.includes("se está preparando")',20000);
  const dt=(Date.now()-c0)/1000; console.log('cambio visible en s',seen?dt:null);
  check(!!seen&&dt<=6.5,'el cambio de estado se ve en un intervalo');
}finally{
  try{ws?.close()}catch{} chrome?.kill();
  if(orderId){const o=(await j('GET',`/v1/orders/${orderId}`,null,A)).d; if(['PLACED','IN_KITCHEN','READY'].includes(o.status)) console.log('cancelar orden',(await j('PATCH',`/v1/orders/${orderId}/status`,{status:'CANCELLED'},A)).s)}
  if(sid) for(const c of (await j('GET','/v1/service-calls',null,A)).d.filter(c=>c.sessionId===sid)) console.log('resolver llamada',(await j('PATCH',`/v1/service-calls/${c.callId}/resolve`,null,A)).s);
  const s=(await j('GET','/v1/sessions',null,A)).d.find(x=>x.tableId===tableId&&x.status!=='closed'); if(s) console.log('cerrar sesion',(await j('PATCH',`/v1/sessions/${s.sessionId}/close`,null,A)).s);
  console.log('modo',(await j('PATCH','/v1/tenant/settings',{operatingMode:settings.operatingMode},A)).s);
  const st=(await j('GET','/v1/tenant/settings',null,A)).d;
  console.log('limpieza: sesiones',(await j('GET','/v1/sessions',null,A)).d.filter(x=>x.status!=='closed').length,'pedidos activos',(await j('GET','/v1/orders',null,A)).d.filter(x=>['PLACED','IN_KITCHEN','READY'].includes(x.status)).length,'llamadas',(await j('GET','/v1/service-calls',null,A)).d.length,'modo',st.operatingMode,st.estimatedPrepMinutes);
}
console.log(fail?`FALLA: ${fail}`:'TODO PASA'); process.exit(fail?1:0);
