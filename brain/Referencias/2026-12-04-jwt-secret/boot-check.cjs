// Boots each built service without one required secret, then checks that the demo helper lets compose resolve it.
// Usage: node boot-check.cjs <built clone> <temp dir> [JWT_SECRET|INTERNAL_SHARED_SECRET]
const {spawnSync}=require('child_process'),fs=require('fs'),path=require('path');
const clone=process.argv[2], work=process.argv[3], name=process.argv[4]||'JWT_SECRET';
const SECRETS=['JWT_SECRET','INTERNAL_SHARED_SECRET'];
if(!SECRETS.includes(name)){console.error('unknown secret',name);process.exit(2);}
const env={...process.env}; delete env.NODE_ENV;
for(const s of SECRETS) env[s]='boot-check-dummy';
delete env[name];
// Dead endpoints: a service that wrongly boots must not touch the demo databases.
const dead={REDIS_URL:'redis://127.0.0.1:1',DATABASE_URL:'postgresql://x:x@127.0.0.1:1/x'};
for(const s of ['IDENTITY','CATALOG','ORDERING']) dead[s+'_DATABASE_URL']=dead.DATABASE_URL;
const preload=path.join(work,'preload.cjs');
fs.writeFileSync(preload,`const M=require('module'),p=require('path');const o=M._resolveFilename;M._resolveFilename=function(r,parent,...a){if(r.includes('generated/client')&&parent?.filename?.includes(p.sep+'dist'+p.sep)){const t=p.resolve(p.dirname(parent.filename),r).replace(p.sep+'dist'+p.sep,p.sep+'src'+p.sep);return o.call(this,t,parent,...a)}return o.call(this,r,parent,...a)};`);
let bad=0;
const report=(ok,...m)=>{if(!ok)bad++;console.log(ok?'PASA ':'FALLA',...m);};
for(const s of ['gateway','identity','catalog','session','ordering']){
  for(const [label,val] of [['ausente',undefined],['espacios','   ']]){
    const e={...env,...dead}; if(val!==undefined)e[name]=val;
    const r=spawnSync(process.execPath,['-r',preload,`services/${s}/dist/index.js`],{cwd:clone,env:e,encoding:'utf8',timeout:8000});
    const ok=r.status!==0&&r.signal===null&&r.stderr.includes(name+' environment variable is required');
    report(ok,s,label,'exit',r.status,r.signal||'',ok?'':r.stderr.slice(0,200));
  }
}
(async()=>{
  const lib=f=>import('file:///'+path.join(clone,'scripts/lib',f).split(path.sep).join('/'));
  const ensure=name==='JWT_SECRET'
    ?(await lib('ensure-jwt-secret.mjs')).ensureJwtSecret
    :await lib('ensure-env-secret.mjs').then(m=>o=>m.ensureEnvSecret({...o,name}),()=>null);
  const root=fs.mkdtempSync(path.join(work,'compose-')); fs.copyFileSync(path.join(clone,'docker-compose.yml'),path.join(root,'docker-compose.yml'));
  const cfg=()=>spawnSync('docker',['compose','--profile','services','config','-q'],{cwd:root,env,encoding:'utf8'});
  const a=cfg(); report(a.status!==0&&a.stderr.includes(name+' is required'),'compose sin secreto exit',a.status);
  if(!ensure) report(false,'helper + compose: falta scripts/lib/ensure-env-secret.mjs');
  else{const g=ensure({rootDir:root,env}),b=cfg(),again=ensure({rootDir:root,env});
    report(g.generated&&b.status===0&&!again.generated,'helper + compose',{generado:g.generated,compose:b.status,segunda:again.generated});}
  process.exit(bad?1:0);
})();
