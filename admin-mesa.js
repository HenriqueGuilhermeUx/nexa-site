(() => {
 const el=(tag,value)=>{const node=document.createElement(tag);if(value!=null)node.textContent=String(value);return node;};
 const money=(v)=>typeof v==='number'&&Number.isFinite(v)?v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}):'Custos pendentes';
 const date=(v)=>typeof v==='number'&&Number.isFinite(v)?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'medium'}).format(v):typeof v==='string'&&!Number.isNaN(Date.parse(v))?date(Date.parse(v)):'—';
 function section(host,title){const s=el('section');s.className='card';s.append(el('h3',title));host.append(s);return s;}
 function write(host, headers, items){
   if(!items.length){host.append(el('p','Nenhum registro disponível neste período.'));return;}
   const box=el('div');box.style.overflowX='auto';const t=el('table'); const head=el('tr');
   for(const v of headers)head.append(el('th',v));const thead=el('thead');thead.append(head);t.append(thead);
   const body=el('tbody');for(const vals of items){const tr=el('tr');for(const v of vals)tr.append(el('td',v));body.append(tr);}t.append(body);box.append(t);host.append(box);
 }
 async function list(path,bearer){
   const r=await fetch('/api/v1/admin/mesa/'+path+'?limit=40',{headers:{Authorization:'Bearer '+bearer,Accept:'application/json'},cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(9000)});
   if(!r.ok)throw new Error(String(r.status));const j=await r.json();if(!Array.isArray(j.items)||j.available===false)throw Error('unavailable');return j.items;
 }
 window.mountMesaAdmin=async function(host,bearer){
   if(!bearer)return;
   const loading=el('p','Consultando histórico protegido…');host.replaceChildren(loading);
   const [requests,history]=await Promise.allSettled([list('requests',bearer),list('opportunities',bearer)]);
   if(!host.contains(loading)||sessionStorage.getItem('nexa_admin_token')!==bearer)return;
   host.replaceChildren();host.append(el('p','Modo sombra. Oportunidades não são ordens; pedidos não geram cotação firme ou movimentação.'));
   const a=section(host,'Pedidos de cotação');
   if(requests.status==='fulfilled')write(a,['Recebido (Brasília)','Protocolo','Ativo','Lado','Volume','Status'],requests.value.map(x=>[date(x.createdAt),x.id,x.asset,x.side==='buy'?'Compra':'Venda',x.quantity,x.status==='pending_review'?'A revisar':x.status]));
   else a.append(el('p','Pedidos indisponíveis: não foi possível carregar a integração.'));
   const b=section(host,'Oportunidades registradas');
   if(history.status==='fulfilled'){
     const flat=history.value.flatMap(x=>{const y=x.result??x;return Array.isArray(y.routes)&&y.routes.length?y.routes.map(r=>[date(y.collectedAt),y.asset,y.quantity,r.buy+' → '+r.sell,money(r.gross),money(r.net),typeof r.net==='number'?(r.net>0?'Positivo na amostra':'Sem margem'):'Custos pendentes']):[[date(y.collectedAt),y.asset,y.quantity,'Sem rota comparável','—','—','Sem liquidez ou fonte']];});
     write(b,['Captura (Brasília)','Ativo','Volume','Rota','Bruto','Líquido estimado','Leitura'],flat);
   }else b.append(el('p','Coletor indisponível ou não ligado. Nenhum histórico foi presumido.'));
 };
})();