# Nexa — lista de espera (abertura de contas pausada até janeiro)

Decisão do Henrique em 21/12/2026: bloquear todos os novos cadastros até
resolver o parceiro financeiro (Transfero) em janeiro. Quem tentar abrir
conta entra na lista de espera; contas existentes seguem com login/uso
normal. Esta doc cobre a frente **site** (`nexa-site`, trynexa.com.br).
O bloqueio de verdade é do backend (flag + `register` sem criar conta);
o site nunca é a única barreira.

## O que o visitante vê

- `/cadastro` e `/lista-espera` (mesma página): formulário da lista —
  nome, e-mail, telefone opcional, consentimento LGPD obrigatório.
  Sem CPF, senha, KYC/Didit ou wallet. Copy honesta: pausa até janeiro,
  sem data exata, sem promessa de rendimento/garantia/aprovação.
- Sucesso sempre genérico: “Você está na lista. Avisamos quando abrir.”
  Não revela se o e-mail já estava na lista.
- Erros tratados: e-mail descartável, rate limit (429), Turnstile (quando
  houver site key), consentimento ausente, rede fora. Honeypot anti-bot
  no cliente.
- CTAs “abrir conta / criar conta / começar” do site apontam para
  `/lista-espera` com rótulo de lista de espera (home, wallet, PJ, login,
  merchant, identity, páginas legais, insights, agentics). Nenhuma página
  foi apagada. Login de cliente existente intacto e visível (`/portal/`).
- Se o formulário de abertura aparecer por config antiga e o backend
  recusar por pausa (403/409 ou mensagem de waitlist), a tela volta para
  a lista em vez de mostrar erro seco.

## Como o site sabe o modo

`signup-mode.js`, nesta ordem:

1. **Config pública do backend** — `GET {API}/public/signup-status`.
   Aceita `{signupsEnabled: bool}`, `{waitlistMode: bool}` ou
   `{signupMode|mode: "open"|"waitlist"}`. Só abre com sinal explícito de
   aberto; só pausa com sinal explícito de pausado.
2. **Sem resposta válida** (endpoint ausente/erro/timeout de 4s): vale
   `DEFAULT_WAITLIST_MODE = true` — lista ON, fail-closed. Na dúvida, o
   site não abre conta.

O formulário de abertura existe na página, oculto (`hidden`), e só aparece
com modo `open` resolvido. Não há flash de cadastro aberto.

## Contrato com o backend (conferido na frente paralela, 21/12)

Base: `https://nexa-backend-p2u0.onrender.com/api/v1`

- `POST /waitlist` — DTO `JoinWaitlistDto`, campos extras **rejeitados**
  (`forbidNonWhitelisted`):
  ```json
  {
    "fullName": "Nome",
    "email": "voce@email.com",
    "phone": "(11) 99999-9999",          // opcional, omitido se vazio
    "consent": true,                      // LGPD, obrigatório
    "consentVersion": "waitlist-lgpd-v1",
    "origin": "site-lista-espera",        // ou ?ref=/?origem= da URL (≤80)
    "attribution": { "firstTouch": {}, "lastTouch": {} }  // UTM aqui dentro
  }
  ```
  Captcha/Turnstile vai no header `x-captcha-token`, não no corpo.
  Sucesso: 201 genérico, idêntico p/ novo e duplicado (corpo ignorado).
  Rate limit 5/10min por IP (429). Se responder 400 (exceto
  descartável/Turnstile), o site repete **uma vez** só com o núcleo
  `{fullName, email, phone?, consent, consentVersion}`.
- Flag do backend: `NEXA_SIGNUPS_ENABLED=true` (exato) abre; qualquer
  outra coisa mantém a pausa. **Divergência:** até a conferência não havia
  endpoint público de status no backend — o probe opcional
  `GET /public/signup-status` do site fica inerte (404 → padrão lista ON)
  até o backend expor um. Reabrir sem esse endpoint exige virar
  `DEFAULT_WAITLIST_MODE` no site (ver abaixo).
- `GET /admin/waitlist?search=&limit=` (Bearer admin, limit máx. 100) →
  `{total, page, limit, signupsEnabled, items:[{fullName, email,
  phoneMasked, origin, attribution, status, createdAt}]}` — telefone já
  vem mascarado do backend.
- `GET /admin/waitlist/export.csv?search=` (Bearer admin) → CSV do
  backend (telefone mascarado). A página admin usa esse endpoint e só
  gera CSV local como fallback.

## Admin da lista

`/admin/lista-espera` (`admin-waitlist.html` + `admin-waitlist.js`):
página **standalone** para não conflitar com a PR #123 (admin P0, que mexe
em `admin.html`/`admin.js`). Login admin próprio, token só em memória,
contagem, busca, estado da flag do backend e export CSV do backend
(fallback local com neutralização de fórmula de planilha). Se o endpoint ainda não existir, mostra
indisponível — não inventa números. Quando a #123 mergear, vale migrar
isto para uma aba do Control Center e aposentar a página standalone.

## Ativar / desativar / reabrir

- **Ativar a pausa (agora):** merge desta PR + publicação Netlify, junto
  com a flag do backend. Só o site no ar já tira o formulário de abertura
  da frente do visitante, mas o bloqueio real exige o backend.
- **Reabrir em janeiro:** (1) homologação Transfero concluída; (2) virar
  `NEXA_SIGNUPS_ENABLED=true` no backend — se um dia houver `GET
  /public/signup-status`, `/cadastro` volta sozinho ao formulário
  de abertura; sem ele, o passo (3) é obrigatório; (3) PR no site revertendo rótulos de CTA para “abrir conta”
  e, se não houver endpoint público, `DEFAULT_WAITLIST_MODE = false` em
  `signup-mode.js`. Conferir em produção: cadastro abre, lista some,
  login segue, CTAs coerentes.
- **Rollback:** reverter o commit do site (estático). A lista coletada fica
  no backend; reverter o site não apaga nem expõe a lista.

## Fora desta frente (não mexido, registrar)

- **Portal React** (`/portal/`, build de `nexa-react-app` pinado em
  `netlify.toml`): se ele tiver tela própria de cadastro, ela não está
  neste repo. O bloqueio vale pelo backend (`register` pausado); a UX lá
  precisa de frente própria se mostrar formulário de abertura.
- **Nexa Global** (`global*.html`, `/global-app/`, backend piloto USA):
  piloto separado, não alterado. Se a decisão vale também para ele, é
  outra frente.
- **Primeiros Nexa** (`/primeiros-nexa`, `/early-access/join`) e **Meu
  Espaço** (beta por convite): listas/comunidades existentes, distintas
  desta lista de espera; não foram fundidas nem desligadas.
- **Merchant PJ logado** (`/merchant/register`): cadastro de empresa de
  quem já tem conta segue como estava; novo usuário PJ cai na lista pelo
  CTA. Se PJ novo também deve travar no backend, é decisão da frente
  backend.
- **Turnstile:** site key ainda não existe (pendência conhecida).
  Preencher `TURNSTILE_SITE_KEY` em `signup-mode.js` quando o widget
  Cloudflare for criado; o secret vai só no backend.

## Testes

`node scripts/validate-waitlist.cjs` (também no CI do site) +
`node --check signup-mode.js admin-waitlist.js`. Validadores existentes
do repo devem continuar verdes. Preview Netlify da PR: abrir
`/lista-espera`, enviar com e-mail de teste só se o backend da lista já
estiver no ar — senão conferir tela/erros sem gravar dado real.
