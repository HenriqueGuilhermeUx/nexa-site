/*
 * Nexa — admin da lista de espera (standalone, 21/12/2026).
 * Contrato assumido com o backend (ver docs/lista-espera-nexa.md):
 *   POST {API}/auth/login            -> { accessToken }   (login admin atual)
 *   GET  {API}/admin/waitlist?search=&limit=100 (máx. do backend)
 *        -> { total, page, limit, signupsEnabled,
 *             items: [{ fullName, email, phoneMasked, origin,
 *                       attribution, status, createdAt }] }
 *   GET  {API}/admin/waitlist/export.csv?search=  (CSV do backend,
 *        telefone mascarado; fallback: CSV gerado no navegador)
 * Token só em memória; nenhum dado persistido aqui.
 */
(function () {
  'use strict';
  var API_URL = 'https://nexa-backend-p2u0.onrender.com/api/v1';
  var token = '';
  var items = [];

  var $ = function (id) { return document.getElementById(id); };

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function originOf(item) {
    var parts = [];
    if (item.origin || item.source) parts.push(item.origin || item.source);
    var touch =
      (item.attribution && (item.attribution.lastTouch || item.attribution.firstTouch)) || {};
    if (touch.source) parts.push('utm:' + touch.source);
    if (touch.campaign) parts.push(touch.campaign);
    return parts.join(' · ');
  }

  function render(total) {
    $('totalCount').textContent = total == null ? items.length : total;
    $('countLabel').textContent =
      items.length === total || total == null
        ? 'na lista'
        : 'na lista (' + items.length + ' exibidos nesta busca)';
    $('rows').innerHTML = items
      .map(function (item) {
        var when = item.createdAt || item.created_at || '';
        var date = when ? new Date(when) : null;
        return (
          '<tr><td>' + esc(item.fullName || item.name || '') + '</td>' +
          '<td>' + esc(item.email || '') + '</td>' +
          '<td>' + esc(item.phoneMasked || item.phone || '') + '</td>' +
          '<td>' + esc(originOf(item)) + '</td>' +
          '<td>' + esc(date && !isNaN(date) ? date.toLocaleString('pt-BR') : when) + '</td></tr>'
        );
      })
      .join('');
    if (!items.length) {
      $('rows').innerHTML =
        '<tr><td colspan="5" class="muted">Ninguém nesta busca ainda.</td></tr>';
    }
  }

  function load() {
    var search = $('search').value.trim();
    var query = '?limit=100' + (search ? '&search=' + encodeURIComponent(search) : '');
    $('listMsg').textContent = 'Carregando...';
    $('listMsg').className = 'muted';
    return fetch(API_URL + '/admin/waitlist' + query, {
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    })
      .then(function (res) {
        return res
          .json()
          .catch(function () { return {}; })
          .then(function (data) { return { status: res.status, ok: res.ok, data: data }; });
      })
      .then(function (result) {
        if (result.status === 404) {
          throw new Error(
            'Endpoint GET /admin/waitlist ainda não disponível no backend. Nada foi inventado aqui — quando ele subir, esta página passa a listar.'
          );
        }
        if (!result.ok) {
          var raw = Array.isArray(result.data.message)
            ? result.data.message.join(', ')
            : result.data.message || result.data.error || 'HTTP ' + result.status;
          throw new Error(String(raw));
        }
        var data = result.data;
        items = Array.isArray(data)
          ? data
          : data.items || data.data || data.waitlist || [];
        var total =
          typeof data.total === 'number'
            ? data.total
            : typeof data.count === 'number'
              ? data.count
              : null;
        $('listMsg').textContent =
          data.signupsEnabled === true
            ? 'Backend indica cadastros ABERTOS (NEXA_SIGNUPS_ENABLED).'
            : data.signupsEnabled === false
              ? 'Backend indica cadastros pausados (lista de espera ativa).'
              : '';
        $('listMsg').className = 'muted';
        render(total);
      })
      .catch(function (err) {
        items = [];
        render(null);
        $('totalCount').textContent = '—';
        $('listMsg').textContent = 'Indisponível: ' + err.message;
        $('listMsg').className = 'err';
      });
  }

  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    $('loginBtn').disabled = true;
    $('loginMsg').textContent = 'Entrando...';
    $('loginMsg').className = 'muted';
    fetch(API_URL + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: $('email').value.trim().toLowerCase(),
        password: $('password').value,
      }),
    })
      .then(function (res) {
        return res
          .json()
          .catch(function () { return {}; })
          .then(function (data) { return { ok: res.ok, data: data }; });
      })
      .then(function (result) {
        if (!result.ok || !result.data.accessToken) {
          throw new Error(
            String(
              (Array.isArray(result.data.message)
                ? result.data.message.join(', ')
                : result.data.message) || 'Login recusado.'
            )
          );
        }
        token = result.data.accessToken;
        $('password').value = '';
        $('loginCard').hidden = true;
        $('listCard').hidden = false;
        return load();
      })
      .catch(function (err) {
        $('loginMsg').textContent = err.message;
        $('loginMsg').className = 'err';
      })
      .finally(function () {
        $('loginBtn').disabled = false;
      });
  });

  $('searchBtn').addEventListener('click', load);
  $('search').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') load();
  });
  $('logoutBtn').addEventListener('click', function () {
    token = '';
    items = [];
    $('listCard').hidden = true;
    $('loginCard').hidden = false;
    $('loginMsg').textContent = 'Sessão encerrada nesta aba.';
    $('loginMsg').className = 'muted';
  });

  function csvCell(value) {
    var text = String(value == null ? '' : value);
    // Neutraliza fórmula de planilha vinda de campo público.
    if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportLocalCsv() {
    var lines = [['nome', 'email', 'telefone', 'origem', 'entrou_em'].join(';')];
    items.forEach(function (item) {
      lines.push(
        [
          csvCell(item.fullName || item.name || ''),
          csvCell(item.email || ''),
          csvCell(item.phoneMasked || item.phone || ''),
          csvCell(originOf(item)),
          csvCell(item.createdAt || item.created_at || ''),
        ].join(';')
      );
    });
    download(
      new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' }),
      'nexa-lista-espera.csv'
    );
  }

  $('exportBtn').addEventListener('click', function () {
    var search = $('search').value.trim();
    var query = search ? '?search=' + encodeURIComponent(search) : '';
    fetch(API_URL + '/admin/waitlist/export.csv' + query, {
      headers: { Authorization: 'Bearer ' + token },
    })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.blob();
      })
      .then(function (blob) {
        download(blob, 'nexa-waitlist.csv');
      })
      .catch(function () {
        // Endpoint ausente/erro: exporta o que está carregado na tela.
        exportLocalCsv();
      });
  });
})();
