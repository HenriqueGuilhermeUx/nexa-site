/*
 * Nexa — origem do visitante (UTM e referrer), primeira e última visita.
 * Fica só no navegador (localStorage) e é enviada uma única vez, no cadastro.
 * Não guarda e-mail, CPF, nem o valor de IDs de clique (gclid/fbclid...).
 */
(function () {
  'use strict';
  var FIRST = 'nexa_attribution_first';
  var LAST = 'nexa_attribution_last';
  var CLICK_IDS = ['gclid', 'fbclid', 'ttclid', 'msclkid', 'wbraid', 'gbraid'];

  function clip(value, max) {
    return String(value || '').replace(/[<>]/g, '').trim().slice(0, max);
  }

  function read(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; }
  }

  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* modo privado */ }
  }

  function externalReferrer() {
    try {
      if (!document.referrer) return '';
      var ref = new URL(document.referrer);
      if (/(^|\.)trynexa\.com\.br$/i.test(ref.hostname)) return '';
      return ref.origin + '/';
    } catch (e) { return ''; }
  }

  function currentTouch() {
    var params;
    try { params = new URLSearchParams(window.location.search); } catch (e) { return null; }
    var touch = {
      source: clip(params.get('utm_source') || params.get('ref'), 120),
      medium: clip(params.get('utm_medium'), 120),
      campaign: clip(params.get('utm_campaign'), 160),
      content: clip(params.get('utm_content'), 160),
      term: clip(params.get('utm_term'), 160),
      clickIdType: '',
      referrer: externalReferrer(),
      landingPath: clip(window.location.pathname, 300),
      seenAt: new Date().toISOString()
    };
    for (var i = 0; i < CLICK_IDS.length; i++) {
      if (params.get(CLICK_IDS[i])) { touch.clickIdType = CLICK_IDS[i]; break; }
    }
    var meaningful = touch.source || touch.medium || touch.campaign || touch.clickIdType || touch.referrer;
    return meaningful ? touch : null;
  }

  var touch = currentTouch();
  if (!read(FIRST)) {
    write(FIRST, touch || { landingPath: clip(window.location.pathname, 300), seenAt: new Date().toISOString() });
  }
  if (touch) write(LAST, touch);

  function compact(obj) {
    if (!obj) return undefined;
    var out = {};
    for (var key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key) && obj[key]) out[key] = obj[key];
    }
    return Object.keys(out).length ? out : undefined;
  }

  /** Objeto pronto para o campo `attribution` de POST /auth/register. */
  window.nexaAttribution = function () {
    var first = compact(read(FIRST));
    var last = compact(read(LAST));
    if (!first && !last) return undefined;
    return { firstTouch: first, lastTouch: last };
  };
})();
