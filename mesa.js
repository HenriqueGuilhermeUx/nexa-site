(() => {
 const $=(id)=>document.getElementById(id), form=$('mesa-request'), status=$('mesa-status'), submit=$('mesa-submit'), items=$('mesa-items');
 const asset=['USDC','BTC','ETH','PAXG'], side=['buy','sell'];
 const token=()=>{for(const k of ['nexa_access_token','nexa_token']){const t=sessionStorage.getItem(k)||localStorage.getItem(k);if(t)return t;}return '';};
 let previous=null, busy=false;
 async function call(path,opt={}){
   const bearer=token();if(!bearer)throw new Error('401');
   const r=await fetch('/api/v1/mesa/requests'+path,{...opt,headers:{Authorization:'Bearer '+bearer,'Content-Type':'application/json',Accept:'application/json'},credentials:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error(String(r.status));return await r.json();
 }
 function showLogin(){form.hidden=true;$('mesa-login').hidden=false;status.textContent='Sessão necessária.';items.replaceChildren();}
 function append(x){const li=document.createElement('li');li.textContent=x.id+' · '+(x.side==='buy'?'Compra':'Venda')+' de '+x.quantity+' '+x.asset+' · '+(x.status==='pending_review'?'A revisar':x.status);items.append(li);}
 async function init(){if(!token())return showLogin();try{const j=await call('/me'); if(!Array.isArray(j.items))throw Error('response');items.replaceChildren();j.items.forEach(append);form.hidden=false;status.textContent='Disponível para enviar pedido para revisão.';}catch(e){if(e.message==='401')showLogin();else status.textContent='Pedidos indisponíveis no momento. Nenhum pedido foi enviado.';}}
 form.addEventListener('submit',async(e)=>{
   e.preventDefault();if(busy||form.hidden)return;
   const a=form.elements.asset.value, s=form.elements.side.value, q=form.elements.quantity.value.trim().replace(',','.');
   if(!asset.includes(a)||!side.includes(s)||!/^\d{1,12}(?:\.\d{1,8})?$/.test(q)||!(Number(q)>0)){status.textContent='Informe um volume válido, com até 8 casas decimais.';return;}
   const signature=[a,s,q].join(':');if(!previous||previous.signature!==signature)previous={signature,key:crypto.randomUUID()};
   busy=true;submit.disabled=true;status.textContent='Enviando para revisão…';
   try{const x=await call('',{method:'POST',body:JSON.stringify({asset:a,side:s,quantity:q,idempotencyKey:previous.key})});if(typeof x.id!=='string'||x.status!=='pending_review')throw Error('response');previous=null;form.reset();items.prepend((()=>{const li=document.createElement('li');li.textContent=x.id+' · '+x.quantity+' '+x.asset+' · A revisar';return li;})());status.textContent='Pedido recebido para revisão. Protocolo: '+x.id+'. Nenhuma ordem foi criada.';}
   catch(e){if(e.message==='401')showLogin();else if(e.message==='429')status.textContent='Limite de pedidos atingido. Aguarde antes de tentar novamente.';else status.textContent='Não consegui confirmar o pedido. Confira seus pedidos antes de reenviar.';}
   finally{busy=false;submit.disabled=false;}
 });
 init();
})();