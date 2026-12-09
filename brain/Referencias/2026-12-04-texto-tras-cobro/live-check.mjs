// Igual que ../2026-12-04-defectos-previos-wip/live-check.mjs, mas el texto "Tu pedido sigue en preparacion" antes y despues del cobro. Uso: node live-check.mjs <carpeta-capturas>
// Pone el modo en hybrid, abre una mesa libre por QR y al terminar deja el modo, la sesion y las llamadas como estaban.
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
  let id=0; const pend=new Map(), reqs=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id)pend.get(m.id)?.(m.result??m); else if(m.method==='Network.requestWillBeSent'&&m.params.request.method==='POST')reqs.push(m.params.request.url+' '+(m.params.request.postData||''))};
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

  // U5 y U2: hoja de producto y carrito
  await ev(`(()=>{const e=[...document.querySelectorAll('*')].filter(x=>x.children.length===0&&x.textContent.trim()===${JSON.stringify(prod.name)}).pop();let n=e;while(n&&n.tagName!=='BUTTON'&&n.getAttribute('role')!=='button')n=n.parentElement;(n||e).click()})()`);
  check(await until(`!!document.querySelector('[role=dialog] input[type=checkbox]')`),'hoja de producto abierta');
  await shot('1-hoja');
  const req=await ev(`(()=>{const s=[...document.querySelectorAll('[role=dialog] span')].find(x=>x.textContent.trim()==='(Obligatorio)');return s?getComputedStyle(s).color:null})()`);
  const lum=c=>{const [r,g,b]=c.match(/[\d.]+/g).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
  const ratio=req?(lum('rgb(166,166,166)')+.05)/(lum(req)+.05):0;
  check(ratio>=4.5,'U5 contraste de (Obligatorio)',{color:req,ratio:+ratio.toFixed(2)});
  for(const o of picks) await ev(`(()=>{const c=document.querySelector('[role=dialog] input[aria-label=${JSON.stringify(o.name)}]');if(c&&!c.checked)c.click()})()`);
  await sleep(300); console.log('click',await click('Añadir al carrito')); await sleep(2500);
  await ev(`document.querySelector('[aria-label^="Carrito con"]')?.click()`); await sleep(1000);
  const cart=await ev(`[...document.querySelectorAll('[role=dialog]')].pop()?.innerText||''`); await shot('2-carrito');
  check(picks.every(o=>cart.includes(o.name))&&!/Opci[oó]n\b/.test(cart),'U2 nombres reales en el carrito',cart.replace(/\s+/g,' ').slice(0,220));
  const total=await ev(`[...document.querySelectorAll('[role=dialog] button')].map(b=>b.textContent).find(x=>x.includes('Enviar Pedido'))||''`);
  check(digits(total)===expected,'U2 subtotal con recargos',{boton:total,expected});
  console.log('click',await click('Enviar Pedido'));
  const order=await until(`document.querySelector('[data-testid="session-orders-list"]')?.innerText`);
  check(!!order,'pedido confirmado y visible');
  const list=(await j('GET','/v1/orders',null,A)).d, mine=list.find(o=>o.sessionId===sid); orderId=mine?.id;
  check(Number(mine?.total)===expected,'U2 total del pedido igual al del carrito',mine?.total);

  // U1: pedir la cuenta
  console.log('click',await click('Tarjeta (Datáfono)')); await sleep(300);
  console.log('click',await click('Pedir la cuenta')); await until(`!!document.querySelector('[data-testid="bill-status-banner"]')`); await sleep(1500);
  const calls=(await j('GET','/v1/service-calls',null,A)).d.filter(c=>c.sessionId===sid);
  check(calls.length===1&&calls[0].type==='BILL_REQUEST'&&/Tarjeta/.test(calls[0].note||''),'U1 una sola llamada con su nota',calls.map(c=>[c.type,c.note]));
  check(!reqs.some(r=>r.includes('/v1/service-calls')),'U1 la PWA no crea llamadas aparte',reqs.filter(r=>/bill-request|service-calls/.test(r)));

  // Texto tras el cobro: llamar al mesero con el pedido en preparacion, antes de cobrar
  console.log('click',await click('Llamar al mesero')); await until(`!!document.querySelector('[data-testid="waiter-status-banner"]')`); await sleep(500);
  const before=await ev(`(document.body.innerText.match(/sigue en preparaci[oó]n/g)||[]).length`);
  check(before===2,'con el pedido en preparacion se ven los dos avisos',before);

  // U3: cobrar igual y cerrar pedidos
  const pay=await j('POST','/v1/checkout/confirm',{sessionId:sid,tableId,method:'CARD',closePendingOrders:true},A);
  check(pay.s===201,'cobro con closePendingOrders',pay.s===201?undefined:pay);
  const o=(await j('GET',`/v1/orders/${orderId}`,null,A)).d; console.log('API',o.status,o.cancelReason);
  await sleep(8000); const txt=await ev(`document.body.innerText`); await shot('3-tras-cobro');
  check(/Pagado/.test(txt)&&/se cobró con tu cuenta/.test(txt)&&!/Cancelado|Pedido cancelado/.test(txt),'U3 el pedido se ve Pagado sin recargar',txt.replace(/\s+/g,' ').slice(0,260));
  const after=await ev(`(document.body.innerText.match(/sigue en preparaci[oó]n/g)||[]).length`);
  check(after===0,'tras el cobro, sin recargar, no dice que sigue en preparacion',after);
  await cmd('Page.reload'); await sleep(6000); const txt2=await ev(`document.body.innerText`); await shot('4-tras-recarga');
  console.log('tras recargar:',txt2.replace(/\s+/g,' ').slice(0,260));
  check(!/Pedido cancelado|Cancelado/.test(txt2),'U3 tras recargar no se ve Cancelado');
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
