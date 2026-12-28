const API = '/api/v1';

let tab = 'ops';
let data = {};
let leadFilter = '';
let leadStatus = 'all';
let clientFilter = '';
let crmOpportunityFilter = 'all';

const $ = (id) => document.getElementById(id);
const token = () => sessionStorage.getItem('nexa_admin_token') || '';
const setToken = (value) =>
  value
    ? sessionStorage.setItem('nexa_admin_token', value)
    : sessionStorage.removeItem('nexa_admin_token');
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[char],
  );
const n = (value, digits = 2) =>
  Number(value || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
const brl = (value) =>
  Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
const fmtDate = (value) =>
  value ? new Date(value).toLocaleString('pt-BR') : '—';
const pill = (value, tone = '') =>
  `<span class="pill ${tone}">${esc(value || '—')}</span>`;
const parseMoney = (value) => {
  const raw = String(value ?? '')
    .trim()
    .replace(/R\$/gi, '')
    .replace(/\s/g, '');
  return Number(
    raw.includes(',')
      ? raw.replace(/\./g, '').replace(',', '.')
      : raw,
  );
};
const parseAsset = (value) =>
  Number(String(value ?? '').trim().replace(',', '.'));

function toast(message, error = false) {
  const element = $('toast');
  element.textContent = message;
  element.className = `toast show${error ? ' error' : ''}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    element.className = 'toast';
  }, 3800);
}

function openModal(html) {
  $('modalContent').innerHTML = html;
  $('modal').classList.add('open');
  $('modal').setAttribute('aria-hidden', 'false');
}

function closeModal() {
  $('modal').classList.remove('open');
  $('modal').setAttribute('aria-hidden', 'true');
  $('modalContent').innerHTML = '';
}

/**
 * Modal de confirmação com motivo (frente 4) — substitui confirm/prompt
 * nativos nas ações sensíveis. Resolve {reason, typed} ou null se cancelar.
 * reasonRequired: motivo >= 5 caracteres. typeToConfirm: texto exato exigido.
 */
function confirmAction({ title, body = '', confirmLabel = 'Confirmar', danger = false, reasonRequired = true, reasonLabel = 'Motivo (obrigatório, fica na auditoria)', reasonPlaceholder = '', typeToConfirm = '', typeLabel = '' }) {
  return new Promise((resolve) => {
    openModal(
      `<h2 id="modalTitle">${esc(title)}</h2>` +
        (body ? `<div class="rule-box">${body}</div>` : '') +
        `<div class="form-grid">` +
        (reasonRequired || reasonPlaceholder
          ? `<div class="form-field full"><label>${esc(reasonLabel)}</label><textarea id="confirmReason" placeholder="${esc(reasonPlaceholder)}"></textarea></div>`
          : '') +
        (typeToConfirm
          ? `<div class="form-field full"><label>${esc(typeLabel || 'Digite para confirmar')}</label><input id="confirmTyped" autocomplete="off"></div>`
          : '') +
        `</div><div class="actions"><button id="confirmCancel" class="ghost">Cancelar</button><button id="confirmOk" class="${danger ? 'red' : 'green'}">${esc(confirmLabel)}</button></div>`,
    );
    let settled = false;
    const done = (value) => { if (settled) return; settled = true; closeModal(); resolve(value); };
    document.querySelectorAll('[data-close-modal]').forEach((node) =>
      node.addEventListener('click', () => done(null), { once: true }),
    );
    $('confirmCancel').onclick = () => done(null);
    $('confirmOk').onclick = () => {
      const reason = ($('confirmReason')?.value || '').trim();
      if (reasonRequired && reason.length < 5) {
        return toast('Informe um motivo com pelo menos 5 caracteres.', true);
      }
      const typed = ($('confirmTyped')?.value || '').trim();
      if (typeToConfirm && typed.toLowerCase() !== typeToConfirm.toLowerCase()) {
        return toast('O texto de confirmação não corresponde.', true);
      }
      done({ reason, typed });
    };
    $('confirmReason')?.focus();
  });
}

function readableError(payload, text, status) {
  const raw = payload?.message || payload?.error || payload?.code || text || `HTTP ${status}`;
  if (Array.isArray(raw)) return raw.join(', ');
  if (raw && typeof raw === 'object') return JSON.stringify(raw);
  return String(raw);
}

async function call(path, options = {}) {
  if (!token()) throw new Error('Sessão administrativa não iniciada');
  const response = await fetch(API + path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token()}`,
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let payload = {};
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = { raw: text };
  }
  if (response.status === 401 || response.status === 403) {
    logout(false);
    throw new Error('Sessão expirada ou acesso não autorizado');
  }
  if (!response.ok) {
    throw new Error(readableError(payload, text, response.status));
  }
  return payload;
}

async function safeCall(path, fallback) {
  try {
    return await call(path);
  } catch (error) {
    console.warn(`Falha não bloqueante em ${path}`, error);
    return fallback;
  }
}

async function login() {
  try {
    const email = $('email').value.trim();
    const password = $('password').value;
    if (!email || !password) throw new Error('Informe e-mail e senha');
    $('status').textContent = 'Entrando...';
    const response = await fetch(API + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const text = await response.text();
    let payload = {};
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      payload = { raw: text };
    }
    const accessToken =
      payload.accessToken ||
      payload.access_token ||
      payload.token ||
      payload.tokens?.accessToken;
    if (!response.ok || !accessToken) {
      throw new Error(readableError(payload, text, response.status));
    }
    setToken(accessToken);
    $('password').value = '';
    await refresh();
  } catch (error) {
    setToken('');
    data = {};
    $('status').textContent = `Erro: ${error.message}`;
    render();
    toast(error.message, true);
  }
}

function logout(show = true) {
  setToken('');
  data = {};
  $('status').textContent = 'Sessão encerrada';
  render();
  if (show) toast('Sessão encerrada');
}

async function refresh() {
  if (tab === 'mesa') return render();
  if (!token()) {
    render();
    return;
  }
  try {
    $('status').textContent = 'Carregando painel...';
    const [
      ops,
      financialControl,
      users,
      treasury,
      clientsFull,
      dashboard,
      deposits,
      earlySummary,
      earlyLeads,
      acquisition,
      crm,
      audit,
      checkout,
      trades,
      depositOperations,
      securityAlerts,
      securityStatus,
    ] = await Promise.all([
      safeCall('/admin/ops-center', {}),
      safeCall('/admin/financial-control', null),
      safeCall('/admin/users', []),
      safeCall('/treasury-admin/dashboard', {}),
      safeCall('/treasury-admin/clients-full', {}),
      safeCall('/admin/dashboard', {}),
      safeCall('/admin/deposits', []),
      safeCall('/early-access/admin/summary', {
        total: 0,
        qualified: 0,
        byStatus: {},
      }),
      safeCall('/early-access/admin/leads?limit=500', {
        leads: [],
        total: 0,
      }),
      safeCall('/admin/crm-acquisition-report', null),
      safeCall('/admin/crm', { contacts: [], summary: {} }),
      safeCall('/admin/audit?limit=200', { events: [] }),
      safeCall('/merchant-admin/transactions?limit=300', {
        transactions: [],
      }),
      safeCall('/treasury-admin/trades?limit=300', { trades: [] }),
      safeCall('/treasury-admin/deposit-operations?limit=50', null),
      safeCall('/admin/security/alerts?limit=100', null),
      safeCall('/admin/security/status', null),
    ]);

    data = {
      ops: ops || {},
      financialControl: financialControl || null,
      users: Array.isArray(users) ? users : users?.users || [],
      treasury: treasury || {},
      clientsFull: clientsFull || {},
      dashboard: dashboard || {},
      deposits: Array.isArray(deposits) ? deposits : deposits?.deposits || [],
      earlySummary: earlySummary || {},
      earlyLeads: earlyLeads || { leads: [] },
      acquisition: acquisition || null,
      crm: crm || { contacts: [], summary: {} },
      audit: audit || { events: [] },
      checkout: checkout || { transactions: [] },
      trades: trades || { trades: [] },
      depositOperations: depositOperations || null,
      securityAlerts: securityAlerts || null,
      securityStatus: securityStatus || null,
      ledgerBalances: {},
    };

    $('status').textContent = 'Painel carregado';
    $('lastUpdated').textContent = `Atualizado ${new Date().toLocaleTimeString('pt-BR')}`;
    render();
  } catch (error) {
    $('status').textContent = `Erro: ${error.message}`;
    render();
    toast(error.message, true);
  }
}

function clients() {
  return data.clientsFull?.clients || data.users || [];
}

function clientById(id) {
  return clients().find((client) => client.id === id) || {};
}

function ledgerUsdc(client) {
  return Number(
    data.ledgerBalances?.[client.id]?.USDC ??
      client.balances?.USDC ??
      client.availableBalanceUsdc ??
      0,
  );
}

function isRealClient(client) {
  return Boolean(
    client &&
      client.isClientLiability !== false &&
      !client.isTestOrAdmin &&
      client.isActive !== false &&
      !client.isBlocked &&
      !client.isArchived,
  );
}

function financialControl() {
  return data.financialControl || null;
}

function financialReady() {
  return Boolean(financialControl()?.success);
}

function customerWalletRows() {
  return financialControl()?.customerWallets?.data?.wallets || [];
}

function walletSnapshot(client) {
  const address = String(client?.walletAddress || '').toLowerCase();
  return (
    customerWalletRows().find(
      (item) =>
        item.userId === client?.id ||
        (address &&
          String(item.walletAddress || '').toLowerCase() === address),
    ) || null
  );
}

function walletUsdc(client) {
  const snapshot = walletSnapshot(client);
  return snapshot?.readable === true && Number.isFinite(Number(snapshot.usdc))
    ? Number(snapshot.usdc)
    : null;
}

function privyTreasuryUsdc() {
  const value =
    financialControl()?.providers?.privyTreasury?.data?.polygon?.usdcBalance;
  return Number.isFinite(Number(value)) ? Number(value) : null;
}

function pendingDeliveryUsdc() {
  return Number(
    financialControl()?.operations?.treasuryDeliveries?.pendingUsdc || 0,
  );
}

function deliveryCoverage() {
  return financialControl()?.treasury?.deliveryCoverage || null;
}

function providerValue(value, formatter = (item) => String(item)) {
  return value === null || value === undefined || Number.isNaN(Number(value))
    ? '<span class="muted">indisponível</span>'
    : formatter(value);
}

function probeBadge(ok, labelOk = 'online', labelFail = 'indisponível') {
  return pill(ok ? labelOk : labelFail, ok ? 'green' : 'red');
}

function officialClientUsdcLiability() {
  return Number(
    financialControl()?.customerWallets?.data?.totalUsdcOnchain || 0,
  );
}

function treasuryUsdc() {
  const current = privyTreasuryUsdc();
  return current === null ? 0 : current;
}

function officialReserveGap() {
  const coverage = deliveryCoverage();
  return Number(coverage?.availableAfterPending || 0);
}

function payments() {
  return data.dashboard?.latest?.payments || [];
}

function checkoutRows() {
  return data.checkout?.transactions || [];
}

function treasuryTrades() {
  return data.trades?.trades || [];
}

function card(label, value, cssClass = '') {
  return `<div class="card"><div class="muted">${esc(label)}</div><div class="kpi ${cssClass}">${value}</div></div>`;
}

function statusClass(status) {
  const value = String(status || '').toLowerCase();
  if (['completed', 'settled', 'active', 'activated'].includes(value)) return 'green';
  if (['failed', 'cancelled', 'rejected', 'blocked'].includes(value)) return 'red';
  if (['qualified', 'invited', 'awaiting_usdc_payout'].includes(value)) return 'blue';
  return 'yellow';
}

function setTab(value) {
  tab = value;
  document.querySelectorAll('nav button').forEach((button) => {
    button.classList.toggle('active', button.dataset.tab === value);
  });
  render();
}

function render() {
  const titles = {
    ops: 'Visão Geral',
    primeiros: 'Primeiros Nexa',
    clientes: 'Clientes',
    checkout: 'Checkout PJ',
    financeiro: 'Resgates Pix',
    tesouraria: 'Controle Financeiro',
    mesa: 'Mesa e Arbitragem',
    crm: 'CRM',
    alertas: 'Alertas',
    audit: 'Auditoria',
    seguranca: 'Segurança',
  };
  $('title').textContent = titles[tab] || tab;
  if (!token()) {
    $('content').innerHTML =
      '<div class="card"><h3>Acesso restrito</h3><p class="muted">Faça login com a conta administrativa.</p></div>';
    return;
  }
  if (tab === 'ops') return renderOps();
  if (tab === 'primeiros') return renderPrimeiros();
  if (tab === 'clientes') return renderClientes();
  if (tab === 'checkout') return renderCheckout();
  if (tab === 'financeiro') return renderFinanceiro();
  if (tab === 'tesouraria') return renderTesouraria();
  if (tab === 'mesa') {
    if (typeof window.mountMesaAdmin === 'function') return void window.mountMesaAdmin($('content'), token());
    $('content').textContent = 'Painel da Mesa indisponível.';
    return;
  }
  if (tab === 'crm') return renderCrm();
  if (tab === 'alertas') return renderAlertas();
  if (tab === 'audit') return renderAudit();
  if (tab === 'seguranca') return renderSeguranca();
  return renderOps();
}

function renderOps() {
  const openPayments = payments().filter((payment) =>
    ['pending', 'processing'].includes(String(payment.status).toLowerCase()),
  );
  const pendingCheckout = checkoutRows().filter(
    (transaction) =>
      !transaction.settled &&
      !['failed', 'cancelled'].includes(String(transaction.status).toLowerCase()),
  );
  const early = data.earlySummary || {};
  const fc = financialControl();
  const privyUsdc = privyTreasuryUsdc();
  const pendingUsdc = pendingDeliveryUsdc();
  const coverage = deliveryCoverage();
  const customerWalletTotal =
    fc?.customerWallets?.data?.totalUsdcOnchain ?? null;
  const warnings = fc?.health?.warnings || [];

  const topFinance = financialReady()
    ? `<div class="grid">${card(
        'Privy Treasury · USDC',
        providerValue(privyUsdc, (value) => n(value, 8)),
        coverage?.status === 'underfunded' ? 'bad' : 'ok',
      )}${card(
        'Entregas pendentes',
        n(pendingUsdc, 8) + ' USDC',
        pendingUsdc > 0 ? 'warn' : 'ok',
      )}${card(
        'Wallets clientes · on-chain',
        providerValue(customerWalletTotal, (value) => n(value, 8) + ' USDC'),
      )}${card(
        'Alertas financeiros',
        String(warnings.length),
        warnings.length ? 'warn' : 'ok',
      )}</div>`
    : '<div class="card notice bad"><b>Controle financeiro indisponível.</b> O endpoint Wallet-First ainda não respondeu. Não use os números legados como fonte de verdade.</div>';

  $('content').innerHTML =
    `<div class="grid">${card('Primeiros Nexa', n(early.total || 0, 0))}${card(
      'Leads qualificados',
      n(early.qualified || 0, 0),
      'ok',
    )}${card(
      'Checkout PJ pendente',
      pendingCheckout.length,
      pendingCheckout.length ? 'warn' : 'ok',
    )}${card(
      'Resgates aguardando',
      openPayments.length,
      openPayments.length ? 'warn' : 'ok',
    )}</div>` +
    topFinance +
    '<div class="card notice"><h3>Wallet-First · fonte de verdade</h3><p><b>Saldo do cliente</b> vem da wallet on-chain. <b>Privy Treasury</b> é float operacional da Nexa. <b>Ledger</b> é diário de auditoria/reconciliação e não saldo spendable. <b>Coverage</b> compara Treasury com entregas ainda não concluídas — não com todos os ativos self-custodial dos clientes.</p></div>';
}

const leadLabels = {
  new: 'Novo',
  qualified: 'Qualificado',
  invited: 'Convidado',
  activated: 'Ativado',
  paused: 'Pausado',
  unsubscribed: 'Descadastrado',
};

function filteredLeads() {
  const query = leadFilter.trim().toLowerCase();
  return (data.earlyLeads?.leads || []).filter(
    (lead) =>
      (leadStatus === 'all' || lead.status === leadStatus) &&
      (!query ||
        [
          lead.fullName,
          lead.email,
          lead.phone,
          lead.primaryInterest,
          lead.source,
        ].some((value) => String(value || '').toLowerCase().includes(query))),
  );
}

function renderInsightsAcquisition() {
  const report = data.acquisition;
  if (!report || report.success !== true) {
    return '<div class="card notice"><b>Nexa Insights:</b> relatório de origens indisponível no momento. O cadastro Primeiros Nexa continua funcionando independentemente.</div>';
  }
  const totals = report.totals || {};
  const groups = Array.isArray(report.groups) ? report.groups : [];
  const table = groups.length
    ? '<div class="card scroll"><table><thead><tr><th>Origem</th><th>Campanha</th><th>Inscrições</th><th>Opt-in editorial</th><th>Cadastro posterior*</th><th>KYC aprovado*</th><th>Entrada confirmada*</th></tr></thead><tbody>'
       + groups.map(item => '<tr><td>' + esc(item.source || 'não informada') + '</td><td>' + esc(item.campaign || 'não informada')
         + '</td><td>' + n(item.leads || 0,0) + '</td><td>' + n(item.marketingOptIns || 0,0)
         + '</td><td>' + n(item.matchedRegistrations || 0,0) + '</td><td>' + n(item.matchedKycApproved || 0,0)
         + '</td><td>' + n(item.matchedConfirmedFunding || 0,0) + '</td></tr>').join('')
       + '</tbody></table></div>'
    : '<div class="card notice">Nenhuma inscrição Primeiros Nexa registrada até agora. Não há conversão atribuída para mostrar.</div>';
  return '<h3>Nexa Insights · Aquisição orgânica</h3>'
    + '<div class="grid">'
    + card('Inscrições', n(totals.leads || 0,0))
    + card('Opt-ins educativos', n(totals.marketingOptIns || 0,0),'ok')
    + card('Cadastro posterior*', n(totals.matchedRegistrations || 0,0))
    + card('KYC aprovado*', n(totals.matchedKycApproved || 0,0))
    + '</div>' + table
    + '<div class="card notice"><b>*Leitura conservadora:</b> correspondência de e-mail com uma conta criada depois da inscrição. Não é prova de que um canal causou o cadastro, KYC ou operação. UTMs são declaradas pelo navegador. Não há disparos de mensagens nesta área.</div>';
}

function renderPrimeiros() {
  const summary = data.earlySummary || { byStatus: {} };
  const rows = filteredLeads();
  $('content').innerHTML =
    `<div class="grid">${card('Total', summary.total || 0)}${card(
      'Novos',
      summary.byStatus?.new || 0,
      'warn',
    )}${card(
      'Qualificados',
      summary.byStatus?.qualified || 0,
      'ok',
    )}${card('Ativados', summary.byStatus?.activated || 0, 'ok')}</div>` +
    renderInsightsAcquisition() +
    `<div class="toolbar"><input id="leadSearch" placeholder="Buscar nome, e-mail, telefone ou origem" value="${esc(
      leadFilter,
    )}"><select id="leadStatus"><option value="all">Todos os status</option>${Object.entries(
      leadLabels,
    )
      .map(
        ([value, label]) =>
          `<option value="${value}" ${leadStatus === value ? 'selected' : ''}>${label}</option>`,
      )
      .join('')}</select><button onclick="exportLeadsCsv()">Exportar CSV</button></div>` +
    '<div class="card notice"><b>Métrica principal:</b> pessoas qualificadas. Lead não vira cliente financeiro sem convite, cadastro, KYC e aceite próprios.</div>' +
    `<div class="card scroll"><table><thead><tr><th>Pessoa</th><th>Perfil</th><th>Origem</th><th>Status</th><th>Ações</th></tr></thead><tbody>${rows
      .map(
        (lead) =>
          `<tr><td><b>${esc(lead.fullName)}</b><br><span class="muted">${esc(
            lead.email,
          )} · ${esc(lead.phone || 'sem WhatsApp')}</span></td><td>${esc(
            lead.cryptoExperience || 'não informado',
          )}<br><span class="muted">${esc(
            lead.primaryInterest || 'interesse não informado',
          )}</span></td><td>${esc(lead.source || 'direto')}<br><span class="muted">${fmtDate(
            lead.createdAt,
          )}</span></td><td>${pill(
            leadLabels[lead.status] || lead.status,
            statusClass(lead.status),
          )}</td><td><div class="row-actions"><button class="small-btn" onclick="openLead('${lead.id}')">Detalhes</button><button class="small-btn green" onclick="setLeadStatus('${lead.id}','qualified')">Qualificar</button><button class="small-btn" onclick="setLeadStatus('${lead.id}','invited')">Convidar</button></div></td></tr>`,
      )
      .join('')}</tbody></table></div>`;

  $('leadSearch').oninput = (event) => {
    leadFilter = event.target.value;
    renderPrimeiros();
  };
  $('leadStatus').onchange = (event) => {
    leadStatus = event.target.value;
    renderPrimeiros();
  };
}

function leadById(id) {
  return (data.earlyLeads?.leads || []).find((lead) => lead.id === id);
}

function openLead(id) {
  const lead = leadById(id);
  if (!lead) return;
  openModal(
    `<h2 id="modalTitle">${esc(lead.fullName)}</h2>` +
      `<div class="modal-section"><p><b>E-mail:</b> ${esc(
        lead.email,
      )}<br><b>WhatsApp:</b> ${esc(
        lead.phone || '—',
      )}<br><b>Canal:</b> ${esc(
        lead.preferredChannel || '—',
      )}<br><b>Experiência:</b> ${esc(
        lead.cryptoExperience || '—',
      )}<br><b>Interesse:</b> ${esc(
        lead.primaryInterest || '—',
      )}<br><b>Origem:</b> ${esc(lead.source || '—')} / ${esc(
        lead.campaign || '—',
      )}<br><b>Indicação:</b> ${esc(lead.referredByCode || '—')}</p></div>` +
      `<div class="modal-section"><div class="form-field"><label>Status</label><select id="leadModalStatus">${Object.entries(
        leadLabels,
      )
        .map(
          ([value, label]) =>
            `<option value="${value}" ${lead.status === value ? 'selected' : ''}>${label}</option>`,
        )
        .join('')}</select></div><div class="form-field"><label>Observações administrativas</label><textarea id="leadModalNotes">${esc(
        lead.adminNotes || '',
      )}</textarea></div><button class="green" onclick="saveLead('${id}')">Salvar</button></div>`,
  );
}

async function saveLead(id) {
  try {
    await call(`/early-access/admin/leads/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({
        status: $('leadModalStatus').value,
        adminNotes: $('leadModalNotes').value,
      }),
    });
    closeModal();
    toast('Lead atualizado');
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

async function setLeadStatus(id, status) {
  try {
    await call(`/early-access/admin/leads/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
    toast('Status atualizado');
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

function exportLeadsCsv() {
  const columns = [
    'fullName',
    'email',
    'phone',
    'preferredChannel',
    'cryptoExperience',
    'primaryInterest',
    'source',
    'campaign',
    'status',
    'createdAt',
  ];
  const quote = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const rows = filteredLeads().map((lead) =>
    columns.map((key) => quote(lead[key])).join(';'),
  );
  const csv = `\ufeff${columns.join(';')}\n${rows.join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `primeiros-nexa-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function filteredClients() {
  const query = clientFilter.trim().toLowerCase();
  return clients().filter(
    (client) =>
      !query ||
      [client.fullName, client.email, client.phone, client.cpfCnpj, client.cpf, client.username]
        .some((value) => String(value || '').toLowerCase().includes(query)),
  );
}

function canDeleteIncompleteClient(client) {
  const kycStatus = String(client?.kycStatus || '').toLowerCase();
  return Boolean(
    client &&
      kycStatus !== 'approved' &&
      ledgerUsdc(client) === 0 &&
      !client.walletAddress &&
      !client.privyUserId &&
      !client.privyWalletId,
  );
}

function renderClientes() {
  const rows = filteredClients();
  const all = clients();
  $('content').innerHTML =
    `<div class="grid">${card('Total', all.length)}${card(
      'KYC aprovado',
      all.filter((client) => client.kycStatus === 'approved').length,
      'ok',
    )}${card(
      'Com USDC on-chain',
      all.filter((client) => Number(walletUsdc(client) || 0) > 0).length,
    )}${card(
      'Bloqueados/arquivados',
      all.filter(
        (client) => client.isBlocked || client.isArchived || client.isActive === false,
      ).length,
      'warn',
    )}</div>` +
    `<div class="toolbar compact"><input id="clientSearch" placeholder="Buscar cliente" value="${esc(
      clientFilter,
    )}"><button onclick="exportClientsCsv()">Exportar CSV</button></div>` +
    '<div class="card notice"><b>Saldo exibido:</b> leitura on-chain da wallet do cliente. O ledger permanece disponível apenas como extrato de auditoria/reconciliação. <b>Bloquear</b> interrompe o acesso; <b>Arquivar</b> preserva o histórico.</div>' +
    `<div class="card scroll"><table><thead><tr><th>Nome</th><th>Contato</th><th>Status</th><th>Wallet on-chain</th><th>Ações</th></tr></thead><tbody>${rows
      .map((user) => {
        const canDelete =
          user.isTestOrAdmin || canDeleteIncompleteClient(user);
        const deleteButton = canDelete
          ? `<button class="small-btn red" onclick="deleteIncompleteClient('${user.id}')">${
              user.isTestOrAdmin ? 'Excluir teste' : 'Excluir incompleto'
            }</button>`
          : '';
        return `<tr><td><b>${esc(user.fullName || '—')}</b><br><span class="muted">${esc(
          user.cpfCnpj || user.cpf || '—',
        )} @${esc(user.username || '—')}</span></td><td>${esc(
          user.email || '—',
        )}<br>${esc(user.phone || '—')}</td><td>${pill(
          user.kycStatus,
          user.kycStatus === 'approved' ? 'green' : 'yellow',
        )} ${user.isBlocked ? pill('bloqueado', 'red') : ''} ${
          user.isArchived ? pill('arquivado', 'gray') : ''
        }</td><td>${(() => {
          const snapshot = walletSnapshot(user);
          if (!user.walletAddress) return '<span class="muted">Sem wallet</span>';
          if (!snapshot || snapshot.readable !== true) {
            return `<b class="bad">Indisponível</b><br><span class="muted">${esc(
              String(user.walletAddress).slice(0, 8) + '…' + String(user.walletAddress).slice(-6),
            )}</span>`;
          }
          return `<b>${n(snapshot.usdc, 8)} USDC</b><br><span class="muted">${esc(
            String(snapshot.walletAddress).slice(0, 8) + '…' + String(snapshot.walletAddress).slice(-6),
          )}</span>`;
        })()}</td><td><div class="row-actions"><button class="small-btn" onclick="report('${user.id}')">Ledger / auditoria</button><button class="small-btn green" onclick="openClientCrm('${user.id}')">CRM</button><button class="small-btn yellow" onclick="toggleBlock('${user.id}',${!user.isBlocked})">${
          user.isBlocked ? 'Desbloquear' : 'Bloquear'
        }</button><button class="small-btn ghost" onclick="toggleArchive('${user.id}',${!user.isArchived})">${
          user.isArchived ? 'Restaurar' : 'Arquivar'
        }</button>${deleteButton}</div></td></tr>`;
      })
      .join('')}</tbody></table></div>`;

  $('clientSearch').oninput = (event) => {
    clientFilter = event.target.value;
    renderClientes();
  };
}

async function toggleBlock(id, blocked) {
  const client = clientById(id);
  const confirmation = await confirmAction({
    title: blocked ? 'Bloquear cliente' : 'Desbloquear cliente',
    body: `${esc(client.fullName || client.email || id)} — histórico financeiro e auditoria são preservados; saldo não é alterado.`,
    confirmLabel: blocked ? 'Bloquear' : 'Desbloquear',
    danger: blocked,
    reasonPlaceholder: blocked ? 'Ex.: suspeita de sondagem/replay, aguardando validação' : 'Ex.: identidade validada pelo titular',
  });
  if (!confirmation) return;
  try {
    await call(`/admin/users/${encodeURIComponent(id)}/block`, {
      method: 'POST',
      body: JSON.stringify({ blocked, reason: confirmation.reason }),
    });
    toast(blocked ? 'Cliente bloqueado' : 'Cliente desbloqueado');
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

async function toggleArchive(id, archived) {
  const client = clientById(id);
  const confirmation = await confirmAction({
    title: archived ? 'Arquivar cliente' : 'Restaurar cliente',
    body: `${esc(client.fullName || client.email || id)} — histórico financeiro e auditoria serão preservados.`,
    confirmLabel: archived ? 'Arquivar' : 'Restaurar',
    danger: archived,
    reasonPlaceholder: 'Motivo registrado na auditoria',
  });
  if (!confirmation) return;
  try {
    await call(`/admin/users/${encodeURIComponent(id)}/archive`, {
      method: 'POST',
      body: JSON.stringify({ archived, reason: confirmation.reason }),
    });
    toast(archived ? 'Cliente arquivado' : 'Cliente restaurado');
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

async function deleteIncompleteClient(id) {
  const client = clientById(id);
  const canDelete =
    client.isTestOrAdmin || canDeleteIncompleteClient(client);
  if (!canDelete) {
    return toast(
      'Exclusão definitiva só é permitida para cadastro incompleto e vazio. Use Arquivar para os demais clientes.',
      true,
    );
  }

  const label = client.isTestOrAdmin
    ? 'esta conta de teste vazia'
    : 'este cadastro incompleto';
  const confirmation = await confirmAction({
    title: `Excluir definitivamente ${label}?`,
    body: 'Ação irreversível, só para cadastro incompleto/teste vazio. Fica registrada na auditoria.',
    confirmLabel: 'Excluir definitivamente',
    danger: true,
    reasonPlaceholder: client.isTestOrAdmin
      ? 'Conta criada exclusivamente para QA'
      : 'Cadastro incompleto sem KYC, carteira ou histórico financeiro',
    typeToConfirm: String(client.email || ''),
    typeLabel: 'Digite exatamente o e-mail da conta para confirmar',
  });
  if (!confirmation) return;
  const reason = confirmation.reason;
  const confirmEmail = confirmation.typed;

  try {
    await call(`/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      body: JSON.stringify({ reason, confirmEmail }),
    });
    toast(
      client.isTestOrAdmin
        ? 'Conta de teste excluída'
        : 'Cadastro incompleto excluído',
    );
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

async function report(id) {
  try {
    const client = clientById(id);
    const result = await call(
      `/ledger/statement?userId=${encodeURIComponent(id)}&limit=100&mode=real`,
    );
    const rows = (result.statement || []).map((entry) => {
      const signal = entry.direction === 'credit' ? '+' : '-';
      return `${fmtDate(entry.createdAt)} | ${signal}${n(entry.amount, 8)} ${entry.asset} | ${
        entry.display?.title || entry.type
      } | ${entry.description || ''}`;
    });
    openModal(
      `<h2 id="modalTitle">Ledger de ${esc(
        client.fullName || 'Cliente',
      )}</h2><div class="rule-box"><b>Auditoria, não saldo spendable.</b> O saldo do cliente é lido da wallet on-chain.</div><p><b>Posição do journal:</b> ${n(
        ledgerUsdc(client),
        8,
      )} USDC</p><pre>${esc(rows.join('\n') || 'Nenhum lançamento encontrado.')}</pre>`,
    );
  } catch (error) {
    toast(error.message, true);
  }
}

function exportClientsCsv() {
  const columns = [
    'fullName',
    'email',
    'phone',
    'kycStatus',
    'isBlocked',
    'isArchived',
  ];
  const quote = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const rows = filteredClients().map((client) => {
    const snapshot = walletSnapshot(client);
    return [
      ...columns.map((key) => quote(client[key])),
      quote(snapshot?.readable === true ? snapshot.usdc : ''),
      quote(client.walletAddress || ''),
      quote(snapshot?.readable === true ? 'onchain_readable' : 'unavailable'),
    ].join(';');
  });
  const csv = `\ufeff${[
    ...columns,
    'walletUsdcOnchain',
    'walletAddress',
    'walletReadStatus',
  ].join(';')}\n${rows.join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `clientes-nexa-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

const checkoutLabels = {
  awaiting_pix: 'Aguardando Pix',
  pix_confirmed_fee_pending: 'Conferir tarifa Pix',
  awaiting_usdc_purchase: 'Comprar USDC',
  awaiting_usdc_payout: 'Enviar USDC',
  awaiting_brl_payout: 'Enviar Pix ao lojista',
  completed: 'Concluído',
  failed: 'Falhou',
  cancelled: 'Cancelado',
};

function checkoutAction(row) {
  if (['awaiting_pix', 'pix_confirmed_fee_pending'].includes(row.status)) {
    return `<button class="small-btn green" onclick="openMerchantPix('${row.id}',${Number(
      row.amountBrl,
    )})">Confirmar Pix real</button>`;
  }
  if (row.status === 'awaiting_usdc_purchase') {
    return `<button class="small-btn" onclick="openMerchantPurchase('${row.id}',${Number(
      row.brlPurchaseBudget || 0,
    )})">Registrar compra USDC</button>`;
  }
  if (row.status === 'awaiting_usdc_payout') {
    return `<button class="small-btn green" onclick="openMerchantUsdcPayout('${row.id}',${Number(
      row.merchantPayoutUsdc || 0,
    )})">Confirmar envio USDC</button>`;
  }
  if (row.status === 'awaiting_brl_payout') {
    return `<button class="small-btn green" onclick="openMerchantBrlPayout('${row.id}',${Number(
      row.merchantPayoutBrl || 0,
    )},${Number(row.pixOutFeeBrl || 1)})">Confirmar Pix lojista</button>`;
  }
  return '<span class="muted">Sem ação pendente</span>';
}

function renderCheckout() {
  const rows = checkoutRows();
  const pending = rows.filter(
    (row) => !row.settled && !['failed', 'cancelled'].includes(row.status),
  );
  const netRevenue = rows.reduce(
    (sum, row) => sum + Number(row.nexaNetRevenueBrl || 0),
    0,
  );
  $('content').innerHTML =
    `<div class="grid">${card('Cobranças', rows.length)}${card(
      'Pendentes',
      pending.length,
      pending.length ? 'warn' : 'ok',
    )}${card(
      'Concluídas',
      rows.filter((row) => row.settled).length,
      'ok',
    )}${card('Receita Nexa conciliada', brl(netRevenue))}</div>` +
    '<div class="card notice"><b>Ordem obrigatória:</b> confirmar Pix e tarifa real → registrar compra real de USDC ou preparar Pix → confirmar pagamento final. Nenhuma conclusão nasce de estimativa.</div>' +
    `<div class="card scroll"><table><thead><tr><th>Cobrança</th><th>Valores</th><th>Status</th><th>Referências</th><th>Ação segura</th></tr></thead><tbody>${rows
      .map(
        (row) =>
          `<tr><td><b>${brl(row.amountBrl)}</b><br><span class="muted">${esc(
            row.description || row.id,
          )}<br>${fmtDate(row.createdAt)}</span></td><td>Taxa Nexa: ${brl(
            row.serviceFeeBrl,
          )}<br>Pix In: ${brl(row.pixInFeeBrl)}<br>Lojista: ${
            row.settlementCurrency === 'USDC'
              ? `${n(row.merchantPayoutUsdc ?? row.amountUsdc, 8)} USDC`
              : brl(row.merchantPayoutBrl || 0)
          }</td><td>${pill(
            checkoutLabels[row.status] || row.status,
            statusClass(row.status),
          )}<br><span class="muted">${esc(
            row.settlementCurrency,
          )}</span></td><td><span class="muted">Pix:</span> ${esc(
            row.providerReference || row.pixTransactionId || '—',
          )}<br><span class="muted">Liquidação:</span> ${esc(
            row.payoutReference || row.settlementReference || '—',
          )}</td><td>${checkoutAction(row)}</td></tr>`,
      )
      .join('')}</tbody></table></div>`;
}

function openMerchantPix(id, gross) {
  openModal(
    `<h2 id="modalTitle">Confirmar Pix recebido</h2><div class="rule-box">Valor esperado: <b>${brl(
      gross,
    )}</b>. Use a tarifa efetivamente informada pela Woovi.</div><div class="form-grid"><div class="form-field"><label>Tarifa Pix In real</label><input id="merchantPixFee" inputmode="decimal" placeholder="5,00"></div><div class="form-field"><label>Referência do Pix recebido</label><input id="merchantPixRef" placeholder="correlationID / EndToEndId"></div></div><button class="green" onclick="confirmMerchantPix('${id}',${gross})">Confirmar recebimento real</button>`,
  );
}

async function confirmMerchantPix(id, gross) {
  const fee = parseMoney($('merchantPixFee').value);
  const providerReference = $('merchantPixRef').value.trim();
  if (!Number.isFinite(fee) || fee < 0 || providerReference.length < 4) {
    return toast('Tarifa e referência reais são obrigatórias.', true);
  }
  try {
    await call(`/merchant-admin/transactions/${id}/confirm-pix`, {
      method: 'POST',
      body: JSON.stringify({
        grossBrl: gross,
        actualPixInFeeBrl: fee,
        providerReference,
      }),
    });
    closeModal();
    toast('Pix recebido e conciliado');
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

function openMerchantPurchase(id, budget) {
  openModal(
    `<h2 id="modalTitle">Registrar compra real de USDC</h2><div class="rule-box">Orçamento obrigatório: <b>${brl(
      budget,
    )}</b>. O lojista receberá exatamente o USDC líquido realmente comprado.</div><div class="form-grid"><div class="form-field"><label>BRL total debitado</label><input id="merchantBuyBrl" value="${String(
      budget,
    ).replace('.', ',')}" inputmode="decimal"></div><div class="form-field"><label>USDC líquido recebido</label><input id="merchantBuyUsdc" inputmode="decimal"></div><div class="form-field"><label>Referência do provedor</label><input id="merchantBuyRef"></div><div class="form-field"><label>Hash da transação</label><input id="merchantBuyHash" placeholder="0x..."></div></div><button class="green" onclick="recordMerchantPurchase('${id}')">Registrar compra</button>`,
  );
}

async function recordMerchantPurchase(id) {
  const brlDebitedTotal = parseMoney($('merchantBuyBrl').value);
  const usdcReceivedNet = parseAsset($('merchantBuyUsdc').value);
  const providerReference = $('merchantBuyRef').value.trim();
  const transactionHash = $('merchantBuyHash').value.trim();
  if (
    !Number.isFinite(brlDebitedTotal) ||
    brlDebitedTotal <= 0 ||
    !Number.isFinite(usdcReceivedNet) ||
    usdcReceivedNet <= 0 ||
    providerReference.length < 4 ||
    transactionHash.length < 6
  ) {
    return toast('Valores, referência e hash reais são obrigatórios.', true);
  }
  try {
    await call(`/merchant-admin/transactions/${id}/record-usdc-purchase`, {
      method: 'POST',
      body: JSON.stringify({
        brlDebitedTotal,
        usdcReceivedNet,
        providerReference,
        provider: 'manual_treasury',
        transactionHash,
      }),
    });
    closeModal();
    toast('Compra de USDC registrada');
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

function openMerchantUsdcPayout(id, expected) {
  openModal(
    `<h2 id="modalTitle">Confirmar envio USDC</h2><div class="rule-box">Envie exatamente <b>${n(
      expected,
      8,
    )} USDC</b> para a wallet validada da empresa.</div><div class="form-grid"><div class="form-field"><label>USDC enviado</label><input id="merchantUsdcActual" value="${expected}" inputmode="decimal"></div><div class="form-field"><label>Referência</label><input id="merchantUsdcRef"></div><div class="form-field full"><label>Hash on-chain</label><input id="merchantUsdcHash" placeholder="0x..."></div></div><button class="green" onclick="confirmMerchantUsdc('${id}')">Confirmar envio real</button>`,
  );
}

async function confirmMerchantUsdc(id) {
  const actualUsdcSent = parseAsset($('merchantUsdcActual').value);
  const payoutReference = $('merchantUsdcRef').value.trim();
  const transactionHash = $('merchantUsdcHash').value.trim();
  if (
    !Number.isFinite(actualUsdcSent) ||
    actualUsdcSent <= 0 ||
    payoutReference.length < 4 ||
    transactionHash.length < 6
  ) {
    return toast('Valor, referência e hash são obrigatórios.', true);
  }
  const confirmation = await confirmAction({ title: 'Confirmar envio USDC', body: `USDC realmente enviado para a wallet validada, hash ${esc(transactionHash)}.`, confirmLabel: 'Confirmar envio real', reasonPlaceholder: 'Ex.: conferido no explorer' });
  if (!confirmation) return;
  try {
    await call(`/merchant-admin/transactions/${id}/confirm-usdc-payout`, {
      method: 'POST',
      body: JSON.stringify({
        payoutReference,
        transactionHash,
        actualUsdcSent,
        note: confirmation.reason,
      }),
    });
    closeModal();
    toast('Liquidação USDC concluída');
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

function openMerchantBrlPayout(id, expected, fee) {
  openModal(
    `<h2 id="modalTitle">Confirmar Pix ao lojista</h2><div class="rule-box">Valor sustentável calculado: <b>${brl(
      expected,
    )}</b>.</div><div class="form-grid"><div class="form-field"><label>Pix realmente enviado</label><input id="merchantBrlActual" value="${String(
      expected,
    ).replace('.', ',')}" inputmode="decimal"></div><div class="form-field"><label>Custo Pix Out real</label><input id="merchantBrlFee" value="${String(
      fee,
    ).replace('.', ',')}" inputmode="decimal"></div><div class="form-field full"><label>Referência real do Pix</label><input id="merchantBrlRef"></div></div><button class="green" onclick="confirmMerchantBrl('${id}')">Confirmar Pix real</button>`,
  );
}

async function confirmMerchantBrl(id) {
  const actualPayoutBrl = parseMoney($('merchantBrlActual').value);
  const actualPixOutFeeBrl = parseMoney($('merchantBrlFee').value);
  const payoutReference = $('merchantBrlRef').value.trim();
  const confirmation = await confirmAction({ title: 'Confirmar Pix ao lojista', body: `Pix de ${brl(actualPayoutBrl)} realmente enviado, referência ${esc(payoutReference)}.`, confirmLabel: 'Confirmar Pix real', reasonPlaceholder: 'Ex.: comprovante conferido' });
  if (!confirmation) return;
  try {
    await call(`/merchant-admin/transactions/${id}/confirm-brl-payout`, {
      method: 'POST',
      body: JSON.stringify({
        payoutReference,
        actualPayoutBrl,
        actualPixOutFeeBrl,
        note: confirmation.reason,
      }),
    });
    closeModal();
    toast('Liquidação BRL concluída');
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

function tradeForPayment(paymentId) {
  return treasuryTrades().find(
    (trade) => trade.orderId === paymentId && trade.side === 'SELL_USDC',
  );
}

function renderFinanceiro() {
  const rows = payments().slice().sort(
    (left, right) => new Date(right.createdAt) - new Date(left.createdAt),
  );
  const open = rows.filter((payment) =>
    ['pending', 'processing'].includes(String(payment.status).toLowerCase()),
  );
  const withFinalAmount = open.filter(
    (payment) => Number(payment.settledAmountBrl || 0) > 0,
  );
  $('content').innerHTML =
    `<div class="grid">${card(
      'Resgates aguardando',
      open.length,
      open.length ? 'warn' : 'ok',
    )}${card(
      'Aguardando venda',
      open.length - withFinalAmount.length,
    )}${card(
      'Valor final confirmado',
      withFinalAmount.length,
      'ok',
    )}${card(
      'Fee Nexa confirmada',
      brl(open.reduce((sum, payment) => sum + Number(payment.nexaFeeBrl || 0), 0)),
    )}</div>` +
    '<div class="card critical"><b>Fluxo obrigatório:</b> venda real → valor final no app → Pix real → referência do Pix. Não existe botão de conclusão direta.</div>' +
    `<div class="grid2">${
      open
        .map((payment) => {
          const client = clientById(payment.userId);
          const trade = tradeForPayment(payment.id);
          const finalAmount = Number(payment.settledAmountBrl || 0);
          const finalBlock = finalAmount
            ? `<div class="rule-box"><b>Valor final já publicado ao cliente</b><br>Venda líquida: ${brl(
                payment.saleProceedsBrl,
              )}<br>Fee Nexa: ${brl(payment.nexaFeeBrl)}<br>Pix Out: ${brl(
                payment.pixOutFeeBrl,
              )}<br><b>Pix obrigatório: ${brl(finalAmount)}</b></div><button class="green" onclick="openRedemptionPayout('${payment.id}',${finalAmount},${Number(
                payment.pixOutFeeBrl || 0,
              )})">Registrar Pix enviado</button>`
            : `<div class="rule-box">Estimativa atual: ${brl(
                payment.estimatedAmountBrl ?? payment.amountBrl,
              )}. Ela não pode ser usada para pagar.</div><button onclick="openRedemptionSale('${payment.id}',${Number(
                payment.amountUsdc || 0,
              )})">Registrar venda real</button>`;
          return `<div class="card"><div class="eyebrow">RESGATE #${esc(
            payment.id.slice(0, 8),
          )}</div><h2>${n(payment.amountUsdc, 8)} USDC</h2><p><b>Cliente:</b> ${esc(
            client.fullName || payment.userId,
          )}<br><b>Chave Pix:</b> ${esc(
            payment.pixKey || '—',
          )}<br><b>Solicitado:</b> ${fmtDate(
            payment.createdAt,
          )}<br><b>Trade:</b> ${esc(trade?.id || 'aguardando')}</p>${finalBlock}</div>`;
        })
        .join('') || '<div class="card goodbox"><h3>Nenhum resgate aguardando.</h3></div>'
    }</div>`;
}

function openRedemptionSale(paymentId, reservedUsdc) {
  openModal(
    `<h2 id="modalTitle">Registrar venda real</h2><div class="rule-box">Venda exatamente <b>${n(
      reservedUsdc,
      8,
    )} USDC</b>. Ao salvar, o valor final aparecerá no app como “Pix em processamento”.</div><div class="form-grid"><div class="form-field"><label>USDC vendido</label><input id="redemptionUsdc" value="${reservedUsdc}" inputmode="decimal" readonly></div><div class="form-field"><label>BRL líquido recebido</label><input id="redemptionBrl" inputmode="decimal" placeholder="211,00"></div><div class="form-field"><label>Custo Pix Out confirmado</label><input id="redemptionPixFee" inputmode="decimal" value="1,00"></div><div class="form-field"><label>Referência da venda</label><input id="redemptionSaleRef" placeholder="metamask-sell-..."></div><div class="form-field full"><label>Hash ou referência on-chain</label><input id="redemptionSaleHash" placeholder="0x..."></div></div><button class="green" onclick="recordRedemptionSale('${paymentId}')">Confirmar venda e publicar valor final</button>`,
  );
}

async function recordRedemptionSale(paymentId) {
  const usdcDebitedTotal = parseAsset($('redemptionUsdc').value);
  const brlReceivedNet = parseMoney($('redemptionBrl').value);
  const actualPixOutFeeBrl = parseMoney($('redemptionPixFee').value);
  const externalReference = $('redemptionSaleRef').value.trim();
  const transactionHash = $('redemptionSaleHash').value.trim();
  if (
    !Number.isFinite(usdcDebitedTotal) ||
    usdcDebitedTotal <= 0 ||
    !Number.isFinite(brlReceivedNet) ||
    brlReceivedNet <= 0 ||
    !Number.isFinite(actualPixOutFeeBrl) ||
    actualPixOutFeeBrl < 0 ||
    externalReference.length < 8
  ) {
    return toast('USDC, BRL, custo Pix e referência da venda são obrigatórios.', true);
  }
  try {
    const result = await call(
      `/payment/manual-redemption/${encodeURIComponent(paymentId)}/record-sale`,
      {
        method: 'POST',
        body: JSON.stringify({
          externalReference,
          usdcDebitedTotal,
          brlReceivedNet,
          providerFeeBrl: 0,
          networkFeeBrl: 0,
          provider: 'metamask_manual',
          transactionHash: transactionHash || undefined,
          actualPixOutFeeBrl,
          note: 'Venda real registrada no Nexa Control Center',
        }),
      },
    );
    closeModal();
    toast(
      `Valor final publicado: ${brl(result.customerDisplay?.finalAmountBrl || result.payment?.settledAmountBrl)}`,
    );
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

function openRedemptionPayout(paymentId, finalAmount, pixFee) {
  openModal(
    `<h2 id="modalTitle">Registrar Pix enviado</h2><div class="rule-box">O cliente já visualiza o valor final de <b>${brl(
      finalAmount,
    )}</b>. O Pix deve ser exatamente esse valor.</div><div class="form-grid"><div class="form-field"><label>Valor final do Pix</label><input id="redemptionPayout" value="${String(
      finalAmount,
    ).replace('.', ',')}" inputmode="decimal" readonly></div><div class="form-field"><label>Custo Pix Out</label><input id="redemptionPayoutFee" value="${String(
      pixFee,
    ).replace('.', ',')}" inputmode="decimal" readonly></div><div class="form-field full"><label>Referência real do Pix</label><input id="redemptionPayoutRef" placeholder="EndToEndId / correlationID"></div></div><button class="green" onclick="confirmRedemptionPayout('${paymentId}')">Confirmar Pix real e concluir</button>`,
  );
}

async function confirmRedemptionPayout(paymentId) {
  const actualCustomerPayoutBrl = parseMoney($('redemptionPayout').value);
  const actualPixOutFeeBrl = parseMoney($('redemptionPayoutFee').value);
  const payoutReference = $('redemptionPayoutRef').value.trim();
  if (payoutReference.length < 4) {
    return toast('Informe a referência real do Pix.', true);
  }
  const confirmation = await confirmAction({ title: 'Aprovar Pix do resgate', body: `Pix real de <b>${brl(actualCustomerPayoutBrl)}</b>, referência ${esc(payoutReference)}.`, confirmLabel: 'Confirmar Pix real', reasonPlaceholder: 'Ex.: valor final e chave conferidos' });
  if (!confirmation) return;
  try {
    await call(
      `/payment/manual-redemption/${encodeURIComponent(paymentId)}/confirm-payout`,
      {
        method: 'POST',
        body: JSON.stringify({
          payoutReference,
          actualCustomerPayoutBrl,
          actualPixOutFeeBrl,
          note: `Pix real confirmado no Nexa Control Center — ${confirmation.reason}`,
        }),
      },
    );
    closeModal();
    toast('Resgate concluído e referência conciliada');
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

function renderTesouraria() {
  const fc = financialControl();
  if (!fc?.success) {
    $('content').innerHTML =
      '<div class="card notice bad"><h3>Controle financeiro Wallet-First indisponível</h3><p>O painel não vai substituir dados ausentes por ledger ou posições manuais. Atualize quando o endpoint <code>/admin/financial-control</code> estiver disponível.</p></div>';
    if (typeof window.renderDepositOperationsPanel === 'function') {
      $('content').insertAdjacentHTML('beforeend', window.renderDepositOperationsPanel(data.depositOperations));
    }
    return;
  }

  const privy = fc.providers?.privyTreasury || {};
  const privyData = privy.data || {};
  const privyNative = privy.nativeGas || {};
  const gas = fc.providers?.gasWallet || {};
  const foxbit = fc.providers?.foxbit || {};
  const woovi = fc.providers?.woovi || {};
  const efi = fc.providers?.efi || {};
  const customerWallets = fc.customerWallets?.data || {};
  const deliveries = fc.operations?.treasuryDeliveries || {};
  const replenishments = fc.operations?.replenishments || {};
  const sweeps = fc.operations?.wooviFoxbitSweeps || {};
  const cashouts = fc.operations?.cashouts || {};
  const coverage = fc.treasury?.deliveryCoverage;
  const warnings = fc.health?.warnings || [];
  const accountingPositions = fc.treasury?.accountingPositions || [];

  const treasuryAddress =
    privyData?.config?.walletAddress ||
    privyData?.privy?.address ||
    null;
  const treasuryPol =
    privyNative?.data?.native?.balance ?? null;
  const gasEth = gas?.data?.sponsorBalanceEth ?? null;
  const foxbitBrl = foxbit?.brl?.available ?? null;
  const foxbitUsdc = foxbit?.usdc?.available ?? null;
  const wooviBrl =
    woovi?.defaultAccount?.data?.availableBrl ?? null;
  const efiStatus = efi?.status?.data || {};

  const sourceRow = (name, status, value, source, checkedAt, detail = '') =>
    `<tr><td><b>${esc(name)}</b><br><span class="muted">${esc(source)}</span></td><td>${status}</td><td><b>${value}</b>${detail ? `<br><span class="muted">${esc(detail)}</span>` : ''}</td><td><span class="muted">${checkedAt ? fmtDate(checkedAt) : '—'}</span></td></tr>`;

  const providerRows = [
    sourceRow(
      'Privy Treasury',
      probeBadge(privy.ok),
      providerValue(
        privyData?.polygon?.usdcBalance,
        (value) => `${n(value, 8)} USDC`,
      ),
      treasuryAddress
        ? `Privy + Polygon · ${String(treasuryAddress).slice(0, 8)}…${String(treasuryAddress).slice(-6)}`
        : 'Privy + Polygon',
      privy.checkedAt,
      privyData?.readiness?.executionReady
        ? 'Execução habilitada'
        : 'Leitura/execução conforme gates',
    ),
    sourceRow(
      'Gas da Treasury',
      probeBadge(privyNative.ok),
      providerValue(treasuryPol, (value) => `${n(value, 8)} POL`),
      'Alchemy · Polygon native',
      privyNative.checkedAt,
    ),
    sourceRow(
      'Gas Sponsor',
      probeBadge(gas.ok),
      providerValue(gasEth, (value) => `${n(value, 8)} ETH`),
      gas?.data?.sponsorAddress
        ? `Privy · Base · ${String(gas.data.sponsorAddress).slice(0, 8)}…${String(gas.data.sponsorAddress).slice(-6)}`
        : 'Privy · Base',
      gas.checkedAt,
    ),
    sourceRow(
      'Foxbit',
      probeBadge(foxbit.ok),
      `${providerValue(foxbitBrl, (value) => brl(value))} · ${providerValue(
        foxbitUsdc,
        (value) => `${n(value, 8)} USDC`,
      )}`,
      'Foxbit private accounts · available',
      foxbit.checkedAt,
    ),
    sourceRow(
      'Woovi',
      probeBadge(woovi?.defaultAccount?.ok),
      providerValue(wooviBrl, (value) => brl(value)),
      'Woovi default account · available',
      woovi?.defaultAccount?.checkedAt,
      `${woovi?.subaccounts?.providerCount || 0} subconta(s) no provider`,
    ),
    sourceRow(
      'Efí Open Finance',
      probeBadge(efi?.status?.ok),
      efiStatus?.enabled && efiStatus?.configured
        ? 'Configurado'
        : 'Não pronto',
      'Efí · iniciação/reconciliação',
      efi?.status?.checkedAt,
      'Saldo bancário não é inventado: a integração atual não expõe cash balance',
    ),
  ].join('');

  const warningHtml = warnings.length
    ? `<div class="card notice bad"><h3>Atenção operacional</h3><div class="tag-list">${warnings
        .map((item) => `<span class="pill red">${esc(item)}</span>`)
        .join('')}</div><p class="muted">Resolva estados incertos por reconciliação. Não repita Pix, trade, sweep ou transferência apenas porque o painel marcou atenção.</p></div>`
    : '<div class="card notice"><b>Financeiro sem alertas críticos no snapshot atual.</b> Continue usando provider/on-chain como fonte de verdade.</div>';

  const coverageCard = coverage
    ? `<div class="card"><h3>Cobertura operacional da Treasury</h3><div class="grid">${card(
        'Privy Treasury',
        `${n(coverage.treasuryUsdc || 0, 8)} USDC`,
      )}${card(
        'Entregas não concluídas',
        `${n(coverage.pendingDeliveryUsdc || 0, 8)} USDC`,
        Number(coverage.pendingDeliveryUsdc || 0) > 0 ? 'warn' : 'ok',
      )}${card(
        'Disponível após pendências',
        `${n(coverage.availableAfterPending || 0, 8)} USDC`,
        Number(coverage.availableAfterPending || 0) >= 0 ? 'ok' : 'bad',
      )}${card(
        'Status',
        esc(coverage.status || '—'),
        coverage.status === 'underfunded' ? 'bad' : 'ok',
      )}</div><p class="muted">Esta cobertura olha somente obrigações de entrega ainda abertas. USDC que já está nas wallets self-custodial dos clientes não é passivo da Treasury.</p></div>`
    : '<div class="card notice bad"><b>Cobertura indisponível:</b> não foi possível ler a Privy Treasury on-chain.</div>';

  const positionRows = accountingPositions.length
    ? accountingPositions
        .map(
          (item) =>
            `<tr><td>${esc(item.asset)}</td><td>${n(
              item.balance,
              item.asset === 'BRL' ? 2 : 8,
            )}</td><td>${esc(item.source || '—')}</td><td>${fmtDate(
              item.updatedAt,
            )}</td></tr>`,
        )
        .join('')
    : '<tr><td colspan="4" class="muted">Sem posições contábeis manuais.</td></tr>';

  $('content').innerHTML =
    `<div class="grid">${card(
      'Privy Treasury',
      providerValue(
        privyData?.polygon?.usdcBalance,
        (value) => `${n(value, 8)} USDC`,
      ),
      privy.ok ? 'ok' : 'bad',
    )}${card(
      'Foxbit disponível',
      `${providerValue(foxbitBrl, (value) => brl(value))}<br><span class="muted">${providerValue(
        foxbitUsdc,
        (value) => `${n(value, 8)} USDC`,
      )}</span>`,
      foxbit.ok ? 'ok' : 'bad',
    )}${card(
      'Woovi disponível',
      providerValue(wooviBrl, (value) => brl(value)),
      woovi?.defaultAccount?.ok ? 'ok' : 'bad',
    )}${card(
      'Clientes on-chain',
      providerValue(
        customerWallets?.totalUsdcOnchain,
        (value) => `${n(value, 8)} USDC`,
      ),
    )}</div>` +
    `<div class="grid">${card(
      'Entregas pendentes',
      `${deliveries.unresolved || 0} · ${n(deliveries.pendingUsdc || 0, 8)} USDC`,
      deliveries.providerUncertain ? 'bad' : deliveries.unresolved ? 'warn' : 'ok',
    )}${card(
      'Reposições abertas',
      replenishments.open || 0,
      replenishments.manualReview ? 'bad' : replenishments.open ? 'warn' : 'ok',
    )}${card(
      'Sweeps Woovi→Foxbit',
      sweeps.open || 0,
      sweeps.manualReview ? 'bad' : sweeps.open ? 'warn' : 'ok',
    )}${card(
      'Saques em aberto',
      `${cashouts.count || 0} · ${n(cashouts.usdc || 0, 8)} USDC`,
      cashouts.count ? 'warn' : 'ok',
    )}</div>` +
    warningHtml +
    coverageCard +
    `<div class="card scroll"><h3>Fontes reais</h3><p class="muted">Nenhum valor indisponível é substituído silenciosamente por ledger ou posição manual.</p><table><thead><tr><th>Fonte</th><th>Estado</th><th>Saldo / estado</th><th>Consulta</th></tr></thead><tbody>${providerRows}</tbody></table></div>` +
    `<div class="card"><h3>Efí · atividade Open Finance</h3><pre>${esc(
      JSON.stringify(efi.activity || {}, null, 2),
    )}</pre></div>` +
    `<div class="card scroll"><h3>Posições contábeis manuais / legado</h3><p class="muted">Estas posições não são tratadas como saldo real de provider. Servem apenas para contabilidade, migração e reconciliação.</p><table><thead><tr><th>Ativo</th><th>Posição</th><th>Fonte</th><th>Atualização</th></tr></thead><tbody>${positionRows}</tbody></table></div>` +
    '<div class="card notice"><b>Regra operacional:</b> provider/on-chain é fonte de saldo; ledger é journal; estados <code>provider_uncertain</code> e <code>manual_review</code> exigem reconciliação antes de qualquer nova tentativa.</div>';
  if (typeof window.renderDepositOperationsPanel === 'function') {
    $('content').insertAdjacentHTML('beforeend', window.renderDepositOperationsPanel(data.depositOperations));
  }
}

const crmStageLabels = {
  new: 'Novo',
  contacted: 'Contatado',
  qualified: 'Qualificado',
  onboarding: 'Onboarding',
  active: 'Ativo',
  at_risk: 'Em risco',
  blocked: 'Bloqueado',
  archived: 'Arquivado',
};

async function previewCrmCampaigns() {
  try {
    const preview = await call('/admin/crm-campaign-preview');
    if (preview.mode !== 'preview_only' || preview.dispatchEnabled !== false) {
      throw new Error('Prévia indisponível: modo seguro não confirmado.');
    }
    const rows = (preview.segments || []).map((segment) =>
      '<div class="note"><strong>' + esc(segment.code) + '</strong> · ' +
      n(segment.potentialRecipients) + ' contatos potenciais' +
      '<p>' + esc(segment.message) + '</p><small>' +
      esc(segment.reason || 'Revisão obrigatória') + '</small></div>'
    ).join('');
    openModal('<h2>Campanhas · somente prévia</h2><p>Nenhuma mensagem será enviada. Consentimento e templates ainda precisam ser validados.</p>' + rows);
  } catch (error) {
    toast(error.message, true);
  }
}

function filterCrmOpportunity(code) {
  crmOpportunityFilter = code;
  renderCrm();
}

async function checkCrmSmartbotsStatus() {
  try {
    const status = await call('/admin/crm-smartbots-status');
    const message = !status.connected
      ? 'Integração SmartBots não ativa neste backend (' + esc(status.reason || 'sem conexão') + ').'
      : 'Bot ' + esc(status.botId || '') + ' · ' + esc(status.provider || 'Kapso') +
        ' · respostas automáticas: ' + (status.autoReply ? 'habilitadas' : 'desabilitadas') +
        ' · sincronização de mensagens: ' + (status.messageSyncEnabled ? 'habilitada' : 'ainda não habilitada') + '.';
    const metrics = status.metrics;
    const showMetric = (value) => Number.isSafeInteger(value) && value >= 0 ? String(value) : 'indisponível';
    const metricsHtml = metrics && status.connected
      ? '<h3>Atendimento WhatsApp — indicadores</h3>' +
        '<p>Conversas: <strong>' + showMetric(metrics.conversations) + '</strong> · ' +
        'Mensagens recebidas: <strong>' + showMetric(metrics.inboundMessages) + '</strong> · ' +
        'Mensagens enviadas: <strong>' + showMetric(metrics.outboundMessages) + '</strong> · ' +
        'Conversas marcadas para atendimento humano: <strong>' + showMetric(metrics.humanNeededConversations) + '</strong>.</p>' +
        '<p>Contagens do SmartBots; não representam necessariamente clientes únicos ou atendimentos resolvidos.</p>'
      : '<p>Indicadores ainda não disponíveis.</p>';
    openModal('<h2>Conexão Nexa / SmartBots</h2><p>' + message +
      '</p>' + metricsHtml + '<p>Consulta somente leitura. Nenhuma mensagem é enviada por esta tela. ' +
      'As conversas não são vinculadas automaticamente a cadastros Nexa.</p>');
  } catch (error) {
    toast('Não foi possível consultar a conexão: ' + error.message, true);
  }
}

async function openCrmWhatsAppInbox() {
  try {
    const result = await call('/admin/crm-smartbots-inbox');
    if (!result.success) {
      openModal('<h2>Caixa de entrada WhatsApp</h2><p>Consulta indisponível (' +
        esc(result.reason || 'conexão não configurada') + ').</p>');
      return;
    }
    const rows = Array.isArray(result.items) ? result.items : [];
    const statusLabels = {
      human_needed: 'Precisa de atendimento humano',
      new: 'Nova conversa',
      open: 'Aberta',
      closed: 'Encerrada'
    };
    const html = rows.map((item) => {
      const id = String(item.id || '');
      if (!/^[0-9a-f-]{36}$/i.test(id)) return '';
      const who = item.contactName || item.maskedPhone || 'Contato sem identificação';
      return '<div style="padding:12px 0;border-bottom:1px solid var(--border, #ddd)">' +
        '<p><strong>' + esc(who) + '</strong>' + (item.maskedPhone && item.contactName ? ' · ' + esc(item.maskedPhone) : '') +
        '</p><p>' + esc(statusLabels[item.status] || item.status || 'Sem status') +
        (item.intent ? ' · ' + esc(item.intent) : '') + ' · ' + esc(fmtDate(item.updatedAt)) +
        '</p><p>' + esc(item.preview || 'Sem prévia disponível') + '</p>' +
        '<button class="small-btn" onclick="openCrmWhatsAppThread(\'' + id + '\')">Ver histórico</button></div>';
    }).join('');
    openModal('<h2>Caixa de entrada WhatsApp</h2><p>Leitura restrita ao administrador. ' +
      'As conversas não estão vinculadas automaticamente aos cadastros Nexa. ' +
      'Nenhuma mensagem será enviada.</p>' +
      (rows.length ? html : '<p>Nenhuma conversa registrada.</p>') +
      '<p>Exibindo até 50 conversas mais recentes.</p>');
  } catch (error) {
    toast('Falha ao carregar caixa de entrada: ' + error.message, true);
  }
}

async function openCrmWhatsAppThread(inboxId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(inboxId))) {
    toast('Identificador de conversa inválido', true);
    return;
  }
  try {
    const result = await call('/admin/crm-smartbots-inbox/' + encodeURIComponent(inboxId));
    if (!result.success || !result.conversation) throw new Error(result.reason || 'conversa indisponível');
    const item = result.conversation;
    const who = item.contactName || item.maskedPhone || 'Contato sem identificação';
    const messages = Array.isArray(result.messages) ? result.messages : [];
    const html = messages.map((message) => {
      const outbound = message.direction === 'outbound';
      const direction = outbound ? 'Nexa / bot' : 'Contato';
      return '<div style="margin:10px 0;padding:10px;border:1px solid var(--border, #ddd);border-radius:8px">' +
        '<p><strong>' + direction + '</strong> · ' + esc(fmtDate(message.createdAt)) +
        (outbound && message.deliveryStatus ? ' · ' + esc(message.deliveryStatus) : '') +
        '</p><div style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(message.message || '[Mensagem sem texto]') + '</div></div>';
    }).join('');
    openModal('<h2>Histórico WhatsApp</h2><p><strong>' + esc(who) +
      '</strong>' + (item.maskedPhone ? ' · ' + esc(item.maskedPhone) : '') +
      '</p><p>Somente leitura. Não pressupõe identidade verificada nem vínculo com cliente Nexa. ' +
      'Exibindo até 50 mensagens mais recentes.</p>' +
      '<button class="small-btn" onclick="openCrmWhatsAppInbox()">Voltar à caixa de entrada</button>' +
      (messages.length ? html : '<p>Não há mensagens armazenadas para esta conversa.</p>'));
  } catch (error) {
    toast('Falha ao carregar histórico WhatsApp: ' + error.message, true);
  }
}

async function openCrmLifecycleJourney() {
  try {
    const result = await call('/admin/lifecycle/overview');
    if (!result.success) throw new Error('Jornada indisponível');
    const c = result.counts || {};
    const stages = [
      ['kyc','KYC por concluir'],['kyc_review','KYC em análise'],
      ['kyc_assistance','KYC precisa de ajuda'],['first_deposit','Primeira operação ainda não confirmada'],
      ['financial_review','Revisar histórico'],['recurring','Conhecer recorrência'],
      ['other_assets','Educação sobre outros ativos'],['next_deposit','Revisar novo depósito'],['ongoing','Acompanhamento contínuo']
    ];
    const cards = stages.map(([key,label]) => card(label,Number(c[key]||0))).join('');
    const people = (Array.isArray(result.items) ? result.items : []).slice(0,80).map(item => {
      const id = String(item.userId || '');
      const link = /^[0-9a-f-]{36}$/i.test(id)
        ? '<button class="small-btn" onclick="openCrm(\''+id+'\')">Abrir CRM</button>'
        : '';
      return '<div style="padding:10px 0;border-bottom:1px solid var(--border,#ddd)">' +
        '<strong>'+esc(item.name||'Cliente')+'</strong> · '+esc(item.title||'')+
        '<p>KYC: '+esc(item.identity||'')+
        ' · primeira entrada: '+esc(item.firstFunding||'')+
        ' · recorrência: '+esc(item.recurring||'')+' · entradas repetidas: '+esc(item.repeatedFunding||'não confirmado')+'</p>'+link+'</div>';
    }).join('');
    openModal('<h2>Jornada Nexa · Theo</h2>' +
      '<p>Próxima melhor orientação, calculada com KYC e históricos financeiros confirmados. '+
      'Não são enviadas mensagens nem executadas compras por esta tela.</p>' +
      '<div class="grid">'+cards+'</div>' +
      '<h3>Clientes por etapa</h3>'+(people||'<p>Nenhum cliente elegível.</p>')+
      '<p>Informações educativas, sem promessa de rendimento. Repetição de depósitos, compra de ativos e Pix recorrente exigem decisão do titular.</p>');
  } catch (error) {
    toast('Não foi possível abrir a jornada Nexa: '+error.message,true);
  }
}

async function openCrmEducationQueue() {
  try {
    const [result,status] = await Promise.all([
      call('/admin/crm-education-queue'),
      call('/admin/crm-education-run-status'),
    ]);
    if (!result.success) throw new Error('Fila indisponível');
    const c=result.counts||{};
    const metrics='<div class="grid">'+
      card('Cadastros analisados',Number(c.total||0))+
      card('KYC pendente',Number(c.kyc||0))+
      card('Didit não iniciada',Number(c.kycNeverStarted||0))+
      card('Didit expirada',Number(c.kycExpired||0))+
      card('Sem primeira entrada',Number(c.first_funding||0))+
      card('Após primeira entrada',Number(c.after_first_funding||0))+
      card('Uso recorrente',Number(c.after_repeat_funding||0))+
      card('E-mail educativo autorizado',Number(c.explicitlyOptedIn||0))+
      card('Prontos para análise de envio',Number(c.dueForReview||0))+
      '</div>';
    const choices = {
      kyc:'Concluir identidade',first_funding:'Entender primeira entrada',
      after_first_funding:'Acompanhar e conhecer nova entrada',
      after_repeat_funding:'Relacionamento e recorrência',
    };
    const details=(Array.isArray(result.items)?result.items:[]).map(item=>{
      const id=String(item.userId||'');
      const link=/^[0-9a-f-]{36}$/i.test(id)
        ?'<button class="small-btn" onclick="openCrm(\''+id+'\')">Abrir cliente</button>':'';
      return '<div style="padding:12px 0;border-bottom:1px solid var(--border,#ddd)">'+
        '<strong>'+esc(item.name||'Cliente')+'</strong> · '+esc(choices[item.phase]||item.phase||'')+
        '<p>Consentimento: '+(item.consentForEducationalEmail?'Autorizado':'Não autorizado')+
        ' · elegibilidade: '+esc(item.timing||'a verificar')+
        ' · primeira entrada: '+(item.firstFundingConfirmed?'confirmada':'não confirmada')+'</p>'+
        '<details><summary>Orientação planejada (não enviada por esta tela)</summary>'+
        '<p>'+esc(item.suggestedSubject||'')+'</p><p>'+esc(item.suggestedMessage||'')+'</p></details>'+
        link+'</div>';
    }).join('');
    const actions='<div class="actions">'+
      '<button class="small-btn" onclick="openCrmEducationQueue()">Recarregar fila</button>'+
      (status.enabled
        ?'<span>Envios educativos autorizados: processamento controlado pelo servidor.</span>'
        :'<span>Envios externos desativados pelo backend.</span>')+
      '</div>';
    openModal('<h2>Theo · CRM de ativação</h2>'+
      '<p>Jornada com dados reais: KYC → primeira entrada → novas operações opcionais. '+
      'Mensagens apenas para clientes com consentimento educativo registrado; WhatsApp proativo permanece desativado.</p>'+
      metrics+actions+'<h3>Próximas ações ('+n(result.totalRows||0)+')</h3>'+
      (details||'<p>Fila sem oportunidades no momento.</p>')+
      '<p>Exibindo até 100 clientes. Histórico de tentativas e cadência são verificados pelo backend a cada execução.</p>');
  } catch(error) {
    toast('Não foi possível consultar o CRM ativo: '+error.message,true);
  }
}

async function openCrmActivationSales() {
  try {
    const result = await call('/admin/crm-activation-sales');
    if (!result.success) throw new Error('Prévia comercial indisponível');
    const c = result.counts || {};
    const metrics = '<div class="grid">' +
      card('Cadastro sem KYC aprovado', Number(c.kycPending || 0)) +
      card('KYC em análise', Number(c.kycInReview || 0)) +
      card('Primeira operação não confirmada', Number(c.firstOperationNotConfirmed || 0)) +
      card('KYC rejeitado / revisão humana', Number(c.kycRejected || 0)) +
      card('Com operação confirmada', Number(c.hasFundingHistory || 0)) +
      card('Revisar histórico', Number(c.fundingRequiresReview || 0)) +
      '</div>';
    const names = {kyc_pending:'Orientar KYC',kyc_in_review:'Aguardar/analisar KYC',
      kyc_rejected:'Revisão humana',first_operation:'Educar sobre primeira operação',
      funding_review:'Histórico precisa de revisão'};
    const prospects = Array.isArray(result.prospects) ? result.prospects : [];
    const items = prospects.slice(0,50).map((item) => {
      const id = String(item.userId || '');
      const link = /^[0-9a-f-]{36}$/i.test(id)
        ? '<button class="small-btn" onclick="openCrm(\'' + id + '\')">Abrir CRM</button>'
        : '';
      return '<div style="padding:12px 0;border-bottom:1px solid var(--border, #ddd)">' +
        '<strong>' + esc(item.name || 'Cliente') + '</strong> · ' +
        esc(names[item.segment] || item.segment || '') +
        '<p>Cadastro: ' + esc(fmtDate(item.registeredAt)) +
        ' · KYC: ' + esc(item.kycStatus || 'não informado') +
        ' · contato por WhatsApp: <strong>não autorizado automaticamente</strong></p>' +
        '<details><summary>Ver orientação do Theo (prévia, não enviada)</summary>' +
        '<p style="white-space:pre-wrap;overflow-wrap:anywhere">' +
        esc(item.messageDraft || '') + '</p></details>' + link + '</div>';
    }).join('');
    openModal('<h2>Theo — Vendedor Nexa</h2>' +
      '<p>Funil de ativação em modo de análise. <strong>Nenhuma mensagem será enviada.</strong></p>' +
      metrics +
      '<p>Os cadastros estão organizados por orientação de KYC e primeira operação. ' +
      'A ausência de operação é baseada nos históricos internos consultados e não prova ausência de depósitos externos ou legados.</p>' +
      '<p><strong>Importante:</strong> telefone e cadastro não comprovam consentimento para mensagens de WhatsApp. ' +
      'Qualquer contato proativo depende de opt-in verificável e políticas da plataforma.</p>' +
      '<h3>Oportunidades de ativação (' + n(result.totalProspects || 0) + ')</h3>' +
      (prospects.length ? items : '<p>Nenhuma oportunidade encontrada.</p>') +
      '<p>Exibindo até 50 oportunidades, sem envios e sem alterações nas contas.</p>');
  } catch (error) {
    toast('Não foi possível carregar o vendedor Nexa: ' + error.message, true);
  }
}

function renderCrm() {
  const allContacts = data.crm?.contacts || [];
  const contacts = crmOpportunityFilter === 'all' ? allContacts : allContacts.filter((item) => item.suggestedAction?.code === crmOpportunityFilter);
  const opportunityLabels = {
    follow_up_due: 'Follow-ups vencidos',
    kyc_review: 'KYC para revisão',
    kyc_wait: 'KYC em análise',
    kyc_assistance: 'Ajuda com KYC',
    retention_review: 'Retenção',
    relationship_review: 'Relacionamento',
    do_not_contact: 'Contato bloqueado',
  };
  const opportunities = data.crm?.summary?.opportunities || {};
  const opportunityCards = Object.entries(opportunityLabels)
    .filter(([key]) => Number(opportunities[key] || 0) > 0)
    .map(([key, label]) => '<button class="small-btn" onclick="filterCrmOpportunity(\'' + key + '\')">' + esc(label) + ' · ' + n(opportunities[key]) + '</button>')
    .join('');
  const grouped = {};
  contacts.forEach((item) => {
    const stage = item.crm?.stage || 'new';
    (grouped[stage] ||= []).push(item);
  });
  $('content').innerHTML =
    `<div class="grid">${card('Contatos CRM', allContacts.length)}${card(
      'Follow-ups vencidos',
      data.crm?.summary?.overdue || 0,
      'warn',
    )}${card('Ativos', data.crm?.summary?.active || 0, 'ok')}${card(
      'Em onboarding',
      data.crm?.summary?.onboarding || 0,
    )}</div>` +
    (opportunityCards ? `<h3>Oportunidades e acompanhamentos</h3><div class="grid">${opportunityCards}</div>` : '') +
    `<div class="actions"><button class="small-btn" onclick="filterCrmOpportunity('all')">Todos os clientes</button><span>${crmOpportunityFilter === 'all' ? 'Visão completa' : 'Filtro: ' + esc(opportunityLabels[crmOpportunityFilter] || crmOpportunityFilter)} · ${n(contacts.length)} clientes</span></div>` +
    `<div class="actions"><button onclick="checkCrmSmartbotsStatus()">Verificar SmartBots / Kapso</button><button onclick="openCrmWhatsAppInbox()">Caixa de entrada WhatsApp (leitura)</button><button onclick="openCrmActivationSales()">Theo · Vendedor Nexa</button><button onclick="openCrmEducationQueue()">Theo · CRM Ativo (leitura)</button><button onclick="openCrmLifecycleJourney()">Jornada Nexa · Ativação</button><button onclick="previewCrmCampaigns()">Prévia de campanhas (sem envio)</button></div>` +
    `<div class="pipeline">${Object.keys(crmStageLabels)
      .map(
        (stage) =>
          `<div class="pipeline-column"><div class="pipeline-head"><h3>${crmStageLabels[stage]}</h3>${pill(
            (grouped[stage] || []).length,
            'gray',
          )}</div>${(grouped[stage] || [])
            .map((item) => {
              const overdue =
                item.crm?.nextFollowUpAt &&
                new Date(item.crm.nextFollowUpAt) < new Date();
              const suggestion = item.suggestedAction?.label || '';
              return `<div class="crm-card ${
                overdue ? 'overdue' : ''
              }"><h4>${esc(
                item.user?.fullName || item.user?.email,
              )}</h4><p>${esc(item.user?.email || '')}<br>Próximo contato: ${fmtDate(
                item.crm?.nextFollowUpAt,
              )}</p>${suggestion ? `<p><strong>Próxima ação:</strong> ${esc(suggestion)}</p>` : ''}<div class="tag-list">${(item.crm?.tags || [])
                .map((tag) => `<span class="tag">${esc(tag)}</span>`)
                .join('')}</div><button class="small-btn" onclick="openCrm('${item.user.id}')">Abrir</button></div>`;
            })
            .join('')}</div>`,
      )
      .join('')}</div>`;
}

async function openCrm(userId) {
  try {
    const detail = await call(`/admin/crm/${encodeURIComponent(userId)}`);
    const timeline = await call(`/admin/crm/${encodeURIComponent(userId)}/interactions`);
    const crm = detail.crm || {};
    const user = detail.user || {};
    // Telefone/CPF vêm mascarados do backend (frente 4); completo só via reveal auditado.
    const whatsapp = user.phone
      ? `<span class="pill gray">${esc(user.phone)}</span><button class="small-btn yellow" onclick="revealPii('${userId}')">Revelar dados (auditado)</button>`
      : '';
    const email = user.email
      ? `<a href="mailto:${encodeURIComponent(user.email)}" class="pill blue">E-mail</a>`
      : '';
    openModal(
      `<h2 id="modalTitle">CRM · ${esc(
        user.fullName || user.email,
      )}</h2><div class="actions">${whatsapp}${email}</div>` +
        `<div class="form-grid"><div class="form-field"><label>Etapa</label><select id="crmStage">${Object.entries(
          crmStageLabels,
        )
          .map(
            ([value, label]) =>
              `<option value="${value}" ${crm.stage === value ? 'selected' : ''}>${label}</option>`,
          )
          .join('')}</select></div><div class="form-field"><label>Canal preferido</label><select id="crmChannel"><option value="whatsapp" ${
          crm.preferredChannel === 'whatsapp' ? 'selected' : ''
        }>WhatsApp</option><option value="email" ${
          crm.preferredChannel === 'email' ? 'selected' : ''
        }>E-mail</option><option value="phone" ${
          crm.preferredChannel === 'phone' ? 'selected' : ''
        }>Telefone</option></select></div><div class="form-field"><label>Próximo contato</label><input id="crmNext" type="datetime-local" value="${
          crm.nextFollowUpAt
            ? new Date(crm.nextFollowUpAt).toISOString().slice(0, 16)
            : ''
        }"></div><div class="form-field"><label>Responsável</label><input id="crmOwner" value="${esc(
          crm.ownerEmail || '',
        )}"></div><div class="form-field full"><label>Tags separadas por vírgula</label><input id="crmTags" value="${esc(
          (crm.tags || []).join(', '),
        )}"></div><div class="form-field full"><label>Resumo</label><textarea id="crmSummary">${esc(
          crm.summary || '',
        )}</textarea></div></div><button class="green" onclick="saveCrm('${userId}')">Salvar CRM</button>` +
        `<div class="modal-section"><h3>Nova nota</h3><div class="form-grid"><div class="form-field"><label>Canal do contato</label><select id="crmNoteChannel"><option value="internal">Interno</option><option value="whatsapp">WhatsApp</option><option value="email">E-mail</option><option value="phone">Telefone</option></select></div><div class="form-field"><label>Próximo follow-up</label><input id="crmNoteNext" type="datetime-local"></div><div class="form-field full"><label>Registro</label><textarea id="crmNote" placeholder="Dúvida, objeção, decisão e próximo passo"></textarea></div></div><button onclick="addCrmNote('${userId}')">Adicionar nota</button></div>` +
        `<div class="modal-section"><h3>Histórico de interações</h3><p>Registros do CRM; sincronização automática com SmartBots ainda não conectada.</p>${(timeline.interactions || [])
          .map(
            (item) =>
              `<div class="note"><small>${fmtDate(item.createdAt)} · ${esc(
                item.channel,
              )} · ${esc(item.actor)}</small>${esc(item.body)}</div>`,
          )
          .join('') || '<p>Nenhuma interação registrada.</p>'}</div>`,
    );
  } catch (error) {
    toast(error.message, true);
  }
}

async function saveCrm(userId) {
  try {
    await call(`/admin/crm/${encodeURIComponent(userId)}`, {
      method: 'PUT',
      body: JSON.stringify({
        stage: $('crmStage').value,
        tags: $('crmTags')
          .value.split(',')
          .map((value) => value.trim())
          .filter(Boolean),
        summary: $('crmSummary').value,
        ownerEmail: $('crmOwner').value,
        preferredChannel: $('crmChannel').value,
        nextFollowUpAt: $('crmNext').value
          ? new Date($('crmNext').value).toISOString()
          : null,
      }),
    });
    closeModal();
    toast('CRM atualizado');
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

async function addCrmNote(userId) {
  const body = $('crmNote').value.trim();
  if (body.length < 2) return toast('Escreva a nota.', true);
  try {
    await call(`/admin/crm/${encodeURIComponent(userId)}/notes`, {
      method: 'POST',
      body: JSON.stringify({
        body,
        channel: $('crmNoteChannel').value,
        nextFollowUpAt: $('crmNoteNext').value
          ? new Date($('crmNoteNext').value).toISOString()
          : undefined,
      }),
    });
    toast('Nota adicionada');
    await openCrm(userId);
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

function openClientCrm(id) {
  setTab('crm');
  setTimeout(() => openCrm(id), 0);
}


// ---- Frente 4: alertas + segurança (substitui o Debug) ----
let alertsTimer = null;
function severityPill(severity) {
  return pill(severity, severity === 'critical' ? 'red' : severity === 'high' ? 'yellow' : 'blue');
}

function renderAlertas() {
  const payload = data.securityAlerts;
  clearInterval(alertsTimer);
  alertsTimer = setInterval(async () => {
    if (tab !== 'alertas' || !token()) return clearInterval(alertsTimer);
    data.securityAlerts = await safeCall('/admin/security/alerts?limit=100', data.securityAlerts);
    if (tab === 'alertas') renderAlertas();
  }, 30000);
  if (!payload) {
    $('content').innerHTML = '<div class="card notice bad"><h3>Alertas indisponíveis</h3><p>Endpoint <code>/admin/security/alerts</code> não respondeu (backend da frente 4 ainda não deployado?). Isso NÃO significa "nenhum alerta".</p></div>';
    return;
  }
  const sources = Object.entries(payload.sources || {})
    .map(([name, state]) => `${esc(name)}: ${state === 'ok' ? pill('ok', 'green') : pill('indisponível', 'red')}`)
    .join(' · ');
  const rows = (payload.alerts || []).map((alert) => {
    const actions = alert.userId
      ? `<button class="small-btn" onclick="openClientCrm('${esc(alert.userId)}')">Abrir conta (CRM)</button> <button class="small-btn ghost" onclick="report('${esc(alert.userId)}')">Ledger</button>`
      : '';
    return `<div class="audit-row"><small>${fmtDate(alert.createdAt)}</small><b>${severityPill(alert.severity)} ${esc(alert.title)}</b><div><small>${esc(alert.type)} · fonte: ${esc(alert.source)}${alert.userId ? ` · conta ${esc(String(alert.userId).slice(0, 8))}…` : ''}</small><br>${actions}</div></div>`;
  }).join('');
  $('content').innerHTML =
    `<div class="grid">${card('Alertas (janela)', payload.count || 0, payload.count ? 'warn' : 'ok')}${card('Atualiza', '30s')}</div>` +
    `<div class="card"><h3>Sinais de risco</h3><p class="muted">Depósito externo, burst de cadastros, sem-KYC com saldo/swap, saque pós-depósito e alertas da frente 3. Fontes: ${sources}</p>` +
    (rows || '<div class="empty">Nenhum sinal nas fontes disponíveis.</div>') + '</div>';
}

async function toggleKillSwitch(key, paused) {
  const confirmation = await confirmAction({
    title: paused ? 'Pausar função' : 'Liberar função',
    body: paused
      ? 'A pausa vale imediatamente para novas operações desta função. Não altera saldo nem congela contas.'
      : 'Liberar reabre a função. No depósito externo, só libere com a correção anti-replay (#395) em produção e a taxa de volta ao normal.',
    confirmLabel: paused ? 'Pausar agora' : 'Liberar',
    danger: paused,
    reasonPlaceholder: paused ? 'Ex.: replay USDC em investigação' : 'Ex.: correção em produção, conciliação ok',
  });
  if (!confirmation) return;
  try {
    const result = await call('/admin/security/kill-switch', {
      method: 'POST',
      body: JSON.stringify({ key, paused, reason: confirmation.reason }),
    });
    toast(result.warning || (paused ? 'Função pausada e auditada' : 'Função liberada e auditada'), Boolean(result.warning));
    await refresh();
  } catch (error) {
    toast(error.message, true);
  }
}

function renderSeguranca() {
  const status = data.securityStatus;
  const counts = {
    clientes: clients().length,
    crmContatos: data.crm?.contacts?.length || 0,
    auditoria: data.audit?.events?.length || 0,
    alertas: data.securityAlerts?.count ?? 'indisponível',
    depositos: data.deposits?.length || 0,
    checkout: checkoutRows().length,
  };
  const summary = `<div class="card"><h3>Resumo operacional (sem dump)</h3><p class="muted">Substitui o antigo Debug, que despejava o payload inteiro e derrubava o navegador. Só contagens — nenhuma PII.</p><div class="grid">${Object.entries(counts).map(([key, value]) => card(key, value)).join('')}</div></div>`;
  if (!status) {
    $('content').innerHTML = summary + '<div class="card notice bad"><h3>Kill-switch/envs indisponíveis</h3><p>Endpoint <code>/admin/security/status</code> não respondeu (backend da frente 4 ainda não deployado?). A pausa atual continua sendo a env no Render.</p></div>';
    return;
  }
  const flagRows = (status.flags || []).map((flag) => `<div class="audit-row"><small>${flag.paused ? pill('PAUSADO', 'red') : pill('liberado', 'green')}</small><b>${esc(flag.label)}</b><div><small>${flag.wired ? 'gate ligado no fluxo' : 'ATENÇÃO: gate ainda não ligado neste fluxo — registrar não pausa de verdade'}${flag.envNote ? ` · ${esc(flag.envNote)}` : ''}${flag.updatedBy ? `<br>Última ação: ${esc(flag.updatedBy)} · ${fmtDate(flag.updatedAt)} · ${esc(flag.reason || '')}` : ''}</small><br><button class="small-btn ${flag.paused ? 'green' : 'red'}" onclick="toggleKillSwitch('${esc(flag.key)}', ${!flag.paused})">${flag.paused ? 'Liberar' : 'Pausar'}</button></div></div>`).join('');
  const envRows = (status.envs || []).map((env) => `<tr><td><code>${esc(env.name)}</code></td><td>${pill(env.state, env.state === 'missing' || env.state === 'pause_trick_active' ? 'red' : env.state === 'not_set' ? 'yellow' : 'green')}</td><td>${esc(env.purpose)}</td></tr>`).join('');
  $('content').innerHTML = summary +
    `<div class="card"><h3>Kill-switch (auditado)</h3><p class="muted">Tabela de flags: ${esc(status.flagsTable)}. Pausar/liberar exige motivo e grava quem/quando/motivo na Auditoria.</p>${flagRows}</div>` +
    `<div class="card scroll"><h3>Envs/flags críticas (só presença/estado, nunca valor)</h3><table><thead><tr><th>Env</th><th>Estado</th><th>Para quê</th></tr></thead><tbody>${envRows}</tbody></table><p class="muted">Aprovação PJ (/pj-review) saiu do menu: documento exige SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY presentes e bucket privado <code>nexa-pj-contracts</code>. Confira acima; com tudo presente, o link pode voltar.</p></div>` +
    `<div class="card notice"><h3>Acesso admin</h3><p>Modelo atual: ${esc(status.adminAccess?.model || '—')} · 2FA: ${esc(status.adminAccess?.twoFactor || '—')} · perfis: ${esc(status.adminAccess?.profiles || '—')}. ${esc(status.adminAccess?.note || '')}</p></div>`;
}

async function revealPii(userId) {
  const confirmation = await confirmAction({
    title: 'Revelar dados completos',
    body: 'CPF, telefone e chave Pix completos desta conta serão exibidos e a visualização fica registrada (quem viu, o quê, quando).',
    confirmLabel: 'Revelar e registrar',
    danger: true,
    reasonPlaceholder: 'Ex.: contato de suporte solicitado pelo cliente',
  });
  if (!confirmation) return;
  try {
    const result = await call(`/admin/users/${encodeURIComponent(userId)}/reveal`, {
      method: 'POST',
      body: JSON.stringify({ fields: ['cpf', 'phone', 'pixKey'], reason: confirmation.reason }),
    });
    const values = result.values || {};
    const phone = String(values.phone || '').replace(/\D/g, '');
    openModal(
      `<h2 id="modalTitle">Dados revelados (auditado)</h2><div class="rule-box">CPF: <b>${esc(values.cpf || '—')}</b><br>Telefone: <b>${esc(values.phone || '—')}</b><br>Chave Pix: <b>${esc(values.pixKey || '—')}</b></div>` +
        (phone ? `<div class="actions"><a target="_blank" rel="noopener" href="https://wa.me/${phone.startsWith('55') ? phone : `55${phone}`}" class="pill green">WhatsApp</a></div>` : ''),
    );
  } catch (error) {
    toast(error.message, true);
  }
}

function renderAudit() {
  const events = data.audit?.events || data.audit?.audit || [];
  $('content').innerHTML =
    '<div class="card"><h3>Trilha administrativa</h3><p class="muted">Bloqueios, arquivamentos, CRM e ações sensíveis permanecem registrados.</p>' +
    (events.length
      ? events
          .map(
            (event) =>
              `<div class="audit-row"><small>${fmtDate(
                event.createdAt,
              )}</small><b>${esc(event.action)}</b><div>${esc(
                event.reason || '—',
              )}<br><small>${esc(event.adminEmail || '')} · ${esc(
                event.targetUserId || '',
              )}</small></div></div>`,
          )
          .join('')
      : '<div class="empty">Nenhum evento carregado.</div>') +
    '</div>';
}

document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('nav button').forEach((button) => {
    button.onclick = () => setTab(button.dataset.tab);
  });
  document.querySelectorAll('[data-close-modal]').forEach((node) => {
    node.onclick = closeModal;
  });
  $('loginBtn').onclick = login;
  $('logoutBtn').onclick = () => logout(true);
  $('refreshBtn').onclick = refresh;
  $('password').onkeydown = (event) => {
    if (event.key === 'Enter') login();
  };
  setTab('ops');
  render();
  if (token()) void refresh();
});
