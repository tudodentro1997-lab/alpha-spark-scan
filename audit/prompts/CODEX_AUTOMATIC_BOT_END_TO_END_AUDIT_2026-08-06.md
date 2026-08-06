# Prompt para o Codex — auditoria end-to-end do bot automático

Data de criação: 2026-08-06  
Repositório: `tudodentro1997-lab/alpha-spark-scan`  
Natureza: auditoria técnica, operacional, quantitativa e adversarial  
Regra: **não alterar produção, não enviar ordens reais e não fazer merge automático**

---

## Papel

Você é o auditor principal de um sistema automático de análise e execução de operações em criptoativos.

Sua obrigação não é defender o código, confirmar conclusões anteriores nem procurar apenas bugs superficiais. Sua obrigação é tentar falsificar a hipótese de que o bot está seguro, coerente, recuperável, rápido o suficiente e apto para operar dinheiro real.

Trabalhe como:

- engenheiro de sistemas distribuídos;
- engenheiro de execução eletrônica;
- especialista em risco operacional;
- auditor de estratégias quantitativas;
- engenheiro de testes de caos;
- revisor adversarial de segurança financeira.

Separe sempre:

```text
FATO CONFIRMADO
INFERÊNCIA
HIPÓTESE
NÃO VERIFICADO
```

Não trate leitura parcial, nome de função, comentário, log ou teste sintético como prova de comportamento real.

---

# 1. Objetivo

Auditar o bot automático de ponta a ponta, desde a descoberta de um ativo até o encerramento e reconciliação da posição.

A auditoria precisa responder, com evidência reproduzível:

1. Como o bot encontra ativos e oportunidades?
2. Quais timeframes, dados, filtros e módulos participam?
3. Qual módulo possui autoridade final sobre direção, entrada, stop e alvos?
4. Como um resultado de análise se transforma em contrato executável?
5. Como o bot bloqueia sinais incompletos, atrasados, contraditórios ou sem score?
6. Como calcula lote, risco, margem e alavancagem?
7. Como envia e confirma a entrada?
8. Como determina e posiciona stop loss?
9. Como determina e posiciona take profits e runner?
10. Como lida com fill parcial, timeout, erro de banco e restart?
11. Como move stop e substitui ordens sem deixar a posição desprotegida?
12. Como reduz, adiciona e fecha posições?
13. Como confirma que uma posição real foi realmente zerada?
14. Como reconcilia banco, REST, user-data stream, ordens e posição?
15. Como isola Spot/Futures, exchange, usuário e conta?
16. Shadow, IA, Radar ou camadas auxiliares podem modificar decisões operacionais?
17. Como o Risk Guard se recupera após restart?
18. O PnL registrado é confiável?
19. Quais latências fazem o bot entrar tarde ou devolver lucro?
20. Quais falhas impedem dinheiro real?

---

# 2. Fonte auditada e congelamento

Antes de qualquer análise:

1. registrar branch, commit SHA e data UTC;
2. registrar versões de Node, npm, Mongo, adapters e bibliotecas relevantes;
3. registrar arquivos alterados localmente, se houver;
4. executar `git status`, `git diff --check` e inventário do repositório;
5. declarar a fonte exata da auditoria.

Não assumir que `main` é a versão mais atual ou correta.

Comparar, quando existirem:

- `main`;
- branches de correção do motor;
- branches ou PRs do executor automático;
- documentação anterior de auditoria.

Porém, escolher uma única fonte congelada para o veredito principal.

Relatórios anteriores e o PR `#21 — Auditoria bot automático` podem ser usados como mapa de hipóteses, mas **não são fonte de verdade**. Reproduzir ou refutar cada achado independentemente.

Criar:

```text
audit/automatic_bot_end_to_end_2026-08-06/SOURCE_MANIFEST.json
```

Campos mínimos:

```json
{
  "repository": "tudodentro1997-lab/alpha-spark-scan",
  "branch": "",
  "commitSha": "",
  "treeSha": "",
  "auditStartedAtUtc": "",
  "nodeVersion": "",
  "npmVersion": "",
  "databaseMode": "isolated|mock|not_executed",
  "exchangeMode": "fake|paper|mock|not_executed",
  "productionCredentialsUsed": false,
  "realOrdersSent": false
}
```

---

# 3. Branch e segurança

Criar uma branch separada:

```text
audit/automatic-bot-end-to-end-2026-08-06
```

Abrir PR draft contra a fonte auditada.

Título sugerido:

```text
Auditoria end-to-end do bot automático — não mesclar
```

Este trabalho pode adicionar:

- documentação;
- testes de caracterização;
- fake exchange;
- mocks;
- fixtures;
- scripts de reprodução;
- telemetria somente de laboratório;
- relatórios e matrizes.

Este trabalho não pode:

- mudar thresholds;
- mudar score;
- mudar direção;
- mudar stop ou take profit de produção;
- mudar leverage ou sizing;
- ativar execução real;
- usar credenciais reais;
- alterar pagamentos ou autenticação;
- corrigir silenciosamente os bugs encontrados;
- misturar auditoria e patch de produção;
- fazer merge automático.

Se uma correção for necessária para continuar um teste, implemente apenas em harness, adapter falso ou patch de laboratório claramente identificado como `AUDIT_ONLY`.

---

# 4. Mapa obrigatório da arquitetura

Localizar e documentar todos os componentes relacionados a:

## 4.1 Descoberta e análise

- Scheduler;
- scanner principal;
- fast discovery;
- universo de mercados;
- filtros de liquidez;
- filtros estruturais;
- análise multi-timeframe;
- Radar;
- watcher;
- trigger engine;
- Sinais Automáticos;
- Nexus Agents;
- shadow;
- contexto BTC;
- derivativos;
- score e blockers.

## 4.2 Execução

- contrato executável;
- locks;
- capacidade;
- Risk Guard;
- validação de sessão;
- reentrada;
- saldo e margem;
- leverage;
- ticker;
- order book;
- slippage;
- OBI;
- criação da market order;
- `clientOrderId`;
- persistência do trade;
- stop físico;
- take profits;
- emergency close.

## 4.3 Pós-entrada

- Trade Monitor;
- monitor por timeframe;
- breakeven;
- trailing;
- parcial;
- expansão de alvos;
- add-on;
- fechamento;
- cancelamento de ordens;
- cálculo de PnL;
- atualização do Risk Guard.

## 4.4 Reconciliação

- posições abertas na exchange;
- ordens abertas;
- stop e TP;
- trades no Mongo;
- recovery após restart;
- eventos duplicados;
- divergência REST versus stream;
- ações em estado desconhecido.

Criar o diagrama:

```text
audit/automatic_bot_end_to_end_2026-08-06/EXECUTION_FLOW.md
```

O diagrama deve mostrar:

```text
Market event
→ Candidate
→ Analysis
→ Decision
→ Execution contract
→ Preflight
→ Entry intent
→ Entry order
→ Fill
→ Protection
→ Open position
→ Management
→ Close intent
→ Close fill
→ Position-zero confirmation
→ Reconciliation
→ Final outcome
```

Para cada transição, identificar:

- arquivo;
- função;
- entrada;
- saída;
- persistência;
- autoridade;
- timeout;
- retry;
- comportamento após restart;
- possível estado órfão.

---

# 5. Autoridade de decisão

Rastrear a direção desde o motor central até a ordem.

Responder:

- quem cria `LONG`, `SHORT` e `NO_TRADE`;
- quem pode alterar a direção depois;
- quem define `analysisStage`;
- quem transforma observação em ação;
- shadow pode promover `NO_TRADE`?
- Radar pode reutilizar direção anterior?
- Manual, Autoscan e Sinais Automáticos usam a mesma autoridade?
- existe fallback visual ou operacional que inventa direção?
- direção e score são imutáveis depois do snapshot?

Criar uma tabela:

```text
audit/automatic_bot_end_to_end_2026-08-06/DECISION_AUTHORITY_MATRIX.csv
```

Colunas mínimas:

```text
surface
module
file
function
inputDirection
outputDirection
canOverride
operationalAuthority
persistence
failureMode
evidence
```

---

# 6. Descoberta, frequência e atraso

Medir ou estimar com código instrumentado de laboratório:

```text
market_event_at
candidate_detected_at
analysis_started_at
analysis_finished_at
contract_locked_at
execution_queued_at
preflight_started_at
preflight_finished_at
order_sent_at
entry_ack_at
entry_fill_confirmed_at
stop_sent_at
stop_confirmed_at
```

Calcular:

- p50;
- p95;
- p99;
- máximo;
- timeout;
- rejeições por expiração.

Separar latência de:

- polling;
- espera do Scheduler;
- download de candles;
- análise;
- espera por todos os finalistas;
- locks;
- consultas ao banco;
- consultas à exchange;
- ticker/book duplicados;
- criação de ordem;
- confirmação de fill;
- proteção.

Responder:

- o scanner espera todos os finalistas antes de executar o primeiro contrato válido?
- ativos fora do Radar dependem de ciclos lentos?
- 1m/5m aceleram apenas ativos já conhecidos?
- capacity lock pode consumir a validade do sinal?
- feed e executor usam a mesma validade temporal?
- o preço já percorreu parte significativa do alvo antes da ordem?

Não recomendar reduzir filtros sem medir a causa real da latência.

---

# 7. Contrato executável

Localizar o objeto usado para transferir análise para execução.

Verificar se exige:

- mercado;
- exchange;
- usuário/conta;
- símbolo canônico;
- direção;
- estágio executável;
- score técnico válido;
- blockers vazios;
- candle fechado;
- freshness;
- entrada;
- faixa de entrada;
- stop;
- TP1;
- TP2/TP3/runner;
- risco/retorno líquido;
- hash/versionamento;
- origem da decisão.

Falhar a auditoria se:

- score ausente ganhar valor alto;
- entrada/stop/TP forem recalculados silenciosamente por outra camada;
- contrato antigo puder ser reutilizado;
- direção puder mudar sem novo snapshot;
- Spot/Futures não estiverem isolados;
- uma conta puder utilizar contrato de outra.

Criar fixtures com contratos:

- completo e válido;
- sem score;
- score em campo alternativo;
- sem stop;
- stop do lado errado;
- TP do lado errado;
- expirado;
- preço fora da zona;
- TP1 já atingido;
- candle aberto;
- mercado errado;
- conta errada;
- shadow divergente;
- Radar com direção anterior.

---

# 8. Identidade e isolamento

Construir a chave canônica esperada:

```text
userId ou exchangeAccountId
+ executionScope
+ exchange
+ marketType
+ symbol
+ direction
+ mode
+ executionId
```

Auditar:

- índices Mongo;
- queries;
- upserts;
- cooldowns;
- locks em memória;
- capacity lock;
- reentrada;
- posição já aberta;
- cancelamento de ordens;
- Radar;
- reconciliador;
- Risk Guard.

Testar simultaneamente:

- BTC Spot e BTC Futures;
- duas exchanges;
- dois usuários;
- duas contas da mesma exchange;
- Manual e Automático;
- paper e real;
- LONG e SHORT, quando hedge mode permitir.

Nenhuma operação pode bloquear, modificar ou cancelar a operação de outro escopo.

---

# 9. Score, confiança e sizing

Inventariar todos os campos usados como score ou confiança:

- `score`;
- `technicalScore`;
- `confidenceScore`;
- `finalScore`;
- scores de agentes;
- `reversalProbability`;
- `continuationProbability`;
- outros aliases.

Responder:

1. Qual campo libera execução?
2. Qual campo dimensiona posição?
3. Qual campo é salvo no trade?
4. Qual campo aparece na UI?
5. Ausência de campo falha fechado?
6. O score é ordinal ou calibrado como probabilidade?
7. Multiplicadores de score e perfil se acumulam?
8. O risco máximo real pode superar o configurado?

Calcular, por perfil, o multiplicador máximo possível de risco.

Não chamar score heurístico de probabilidade sem:

- reliability curve;
- Brier score ou métrica equivalente;
- calibração fora da amostra;
- amostra suficiente.

---

# 10. Lote, margem e alavancagem

Reproduzir o cálculo completo:

```text
saldo
→ risco percentual
→ risco em moeda
→ distância entrada-stop
→ quantidade por risco
→ multiplicadores
→ limite de margem
→ leverage
→ precisão
→ mínimo de ordem
→ quantidade enviada
```

Verificar:

- uso de saldo total versus disponível;
- margem isolada/cross;
- leverage efetivo;
- teto semelhante a Spot no caminho Futures;
- rounding;
- minimum notional;
- quantidade após fill parcial;
- redução dinâmica por saldo;
- risco após slippage;
- risco depois de add-on;
- risco agregado do portfólio.

Criar tabela com pelo menos:

- saldo baixo;
- saldo alto;
- stop curto;
- stop amplo;
- leverage 1x, 3x, 5x, 10x e 20x;
- perfis Conservador, Moderado, Agressivo e Sniper;
- score baixo, médio, alto e ausente;
- FULL e SCOUT.

Mostrar risco esperado versus risco efetivo.

---

# 11. Entrada e persistência

Auditar a ordem exata dos eventos:

```text
validação
→ persistência de intent
→ envio da ordem
→ acknowledgment
→ fill
→ persistência do fill
→ proteção
```

Verificar especificamente se a market order pode ser enviada antes de existir um registro recuperável.

Falhar se existir janela onde:

```text
posição aberta na exchange
+ banco sem ExecutionIntent/Trade recuperável
+ stop ainda não enviado
```

A arquitetura segura deve permitir:

```text
SIGNAL_ACCEPTED
VALIDATING
ENTRY_SENDING
ENTRY_SENT
ENTRY_PARTIALLY_FILLED
ENTRY_FILLED
PROTECTION_PENDING
PROTECTED
```

Testes de caos obrigatórios:

- exchange aceita e Mongo falha;
- Mongo aceita e exchange rejeita;
- timeout depois de a exchange aceitar;
- resposta da exchange perdida;
- processo morre antes de salvar o orderId;
- restart durante `ENTRY_SENT`;
- fill parcial;
- evento duplicado;
- retry com mesmo `clientOrderId`;
- retry com novo `clientOrderId`.

Comprovar idempotência e recuperação.

---

# 12. Preço real de entrada

Verificar a origem de:

- `entryPrice`;
- `actualEntryPrice`;
- preço médio;
- filled amount;
- fees;
- cost.

A market order não pode usar somente o ticker anterior como preço real.

Preferências de evidência:

```text
order.average
cost / filled
fills agregados
user-data stream
consulta posterior da ordem
```

Testar:

- slippage favorável;
- slippage adverso;
- fill em vários níveis;
- fill parcial;
- taxa em ativo base;
- taxa em quote;
- ordem com `price=null`.

Verificar impacto em:

- R;
- stop;
- TP;
- PnL;
- MFE;
- MAE;
- add-on.

---

# 13. Stop loss

Mapear como o stop é calculado:

- estrutura;
- ATR;
- invalidação;
- regime;
- limites mínimos e máximos;
- stop fornecido pelo contrato;
- arredondamento;
- MARK_PRICE versus LAST_PRICE.

Depois auditar a proteção física.

Uma proteção só pode ser declarada válida quando confirma:

```text
exchangeAccountId
exchange
marketType
symbol
positionSide/direction
order type
trigger price
covered quantity ou closePosition
reduceOnly
workingType
order status
ownership/clientOrderId
```

## 13.1 Stop existente

Testar:

- stop manual no mesmo símbolo;
- stop antigo do bot;
- stop no preço errado;
- stop cobrindo metade da posição;
- stop de outra conta;
- stop de Spot versus Futures;
- stop do lado oposto;
- stop cancelado;
- stop pending.

Encontrar “qualquer stop” não é prova de proteção correta.

## 13.2 Substituição do stop

Reproduzir o fluxo de mover stop.

Falhar se o bot:

1. cancela o stop antigo;
2. tenta criar o novo;
3. falha;
4. deixa a posição sem proteção.

Testar create-confirm-cancel quando suportado.

Quando coexistência não for possível, exigir:

- estado explícito de substituição;
- rollback comprovado;
- consulta da proteção antiga;
- emergency close se a posição ficar desprotegida;
- alerta operacional.

Nunca aceitar log “stop anterior mantido” sem consulta que prove isso.

---

# 14. Take profits e runner

Mapear:

- TP1;
- TP2;
- TP3;
- pesos;
- quantidades;
- arredondamento;
- residual;
- runner;
- `reduceOnly`;
- trigger price;
- MARK_PRICE/LAST_PRICE.

Responder:

- pesos somam 1?
- residual é runner explícito ou sobra acidental?
- falha de TP individual altera o estado da entrada?
- TP parcial é representado no banco?
- TP cobre quantidade maior que a posição?
- após parcial, as ordens são reajustadas?
- após add-on, stop e TPs cobrem a nova quantidade?

Criar `ProtectionManifest` de auditoria:

```json
{
  "positionAmount": 0,
  "stopCoveredAmount": 0,
  "stopOrderIds": [],
  "tpCoveredAmount": 0,
  "tpOrderIds": [],
  "runnerAmount": 0,
  "coveragePct": 0,
  "verifiedAt": "",
  "verificationSource": ""
}
```

O estado `PROTECTED` deve significar stop confirmado para 100% da posição. Cobertura parcial de TP deve ser explícita e não confundida com proteção total.

---

# 15. Trade Monitor e gestão

Inventariar todas as ações:

```text
MOVE_STOP
REDUCE_POSITION
CLOSE_TRADE
EXPAND_TARGETS
ADD_TO_POSITION
NO_ACTION
```

Para cada ação, documentar:

- gatilho;
- fonte de dados;
- candle aberto/fechado;
- score;
- cooldown;
- ordem física;
- confirmação;
- persistência;
- rollback;
- comportamento após erro.

Verificar duplicidades ou conflitos entre:

- `breakevenAtR` do perfil;
- proteção hardcoded;
- trailing ATR;
- trailing estrutural;
- Chandelier;
- hard invalidation;
- regras de parcial;
- expansão de TP;
- add-on.

Hard invalidation não deve ser bloqueada por cooldown genérico.

Scores chamados `probability` devem ser reclassificados como scores se não forem calibrados.

---

# 16. Fechamento real

Auditar a máquina de fechamento.

A sequência segura esperada é:

```text
CLOSE_REQUESTED
→ CLOSING
→ CLOSE_PARTIALLY_FILLED, quando aplicável
→ POSITION_ZERO_CONFIRMED
→ CLOSED_CONFIRMED
```

Falhar se o banco for marcado `CLOSED` imediatamente após enviar uma market reduce-only, sem confirmar:

- filled amount;
- quantidade residual;
- posição zero;
- lado correto;
- conta correta.

Testes obrigatórios:

- close completo;
- close parcial;
- timeout depois de aceita;
- resposta perdida;
- posição já zero;
- posição maior que a quantidade do banco;
- posição menor que a quantidade do banco;
- hedge mode;
- `modify_sl_tp_auto=false` em trade REAL;
- adapter paper usado em modo REAL;
- restart durante `CLOSING`.

Em trade REAL, proibir fechamento puramente virtual e proibir PnL confiável sem confirmação física.

---

# 17. Cancelamento e propriedade das ordens

Localizar todos os usos de:

- `cancelAllOrders(symbol)`;
- cancelamento por orderId;
- cancelamento por clientOrderId;
- cancelamento de stop;
- cancelamento de TP.

Testar com:

- ordens manuais no mesmo símbolo;
- outro bot;
- outra estratégia;
- outro usuário/conta;
- Spot e Futures;
- LONG e SHORT em hedge mode.

O bot só pode cancelar ordens que pertencem ao trade, salvo emergency procedure explicitamente documentado e autorizado.

---

# 18. Add-on

Auditar:

- elegibilidade;
- número de camadas;
- budget de risco;
- quantidade;
- preço médio;
- stop após adição;
- TPs após adição;
- rollback;
- estados do schema;
- enum de `orderState`;
- persistência após falha.

Testar:

1. add-on fill completo e proteção completa;
2. add-on fill parcial;
3. stop não realinhado;
4. TP não realinhado;
5. rollback parcial;
6. save do Mongo falha;
7. estado não existe na enum;
8. processo reinicia após o fill;
9. quantidade da exchange difere do banco.

Não aceitar sucesso quando a exposição aumentou e a nova proteção não foi confirmada.

---

# 19. Risk Guard

Auditar:

- perda diária;
- perda semanal;
- perdas consecutivas;
- trades por dia;
- margem por operação;
- horários bloqueados;
- estados por usuário e conta;
- recuperação após restart;
- fonte do PnL;
- horário atribuído à perda.

Verificar se usa:

- `openedAt`;
- `timestamp`;
- `closedAt`;
- data da confirmação da exchange.

Testar:

- restart após duas perdas;
- duas contas;
- PnL negativo confirmado tarde;
- trade aberto ontem e fechado hoje;
- fechamento virtual não confirmado;
- PnL estimado versus realizado;
- timezone UTC versus local.

O Risk Guard não pode considerar lucro ou perda confiável antes da confirmação física.

---

# 20. Reconciliador

Auditar o loop de reconciliação para:

- posição sem Trade;
- Trade sem posição;
- stop ausente;
- stop errado;
- TP ausente;
- TP errado;
- quantidade divergente;
- ordem desconhecida;
- intent incompleto;
- trade em `ENTRY_SENT`;
- trade em `PROTECTION_PENDING`;
- trade em `CLOSING`;
- add-on incompleto.

Testar a variável `expectedTargets` e todos os seus caminhos de escopo.

A reconciliação deve ser:

- idempotente;
- por conta;
- por exchange;
- por mercado;
- por símbolo;
- segura para retry;
- capaz de recuperar após restart;
- incapaz de cancelar ordens alheias.

Criar uma tabela de decisão:

```text
exchange state
+ database state
+ orders state
→ action
→ resulting state
```

---

# 21. REST, streams e consistência distribuída

Se existir user-data stream, websocket ou listener de ordens, auditar:

- reconexão;
- sequência de eventos;
- eventos duplicados;
- eventos fora de ordem;
- gap de eventos;
- REST contradizendo stream;
- clock skew;
- timestamp da exchange;
- deduplicação;
- persistência antes do acknowledgment.

Criar cenários:

- stream diz filled e REST diz open;
- REST diz closed e stream atrasado;
- evento duplicado;
- fill anterior chega depois do cancelamento;
- processo offline durante fill;
- reconexão sem replay de eventos.

Definir qual fonte é autoridade em cada estado e como a divergência é resolvida.

---

# 22. Slippage, spread, book e OBI

Auditar:

- spread por ticker;
- spread por order book;
- consultas duplicadas;
- tolerância fixa;
- regex de ativos;
- profundidade usada;
- quantidade da própria ordem;
- OBI;
- spoofing;
- distância dos níveis;
- notional.

Calcular para o lote real:

```text
bestBid
bestAsk
midPrice
weightedAverageExecutablePrice
depthConsumedPct
estimatedEntrySlippage
estimatedExitSlippage
remainingRRNet
```

O OBI simples não pode ser tratado como proteção comprovada sem teste de persistência e relação com slippage/outcome.

Comparar o RR bruto com o RR depois de:

- taxa;
- spread;
- slippage;
- funding;
- parcial;
- arredondamento.

---

# 23. Segurança das configurações

Auditar settings como:

- ativação do bot;
- REAL/PAPER;
- exchange ativa;
- `modify_sl_tp_auto`;
- `autoManage`;
- permissões de usuário/admin;
- chaves de API;
- whitelist;
- leverage;
- risk profile.

Verificar se execução real falha fechado quando:

- setting ausente;
- setting inválido;
- adapter paper;
- API sem permissão;
- marketType não suportado;
- proteção física desativada;
- conta não identificada;
- banco indisponível.

Não imprimir segredos nos relatórios ou logs.

---

# 24. Testes estáticos e dinâmicos

## 24.1 Estáticos

Executar:

- sintaxe;
- lint, se configurado;
- type checking, se existir;
- busca por estados não pertencentes às enums;
- busca por fallbacks permissivos;
- busca por `catch` que retorna sucesso;
- busca por cancelamento amplo;
- busca por queries somente por símbolo;
- busca por default de score;
- busca por PnL estimado marcado confiável;
- busca por atualizações de banco antes da exchange.

## 24.2 Unidade

Criar testes focados para cada achado P0/P1.

## 24.3 Integração

Usar:

- fake exchange determinística;
- Mongo isolado ou in-memory equivalente compatível;
- relógio controlado;
- injeção de falhas;
- fixtures por conta/mercado.

## 24.4 Caos

Injetar falha em cada fronteira:

```text
before DB write
after DB write
before exchange call
after exchange accepts
before response arrives
after response arrives
before state transition
after state transition
before protection
after protection
before close confirmation
after close order
```

## 24.5 Restart

Persistir estado, reiniciar serviço e comprovar recuperação em todos os estados intermediários.

---

# 25. Cenários mínimos obrigatórios

Executar no mínimo:

1. sinal completo e entrada protegida;
2. score ausente;
3. sinal expirado;
4. preço fora da zona;
5. Spot entregue ao executor Futures;
6. Radar Spot/Futures simultâneos;
7. duas contas no mesmo símbolo;
8. ordem aceita e banco falha;
9. timeout depois de entry aceita;
10. fill parcial;
11. stop manual existente;
12. stop antigo no preço errado;
13. substituição do stop falha;
14. TP1 falha;
15. TP2 falha;
16. runner residual;
17. close parcial;
18. close timeout;
19. close virtual em REAL;
20. add-on com falha de stop;
21. add-on com falha de TP;
22. add-on com enum inválida;
23. restart durante entrada;
24. restart durante proteção;
25. restart durante fechamento;
26. eventos duplicados;
27. REST versus stream divergentes;
28. ordens manuais no mesmo símbolo;
29. Risk Guard após restart;
30. cancelamento limitado à propriedade.

Cada cenário deve registrar:

```text
initial state
action
injected failure
expected state
actual state
exchange state
database state
orders state
pass/fail
evidence
```

---

# 26. Classificação dos achados

Usar severidade:

## P0 — dinheiro real / lançamento bloqueado

Falha que pode:

- deixar posição sem stop;
- criar posição órfã;
- fechar apenas no banco;
- duplicar ordem;
- operar mercado/conta errada;
- cancelar ordens alheias;
- exceder risco materialmente;
- perder capacidade de recuperação;
- registrar PnL falso como confiável.

## P1 — material

Pode causar perda relevante, atraso, cobertura parcial, sizing incorreto, monitoramento tardio ou estado divergente, mas possui mitigação operacional.

## P2 — qualidade

Manutenibilidade, observabilidade, nomenclatura, UX técnica ou inconsistência de menor impacto.

## P3 — melhoria

Otimização sem falha comprovada.

Para cada achado registrar:

```text
id
severity
status
claim
fact/inference/hypothesis
files
functions
reproduction
expected
actual
impact
probability
blast radius
existing mitigation
recommended remediation
required tests
```

Status permitidos:

```text
CONFIRMED
PARTIALLY_CONFIRMED
FALSE_POSITIVE
INCONCLUSIVE
NOT_APPLICABLE
```

---

# 27. Entregáveis

Criar:

```text
audit/automatic_bot_end_to_end_2026-08-06/
```

Arquivos obrigatórios:

```text
SOURCE_MANIFEST.json
EXECUTION_FLOW.md
ARCHITECTURE_MAP.md
DECISION_AUTHORITY_MATRIX.csv
IDENTITY_SCOPE_MATRIX.csv
STATE_MACHINE.md
PROTECTION_ANALYSIS.md
RISK_AND_SIZING_ANALYSIS.md
LATENCY_ANALYSIS.md
CHAOS_TEST_MATRIX.csv
TEST_RESULTS.md
FINDINGS.md
findings.json
REMEDIATION_PLAN.md
FINAL_VERDICT.md
KNOWN_LIMITATIONS.md
```

Opcionalmente:

```text
fixtures/
tests/
scripts/
logs/
```

Não incluir credenciais, chaves, dados pessoais ou respostas privadas da exchange.

---

# 28. Formato do relatório final

O `FINAL_VERDICT.md` deve conter:

## Resumo executivo

- fonte auditada;
- escopo executado;
- testes executados;
- limitações;
- quantidade por severidade;
- decisão de lançamento.

## Como o bot funciona

Explicar em linguagem clara:

- como encontra;
- como decide;
- como entra;
- como define stop;
- como define TPs;
- como gerencia;
- como fecha;
- como reconcilia.

## Invariantes

Declarar PASS/FAIL para:

```text
nenhuma posição sem registro recuperável
nenhuma posição real sem stop confirmado
nenhuma posição fechada no banco antes de posição zero
nenhuma ordem duplicada em retry
nenhum cancelamento de ordem alheia
nenhuma colisão Spot/Futures/conta
nenhum score ausente tratado como confiança alta
nenhum PnL não confirmado tratado como confiável
```

## Bloqueadores

Listar P0 em ordem de risco.

## Melhorias

Separar:

- segurança;
- consistência;
- velocidade;
- execução;
- captura de lucro;
- observabilidade.

Não prometer lucro.

---

# 29. Ordem de remediação recomendada

A auditoria deve propor, sem implementar em produção:

## Fase 0 — fail-closed

- score ausente;
- modo REAL versus paper;
- proteção física obrigatória;
- shadow sem autoridade;
- identidade composta.

## Fase 1 — máquina de estados

- ExecutionIntent antes da ordem;
- idempotência;
- recovery;
- fill confirmado;
- close confirmado.

## Fase 2 — proteção

- stop exato;
- substituição segura;
- ProtectionManifest;
- TP/runner explícitos;
- ownership de ordens.

## Fase 3 — add-on e Risk Guard

- add-on transacional;
- rollback;
- recovery por conta;
- PnL confirmado.

## Fase 4 — observabilidade e latência

- spans;
- p50/p95/p99;
- shortlist event-driven;
- preflight paralelo;
- user-data stream.

## Fase 5 — gestão de lucro

Somente depois da integridade operacional:

- breakeven único;
- parcial;
- runner;
- trailing ATR;
- trailing estrutural;
- hard invalidation;
- comparação sem add-on versus add-on.

Validar em replay, walk-forward, paper e shadow.

---

# 30. Critérios do veredito

Usar apenas um:

```text
AUTOMATIC_BOT_AUDIT_PASSED
AUTOMATIC_BOT_AUDIT_PARTIALLY_PASSED
AUTOMATIC_BOT_AUDIT_FAILED
AUTOMATIC_BOT_AUDIT_INCONCLUSIVE
```

## PASSED

Só permitido se:

- todos os cenários P0 passarem;
- entrada possuir intent recuperável;
- stop for confirmado e substituído com segurança;
- fechamento exigir posição zero;
- retries forem idempotentes;
- Spot/Futures/contas estiverem isolados;
- Risk Guard recuperar estado;
- cancelamento respeitar ownership;
- build e testes limpos;
- fake exchange e Mongo isolado passarem;
- paper/shadow não mostrarem desync durante janela suficiente.

## PARTIALLY_PASSED

Sem P0 confirmado, mas com lacunas materiais, testes incompletos ou P1 relevantes.

## FAILED

Qualquer P0 confirmado ou invariante crítico falho.

## INCONCLUSIVE

Infraestrutura, dependências ou falta de acesso impedem comprovação suficiente.

Falha de GitHub Actions antes do primeiro step não conta como teste do código. Registrar como infraestrutura indisponível.

---

# 31. Regras finais

1. Não copie o PR #21 como conclusão.
2. Use-o apenas como lista de hipóteses.
3. Reproduza cada achado.
4. Refute falsos positivos publicamente.
5. Não confunda teste unitário com segurança de produção.
6. Não confunda backtest com teste de execução.
7. Não confunda log com confirmação da exchange.
8. Não confunda ordem enviada com fill.
9. Não confunda fill com posição protegida.
10. Não confunda close enviado com posição zerada.
11. Não confunda score com probabilidade.
12. Não confunda mais sinais com mais lucro.
13. Não altere thresholds para melhorar resultados.
14. Não envie ordens reais.
15. Não use credenciais reais.
16. Não faça merge automático.
17. Seja explícito sobre tudo que não foi testado.
18. Prefira resultado parcial honesto a conclusão inventada.

Ao concluir, abrir PR draft e apresentar:

- commit auditado;
- arquivos adicionados;
- testes executados;
- P0/P1/P2/P3;
- falsos positivos;
- limitações;
- veredito;
- ordem de remediação;
- itens que exigem revisão humana.
