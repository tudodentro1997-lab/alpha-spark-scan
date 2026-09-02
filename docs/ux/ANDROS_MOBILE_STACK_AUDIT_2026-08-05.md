# Auditoria do stack mobile do Andros

Data: 2026-08-05
Branch: `feat/andros-mobile-first-simple-pro-2026-08-05`
PR alvo: `Andros mobile-first: experiência simples e modo Pro`

## Veredito técnico

O stack atual é suficiente para entregar uma experiência mobile-first semelhante à de um app financeiro moderno sem uma reescrita nativa neste PR. A recomendação é manter React/Vite como fonte de UI, fortalecer o empacotamento Capacitor e adiar uma migração nativa até existir uma necessidade comprovada de recursos de plataforma.

## 1. Stack atual

- Frontend: React 18.3.1, TypeScript 5.8, Vite 5.4, Tailwind CSS 3.4 e componentes Radix/shadcn.
- Navegação: estado de abas em `src/pages/Index.tsx`, `Tabs` desktop e `src/components/MobileBottomNav.tsx` no mobile; não há React Router como fonte da navegação principal.
- Estado global: `AuthContext`, React state, TanStack Query disponível e hooks locais; a preferência Simple/Pro usa `useLocalStorage`.
- Dados/API: adaptadores em `src/lib/exchange-hub-api.ts`, autenticação via `authFetch`, feed em `GET /api/market/auto-signals` e análise em rotas existentes.
- Gráficos: `lightweight-charts`, `recharts` e componentes próprios como `TradingChart.tsx`.
- Backend: Node/Express em `backend/server.js`, iniciado por `npm start`.

## 2. É site responsivo, PWA, WebView, Capacitor ou nativo?

É uma aplicação web responsiva React/Vite com empacotamento Android Capacitor. Há um projeto nativo Android em `android/`, dependências `@capacitor/android`, `@capacitor/core`, `@capacitor/app`, `@capacitor/network`, `@capacitor/splash-screen` e `@capacitor/status-bar`, além de `capacitor.config.ts` com `webDir: "dist"`.

Não foram encontradas dependências/configuração de React Native, Flutter ou Cordova. Também não foi encontrado `manifest.webmanifest`, service worker registrado ou um plugin PWA no `package.json`; portanto PWA instalável não é a fonte atual do APK.

## 3. Evidências

| Evidência | Arquivo | Leitura |
|---|---|---|
| scripts Vite/React | `package.json` | `dev`, `build`, `preview` e dependências React/Vite |
| wrapper Android | `capacitor.config.ts` | Capacitor, `webDir: dist`, appId `com.alphaspark.scan` |
| pipeline APK | `build-android.ps1` | build Vite, `cap sync android`, Gradle `assembleDebug/Release` |
| projeto nativo | `android/` | shell Android gerado pelo Capacitor, não UI nativa independente |
| UI principal | `src/pages/Index.tsx` | shell responsivo, abas e telas do produto |
| navegação mobile | `src/components/MobileBottomNav.tsx` | barra inferior fixa com safe area |
| API e estado de feed | `src/components/AutoSignalFeed.tsx`, `src/lib/exchange-hub-api.ts` | reaproveitamento do contrato existente |
| teste visual disponível | `playwright.config.ts`, `@playwright/test` | infraestrutura Playwright presente |

O PR draft #21 foi lido somente como contexto. A proposta `audit/automatic_trading_bot_2026-07-29/ANDROS_INTRADAY_FAST_V1_PROPOSAL_2026-08-03.md` permanece fora deste patch e nenhum arquivo da auditoria foi alterado.

## 4. Por que pode parecer um site empacotado?

- O shell atual expõe muitos domínios e cards simultâneos.
- A navegação desktop e os detalhes técnicos competem com a decisão inicial.
- Algumas telas usam texto pequeno, grades densas e superfícies decorativas antes da ação.
- A configuração Capacitor aponta `server.url` para um túnel ngrok de desenvolvimento, o que faz o APK depender de rede e se comportar como cliente remoto durante testes.
- O backend exige sessão e endpoints HTTP; o wrapper não fornece, por si só, offline-first ou sincronização nativa.

Esses problemas são principalmente de hierarquia, navegação e carregamento percebido, não prova de que o stack web seja incapaz.

## 5. Limitações de design versus stack

Design: decisão pouco priorizada, excesso de informação no primeiro nível, navegação mobile com destinos técnicos demais, cards extensos, estados de loading/erro pouco consistentes e gráfico comprimido.

Stack: dependência de conectividade para feed/análise, custo de renderização de gráficos complexos no WebView, integração limitada com recursos nativos se novos plugins forem necessários e risco operacional de distribuir APK apontando para URL de desenvolvimento.

## 6. O stack consegue parecer nativo?

Sim. React/Vite + Capacitor entrega navegação, safe areas, gestos, bottom sheets, persistência local, feedback de toque, skeletons, gráficos e notificações por plugins. A qualidade percebida depende principalmente da arquitetura de informação, performance e tratamento de estados.

## 7. O que exigiria código nativo?

Somente necessidades de plataforma: execução confiável em background com regras próprias do Android/iOS, integração profunda com biometria/keystore, widgets, push avançado, serviços foreground, APIs de sensores, otimização extrema de gráficos ou requisitos de distribuição que não possam ser atendidos por plugins Capacitor.

## 8. Vale migrar agora?

Não. Uma migração para React Native ou Flutter duplicaria a superfície de UI, exigiria reimplementar autenticação, gráficos, estado, testes e integrações, e aumentaria o risco de divergência entre web e mobile. O benefício estético não justifica esse custo neste momento.

## 9. Plano incremental recomendado

1. Consolidar o redesign compartilhado Simple/Pro e medir compreensão em testes humanos.
2. Corrigir o `server.url` do Capacitor para um ambiente de teste/release controlado; não distribuir APK dependente de túnel pessoal.
3. Adicionar smoke visual Playwright para 360×800, 390×844, 412×915, 430×932, tablet e desktop.
4. Instrumentar tempo até decisão, erro de rede, carregamento percebido e abandono do detalhe.
5. Fortalecer cache e reconexão apenas onde não alterem contratos financeiros.
6. Reavaliar migração nativa somente após medir uma limitação de plataforma concreta e não resolvível com Capacitor.

## Atualizacao do APK sem tunel

Para o APK de teste, `server.url` foi removido do Capacitor: o frontend passa a ser empacotado localmente. O adaptador de API detecta a plataforma nativa e usa `https://alpha-spark-scan-1.onrender.com/api`, com override opcional por `VITE_MOBILE_API_URL`. O aplicativo continua dependendo de internet e da disponibilidade do Render, mas deixa de depender da URL efemera do ngrok.

## Riscos conhecidos

- O APK debug pode abrir a UI, mas o `server.url` atual está amarrado a um ngrok e pode expirar ou estar indisponível.
- Build web não comprova conectividade autenticada nem comportamento de exchange.
- Não houve alteração de motor, scores, thresholds, stop, TP, sizing, executor, Risk Guard, monitor, contratos ou banco financeiro.
