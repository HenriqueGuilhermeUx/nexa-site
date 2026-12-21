/*
 * Nexa — modo de cadastro (decisão 21/12/2026: abertura de contas pausada
 * até janeiro, lista de espera enquanto o parceiro financeiro não fecha).
 *
 * Como o site sabe o modo, nesta ordem:
 *   1. Config pública do backend: GET {API_URL}/public/signup-status
 *      Respostas aceitas (qualquer uma):
 *        { "signupsEnabled": true|false }
 *        { "waitlistMode": true|false }
 *        { "signupMode": "open"|"waitlist" }  (ou "mode")
 *      Só abre cadastro com sinal EXPLÍCITO de aberto; só pausa com sinal
 *      explícito de pausado. Qualquer outro retorno é ignorado.
 *   2. Sem resposta válida (endpoint ausente, erro, timeout): vale a
 *      constante DEFAULT_WAITLIST_MODE abaixo — padrão lista de espera ON
 *      (fail-closed: na dúvida, não abre conta).
 *
 * Para reabrir sem endpoint público: trocar DEFAULT_WAITLIST_MODE para
 * false, revisar os rótulos de CTA ("lista de espera") e publicar. Se o
 * backend expuser o endpoint, virar SIGNUPS_ENABLED/WAITLIST_MODE lá basta
 * para /cadastro voltar ao formulário de abertura — os CTAs continuam
 * apontando para /lista-espera, que resolve para a mesma página.
 *
 * Login de cliente existente não passa por aqui e segue intacto.
 * Ver docs/lista-espera-nexa.md.
 */
(function () {
  'use strict';

  var config = {
    API_URL: 'https://nexa-backend-p2u0.onrender.com/api/v1',
    DEFAULT_WAITLIST_MODE: true,
    PUBLIC_CONFIG_PATH: '/public/signup-status',
    // Site key pública do Turnstile (não é secret). Vazia = sem widget;
    // preencher quando o widget Cloudflare existir (pendência do Henrique).
    TURNSTILE_SITE_KEY: '',
  };

  function explicitMode(data) {
    if (!data || typeof data !== 'object') return null;
    var body = data.data && typeof data.data === 'object' ? data.data : data;
    if (body.signupsEnabled === true || body.waitlistMode === false) return 'open';
    if (body.signupsEnabled === false || body.waitlistMode === true) return 'waitlist';
    var mode = String(body.signupMode || body.mode || '').toLowerCase();
    if (mode === 'open' || mode === 'enabled') return 'open';
    if (mode === 'waitlist' || mode === 'paused' || mode === 'closed') return 'waitlist';
    return null;
  }

  /** Resolve 'waitlist' | 'open'. Nunca rejeita; dúvida = padrão fail-closed. */
  function resolveSignupMode() {
    var fallback = config.DEFAULT_WAITLIST_MODE ? 'waitlist' : 'open';
    var signal;
    try {
      signal =
        typeof AbortSignal !== 'undefined' && AbortSignal.timeout
          ? AbortSignal.timeout(4000)
          : undefined;
    } catch (e) {
      signal = undefined;
    }
    return fetch(config.API_URL + config.PUBLIC_CONFIG_PATH, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: signal,
    })
      .then(function (res) {
        if (!res.ok) return fallback;
        return res
          .json()
          .then(function (data) {
            return explicitMode(data) || fallback;
          })
          .catch(function () {
            return fallback;
          });
      })
      .catch(function () {
        return fallback;
      });
  }

  window.NEXA_SIGNUP = {
    config: config,
    resolveSignupMode: resolveSignupMode,
  };
})();
