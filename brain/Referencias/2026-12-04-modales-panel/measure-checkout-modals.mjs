// Mide en vivo los dos modales de cobro de /checkout. Uso: node measure-checkout-modals.mjs <captura.png>
// Crea una sesion y un pedido de prueba; al terminar cancela el pedido y cierra la sesion. exit 0 = centrados.
import { spawn } from 'node:child_process';
import os from 'node:os'; import path from 'node:path'; import fs from 'node:fs';
const G='http://localhost:4000', BASE='http://localhost:3000', PORT=9344, W=1920, H=889;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const j=async(m,u,b,h={})=>{const r=await fetch(G+u,{method:m,headers:{'Content-Type':'application/json',...h},body:b?JSON.stringify(b):undefined});const t=await r.text();let d;try{d=JSON.parse(t)}catch{d=t}return{s:r.status,d}};
const tok=(await j('POST','/v1/auth/login',{email:'admin',password:'admin'})).d.tokens.accessToken, A={Authorization:'Bearer '+tok};
const sessions=(await j('GET','/v1/sessions',null,A)).d; const open=sessions.filter(s=>s.status!=='closed');
console.log('sesiones abiertas antes', open.length);
const tables=(await j('GET','/v1/tables',null,A)).d; const busy=new Set(open.map(s=>s.tableId));
const tb=(Array.isArray(tables)?tables:tables.data).find(t=>!busy.has(t.tableId||t.id)); const tableId=tb.tableId||tb.id;
const prods=(await j('POST','/v1/graphql',{query:'{products{id name modifierGroups{isRequired}}}'},A)).d.data.products;
const p=prods.find(x=>!x.modifierGroups?.some(g=>g.isRequired));
const o=await j('POST','/v1/sessions/staff-open',{tableId},A); const sid=o.d.session?.sessionId||o.d.sessionId;
let orderId, chrome, ws, fail=0;
try{
  const SH={...A,'x-session-id':sid};
  console.log('cart',(await j('POST','/v1/cart/items',{sessionId:sid,productId:p.id,quantity:1,modifiers:[]},SH)).s);
  const c=await j('POST','/v1/cart/confirm',{sessionId:sid,tableId},SH); orderId=c.d.id; console.log('orden',c.s,c.d.status);
  const prof=fs.mkdtempSync(path.join(os.tmpdir(),'resto-u16-'));
  chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--remote-debugging-port='+PORT,'--user-data-dir='+prof,'--no-first-run','about:blank'],{stdio:'ignore'});
  let t; for(let i=0;i<40&&!t;i++){try{t=(await(await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(x=>x.type==='page')}catch{} await sleep(250)}
  ws=new WebSocket(t.webSocketDebuggerUrl); await new Promise(r=>ws.onopen=r);
  let id=0; const pend=new Map(); ws.onmessage=e=>{const m=JSON.parse(e.data); if(m.id)pend.get(m.id)?.(m.result??m)};
  const cmd=(method,params={})=>new Promise(r=>{const i=++id;pend.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
  const ev=async x=>{const r=await cmd('Runtime.evaluate',{expression:x,awaitPromise:true,returnByValue:true});return r.exceptionDetails?'ERR '+r.exceptionDetails.exception?.description:r.result?.value};
  const go=async u=>{await cmd('Page.navigate',{url:BASE+u});await sleep(6000)};
  await cmd('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:false});
  await go('/login');
  await ev(`(()=>{const s=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}))};const i=[...document.querySelectorAll('input')];s(i[0],'admin');s(i.find(x=>x.type==='password'),'admin');document.querySelector('button[type=submit]').click()})()`);
  await sleep(5000);
  await go('/checkout?session='+sid+'&tableId='+tableId);
  const click=(txt,scope='document')=>ev(`(()=>{const r=${scope};const b=[...r.querySelectorAll('button')].filter(x=>x.textContent.trim().startsWith(${JSON.stringify(txt)})&&!x.disabled).pop();if(!b)return 'NO ENCONTRADO';b.click();return b.textContent.trim()})()`);
  const measure=`(()=>{const d=[...document.querySelectorAll('[role=dialog]')].pop();if(!d)return null;const c=getComputedStyle(d).position==='fixed'?d.firstElementChild:d;const r=c.getBoundingClientRect();const b=[...d.querySelectorAll('button')].map(x=>x.getBoundingClientRect().bottom);return {titulo:d.textContent.replace(/[\s\S]*}/,'').slice(0,45),inCard:!!d.closest('[data-component="bento-card"]'),top:Math.round(r.top),dx:Math.round(r.left+r.width/2-document.documentElement.clientWidth/2),dy:Math.round(r.top+r.height/2-innerHeight/2),lastBtn:Math.round(Math.max(...b))}})()`;
  const check=async n=>{const a=await ev(measure);await ev('window.scrollTo(0,600)');await sleep(300);const b=await ev(measure);await ev('window.scrollTo(0,0)');const ok=[a,b].every(m=>m&&Math.abs(m.dx)<=2&&Math.abs(m.dy)<=2&&m.top>=0&&m.lastBtn<=H);if(!ok)fail++;console.log(ok?'PASA':'FALLA',n,JSON.stringify(a),JSON.stringify(b))};
  console.log(await click('Efectivo')); await sleep(500);
  console.log(await click('Registrar cobro')); await sleep(900); await check('Registrar cobro');
  console.log(await click('Confirmar cobro',"[...document.querySelectorAll('[role=dialog]')].pop()||document")); await sleep(3000);
  console.log(await click('Cobrar igual')); await sleep(900); await check('Cobrar igual');
  const shot=await cmd('Page.captureScreenshot',{format:'png'}); fs.writeFileSync(process.argv[2],Buffer.from(shot.data,'base64'));
  console.log(await click('Cancelar',"[...document.querySelectorAll('[role=dialog]')].pop()||document")); await sleep(500);
  console.log('dialogos tras cancelar', await ev(`document.querySelectorAll('[role=dialog]').length`));
}finally{
  try{ws?.close()}catch{} chrome?.kill();
  if(orderId) console.log('cancelar orden',(await j('PATCH',`/v1/orders/${orderId}/status`,{status:'CANCELLED'},A)).s);
  console.log('cerrar sesion',(await j('PATCH',`/v1/sessions/${sid}/close`,null,A)).s);
  const s2=(await j('GET','/v1/sessions',null,A)).d.filter(s=>s.status!=='closed').length;
  const o2=(await j('GET','/v1/orders',null,A)).d.filter(x=>['PLACED','IN_KITCHEN','READY'].includes(x.status)).length;
  const st=(await j('GET','/v1/tenant/settings',null,A)).d;
  console.log('limpieza: sesiones',s2,'ordenes activas',o2,'modo',st.operatingMode,st.estimatedPrepMinutes);
}
process.exit(fail?1:0);
