# Banco de Dados

## 2026-06-29 - Persistencia do Andros IA Inteligente

- Criadas colecoes `AndrosIntelligent*` para manter o cerebro privado do [[andros_ia_inteligente]] separado de Radar, sinais, executor e auditoria simulada.
- `AndrosIntelligentTimeline` salva a leitura antes/durante/depois de cada observacao resolvida, usando snapshots ja persistidos para classificar indicadores como antecipados, confirmados, atrasados ou falhos.
- `AndrosIntelligentLearningStat` agrega estatisticas por mercado, ativo, timeframe, evento, indicador, papel e regime, sem gerar sinal operacional.
- `AndrosIntelligentMarketStatePattern` agrega repeticoes de estados completos antes/do evento, incluindo classe do ativo, tags, faixas de RSI, MACD, ADX, EMAs, volume, ATR, candle, estrutura, regime e contexto multi-timeframe.
- A persistencia cobre ativos monitorados, candles fechados, snapshots multi-timeframe, observacoes, outcomes, padroes aprendidos e relatorios.
- O modulo nao altera colecoes `Radar`, `Trade` ou `SimulatedNexusTrade`.

Nota de banco e persistencia.

## 2026-06-25 - User schema alinhado ao auth backend

- `backend/src/models/User.js` agora possui campos `password`, `otpCode` e `otpExpires`.
- O campo `uid` continua obrigatorio e unico; para cadastro por e-mail/senha, `authService.register()` cria UID interno `email:<email_normalizado>`.
- Isso evita falha de validacao no Mongo/Mongoose e impede que senha/OTP sejam descartados pelo schema.
- Validacao: `npm.cmd test` aprovado com 296/296; `npm.cmd run build` aprovado.

Links:
- [[auth_login]]
- [[seguranca]]
- [[changelog]]

## Areas

- Usuarios.
- Assinaturas.
- Trades.
- Logs.
- Configuracoes.
- Memoria operacional quando aplicavel.

## Regras

- Trade aberto no banco deve bater com estado monitorado.
- Trade fechado nao deve aparecer como ativo.
- Modo TEST e REAL devem ser separados.
- Admin e usuarios publicos devem ter escopos separados.

Links:
- [[nexus_execucao]]
- [[auth_login]]
- [[seguranca]]
