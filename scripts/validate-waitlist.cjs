// Guarda estática da lista de espera (21/12/2026): abertura pausada até
// janeiro, formulário sem CPF/senha, consentimento obrigatório, CTAs
// apontando para a lista, login existente intacto, sem promessa indevida.
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = (path) => fs.readFileSync(path, 'utf8');
const cadastro = read('cadastro.html');
const mode = read('signup-mode.js');
const adminHtml = read('admin-waitlist.html');
const adminJs = read('admin-waitlist.js');
const netlify = read('netlify.toml');

// Modo: padrão fail-closed (lista ON) + config pública do backend.
assert.match(mode, /DEFAULT_WAITLIST_MODE:\s*true/);
assert.match(mode, /\/public\/signup-status/);
assert.match(mode, /signupsEnabled/);
assert.match(mode, /waitlistMode/);

// Tela: lista visível por padrão, abertura oculta até sinal explícito.
assert.match(cadastro, /Abertura de contas pausada até janeiro/);
assert.match(cadastro, /id="waitlistForm"/);
assert.match(cadastro, /id="cadastroForm" hidden/);
assert.match(cadastro, /Você está na lista\./);
assert.match(cadastro, /Avisamos quando abrir/);
assert.match(cadastro, /\/waitlist/);
assert.match(cadastro, /consent:\s*true/);
assert.match(cadastro, /consentVersion:\s*'waitlist-lgpd-v1'/);
assert.match(cadastro, /x-captcha-token/);
assert.match(cadastro, /id="wlConsent" type="checkbox" required/);
assert.match(cadastro, /id="wlPhone"[^>]*type="tel"/);
assert.doesNotMatch(
  cadastro.slice(cadastro.indexOf('id="waitlistForm"'), cadastro.indexOf('id="cadastroForm"')),
  /id="wl(Cpf|Password)"/,
  'lista de espera não pede CPF nem senha',
);
// Erros tratados: rate limit, descartável, Turnstile.
assert.match(cadastro, /status === 429/);
assert.match(cadastro, /disposable\|descart/);
assert.match(cadastro, /turnstile/i);
// Login de quem já tem conta continua visível na tela da lista.
assert.match(cadastro, /Já tem conta\? <a[^>]*href='\/portal\/'>Entrar<\/a>/);
// Sem promessa de data exata, rendimento ou garantia na tela da lista.
assert.doesNotMatch(
  cadastro.slice(cadastro.indexOf('id="waitlistForm"'), cadastro.indexOf('id="cadastroForm"')),
  /rendimento|garantid|dia \d|em \d+ dias/i,
);

// CTAs públicos apontam para a lista, não para abertura de conta.
for (const file of [
  'index.html',
  'wallet.html',
  'pj.html',
  'login.html',
  'merchant.html',
  'identity.html',
  'insights/index.html',
  'agentics/index.html',
]) {
  const html = read(file);
  assert.match(html, /lista-espera/, `${file}: CTA da lista de espera`);
  assert.doesNotMatch(html, /href=["'](?:https:\/\/trynexa\.com\.br)?\/cadastro["']/, `${file}: CTA antigo de cadastro`);
}
assert.match(netlify, /from = "\/lista-espera"/);
assert.match(netlify, /from = "\/admin\/lista-espera"/);

// Admin standalone: noindex, token só em memória, endpoint assumido.
assert.match(adminHtml, /noindex,nofollow/);
assert.match(adminJs, /\/admin\/waitlist/);
assert.doesNotMatch(adminJs, /localStorage|sessionStorage/, 'token não persiste');
assert.match(adminJs, /nexa-lista-espera\.csv/);

console.log('Waitlist (lista de espera) validated.');
