const vm=require('node:vm');
const fs=require('node:fs');
const assert=require('node:assert/strict');
class E {
 constructor(){this.children=[];this.style={};this.hidden=false;this.disabled=false;this.value='';this.handlers={};}
 append(...s){this.children.push(...s)}
 prepend(s){this.children.unshift(s)}
 replaceChildren(...s){this.children=s}
 contains(s){return this.children.includes(s)}
 addEventListener(k,h){this.handlers[k]=h}
 reset(){}
 get all(){return [this.textContent??'',...this.children.map(c=>c.all)].join(' ')}
}
const a=()=>new Promise(r=>setTimeout(r,0));
const reply=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body});
async function client(){
 const e={},calls=[]; const el=k=>e[k]??=new E();const f=el('mesa-request');
 f.elements={asset:{value:'USDC'},side:{value:'buy'},quantity:{value:'10000'}};
 let answer=reply(503,{error:'not ready'}), post=0;
 vm.runInNewContext(fs.readFileSync('mesa.js','utf8'),{
  AbortSignal,sessionStorage:{getItem:()=> 'mock-demo-jwt'},localStorage:{getItem:()=>null},
  crypto:{randomUUID:()=> '11111111-1111-4111-8111-111111111111'},
  document:{getElementById:el,createElement:()=>new E()},
  fetch:async(path,opt)=>{calls.push([path,opt]); if(opt.method==='POST'){post++;return answer;}return reply(200,{items:[]});}
 });
 await a();assert.equal(f.hidden,false);
 await f.handlers.submit({preventDefault(){}});
 assert.doesNotMatch(el('mesa-status').textContent,/Pedido recebido/);
 answer=reply(201,{id:'rfq-demo',asset:'USDC',side:'buy',quantity:'10000',status:'pending_review'});
 await f.handlers.submit({preventDefault(){}});
 assert.match(el('mesa-status').textContent,/rfq-demo/);assert.equal(post,2);
 const bodies=calls.filter(c=>c[1].method==='POST').map(c=>JSON.parse(c[1].body));
 assert.equal(bodies[0].idempotencyKey,bodies[1].idempotencyKey);
 assert.deepEqual(Object.keys(bodies[1]).sort(),['asset','idempotencyKey','quantity','side']);
 assert.ok(calls.every(c=>c[0].startsWith('/api/v1/mesa/requests')));
}
async function admin(){
 const host=new E(),window={},calls=[];
 vm.runInNewContext(fs.readFileSync('admin-mesa.js','utf8'),{window,AbortSignal,Intl,Date,
  sessionStorage:{getItem:()=> 'mock-admin'},
  document:{createElement:()=>new E()},
  fetch:async(path)=>{calls.push(path);return path.includes('opportunities')?reply(200,{items:[],available:false}):reply(200,{items:[{createdAt:'2026-12-28T18:00:00Z',id:'rfq-demo',asset:'USDC',side:'buy',quantity:'10000',status:'pending_review'}]});}
 });
 await window.mountMesaAdmin(host,'mock-admin');
 assert.match(host.all,/rfq-demo/);assert.match(host.all,/Coletor indisponível/);
 assert.ok(calls.every(p=>p.startsWith('/api/v1/admin/mesa/')));
}
(async()=>{await client();await admin();console.log('Mesa shadow: protocolo, retry idempotente e estados de indisponibilidade OK');})().catch(e=>{console.error(e);process.exitCode=1});
