#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';

const wallet=fs.readFileSync('wallet-v148.html','utf8');
const readiness=wallet.slice(wallet.indexOf('async function loadPixEntryReadiness()'), wallet.indexOf('async function createPix()'));
const deposit=wallet.slice(wallet.indexOf('<main id="deposit"'),wallet.indexOf('<main id="send"'));
assert.ok(readiness.length>200,'Readiness helper must exist');
assert.match(deposit,/id="pixEntryReadiness"/);
assert.match(deposit,/role="status"/);
assert.match(deposit,/id="createPixBtn"/);
assert.match(wallet,/if\(id==='deposit'\)\{void loadPixEntryReadiness\(\);void reportActualDepositScreen\(\);\}/);
const analytics=wallet.slice(wallet.indexOf('async function reportActualDepositScreen()'),wallet.indexOf('function go(id)'));
assert.match(analytics,/if\(!token\|\|!user\?\.id/);
assert.match(analytics,/stage:'deposit_screen_opened'/);
assert.match(analytics,/\/deposit-journey\/event/);
assert.match(analytics,/Authorization|headers:auth\(true\)/);
assert.doesNotMatch(analytics,/amountBrl|walletAddress|create-charge|transfer|privateKey|sendTransaction/);
assert.match(readiness,/\/fiat-deposit\/wallet-first\/entry-readiness/);
assert.match(readiness,/headers:auth\(false\)/);
assert.match(readiness,/output\.textContent=/);
assert.match(readiness,/result\?\.success===true&&result\?\.ready===false/);
assert.match(readiness,/button\.disabled=true/);
assert.match(readiness,/button\.disabled=false/);
assert.doesNotMatch(readiness,/innerHTML|\.post\(|method:'POST'|createPix\(|sendTransaction|wallet\.send|localStorage\.(?:setItem|removeItem)/);
assert.match(wallet,/async function createPix\(\).*?\/fiat-deposit\/woovi\/create-charge/s);
assert.match(wallet,/if\(user\?\.wallet\?\.privyLinked!==true\)/);
console.log('Nexa PWA readiness: authenticated GET, no side effects, safe text, unchanged financial creation route.');
