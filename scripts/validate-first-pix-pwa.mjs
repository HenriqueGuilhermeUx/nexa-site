#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';

const wallet = fs.readFileSync('wallet-v148.html','utf8');
const form = wallet.slice(wallet.indexOf('<main id="deposit"'), wallet.indexOf('<main id="withdraw"'));
assert.ok(form.length > 0,'Deposit form must remain present');
assert.match(form,/id="depositAmount"/);
assert.match(form,/placeholder="R\$ 10,00"/);
for(const value of ['10','25','50','100']){
  assert.ok(form.includes(`onclick="$(\'depositAmount\').value=\'${value}\'"`),`Missing safe Pix preset ${value}`);
}
assert.match(form,/Gerar Pix/);
assert.match(form,/O USDC final depende da cotação e das taxas aplicáveis/);
assert.match(wallet,/if\(amountBrl<10\)throw new Error\('Depósito Pix mínimo: R\$ 10,00/);
assert.match(wallet,/user\?\.wallet\?\.privyLinked!==true/);
assert.match(wallet,/\/fiat-deposit\/woovi\/create-charge/);
assert.match(wallet,/\/fiat-deposit\/wallet-first\/status\//);
const presetCallbacks=[...form.matchAll(/onclick="([^"]+)"[^>]*>R\$ (10|25|50|100)<\/button>/g)].map(m=>m[1]);
assert.equal(presetCallbacks.length,4);
assert.ok(presetCallbacks.every(code=>/^\$\('depositAmount'\)\.value='(?:10|25|50|100)'$/.test(code)),
'Presets must only change the text field and never create charges');
console.log('Nexa first Pix PWA: R$10 low-friction amounts, customer authorization, unchanged Pix backend and wallet safeguards.');
