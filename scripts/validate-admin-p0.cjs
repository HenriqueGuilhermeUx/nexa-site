// Guarda estática do admin P0 (frente 4): sem diálogo nativo, sem
// dump de Debug, sem link PJ no menu, alertas/kill-switch/reveal ligados.
const assert = require('node:assert/strict');
const fs = require('node:fs');

const html = fs.readFileSync('admin.html', 'utf8');
const js = fs.readFileSync('admin.js', 'utf8');
const security = fs.readFileSync('admin-security.js', 'utf8');
const treasury = fs.readFileSync('admin-treasury-redemption.js', 'utf8');
const pj = fs.readFileSync('pj-review.html', 'utf8');

for (const [name, source] of Object.entries({ js, security, treasury, pj })) {
  assert.doesNotMatch(source, /(?<![A-Za-z])confirm\(/, `${name}: confirm nativo`);
  assert.doesNotMatch(source, /(?<![A-Za-z])prompt\(/, `${name}: prompt nativo`);
}
assert.doesNotMatch(js, /JSON\.stringify\(data, null, 2\)/, 'dump integral do Debug');
assert.doesNotMatch(html, /data-tab="raw"/, 'aba Debug no menu');
assert.doesNotMatch(html, /<a href="\/pj-review"/, 'link Aprovação PJ no menu');
assert.match(html, /data-tab="alertas"/);
assert.match(html, /data-tab="seguranca"/);
assert.match(js, /function confirmAction\(/);
assert.match(js, /\/admin\/security\/alerts/);
assert.match(js, /\/admin\/security\/kill-switch/);
assert.match(js, /\/admin\/security\/status/);
assert.match(js, /\/reveal/);
assert.match(js, /reason\.length < 5/, 'motivo obrigatório no modal');
assert.match(pj, /confirmWithReason/);

console.log('Admin P0 (frente 4) validated.');
