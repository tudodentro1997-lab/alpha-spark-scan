# PROMPT — ANDROS WHALE RADAR

## Objetivo

Implemente no Andros um módulo profissional de monitoramento de grandes posições de derivativos, chamado **Andros Whale Radar**, com foco inicial em posições públicas da Hyperliquid e integração com os dados já existentes de liquidez, Open Interest, Funding Rate e análise técnica do Andros.

O recurso NÃO deve tratar uma posição de baleia isoladamente como sinal de compra ou venda. Ele deve funcionar como um fator de contexto de mercado, risco, squeeze e possível pré-movimento.

A implementação deve reutilizar ao máximo a arquitetura atual do projeto e evitar duplicação de lógica, requisições desnecessárias ou criação de um segundo motor de análise paralelo.

---

# 1. REGRAS OBRIGATÓRIAS

1. Antes de implementar, audite o projeto e identifique:
   - como `server/routes/market.js` organiza rotas de mercado;
   - como `server/services/DerivativesService.js` normaliza Funding Rate e Open Interest;
   - como `src/components/LiquidityMap.tsx` consome mapa de liquidações;
   - como o WebSocket interno do Andros funciona;
   - como os dados são armazenados no MongoDB;
   - como o Overview e o Nexus Radar recebem alertas/eventos.

2. NÃO criar dados falsos apresentados como reais.

3. Sempre marcar a origem de cada dado:
   - `hyperliquid`
   - `coinglass`
   - `hyblock`
   - `exchange`
   - `andros_estimate`

4. Qualquer estimativa deve ter explicitamente:

```js
isReal: false
```

5. Dados obtidos diretamente de uma fonte real devem ter:

```js
isReal: true
```

6. Nenhuma posição de baleia deve ser convertida automaticamente em LONG ou SHORT recomendado.

7. Não adicionar dependências pagas obrigatórias para o funcionamento inicial.

8. Minimizar requisições externas usando:
   - cache;
   - WebSocket quando possível;
   - deduplicação;
   - polling inteligente como fallback.

---

# 2. NOME DO MÓDULO

Nome de produto:

**Andros Whale Radar**

Identificador interno recomendado:

```text
whale-radar
```

O recurso deve ser integrado principalmente ao **Nexus Radar**, com alertas críticos também podendo aparecer no **Overview**.

---

# 3. PRIMEIRA FONTE — HYPERLIQUID

Utilizar a API pública oficial da Hyperliquid para consultar posições públicas de endereços conhecidos.

Criar um serviço semelhante a:

```text
server/services/WhaleRadarService.js
```

Responsabilidades:

- consultar estado de uma carteira;
- detectar posições perpétuas abertas;
- normalizar posição;
- calcular valor nocional;
- calcular distância para liquidação;
- detectar alteração relevante da posição;
- detectar abertura;
- aumento;
- redução;
- fechamento;
- inversão LONG/SHORT;
- armazenar histórico;
- gerar alertas.

Estrutura normalizada sugerida:

```ts
interface WhalePosition {
  wallet: string;
  walletAlias?: string;
  exchange: 'hyperliquid';
  symbol: string;
  side: 'LONG' | 'SHORT';

  sizeCoin: number;
  positionValueUsd: number;
  leverage: number | null;

  entryPrice: number;
  markPrice: number;
  liquidationPrice: number | null;

  liquidationDistancePct: number | null;
  unrealizedPnlUsd: number | null;
  marginUsedUsd: number | null;

  openedAt?: number;
  detectedAt: number;
  updatedAt: number;

  source: 'hyperliquid';
  isReal: true;
}
```

---

# 4. WATCHLIST DE BALEIAS

Criar uma coleção/configuração persistente de carteiras monitoradas.

Exemplo conceitual:

```js
{
  address: '0x...',
  alias: 'Whale 001',
  enabled: true,
  tags: ['btc', 'high-leverage'],
  createdAt: Date.now()
}
```

Preferência:

```text
backend/src/models/WhaleWallet.js
```

ou seguindo exatamente o padrão de models já utilizado pelo projeto.

A watchlist deve permitir no futuro:

- adicionar carteira;
- remover carteira;
- desativar carteira;
- criar alias;
- definir tags;
- definir prioridade.

Na primeira implementação não é necessário criar um painel administrativo completo se isso aumentar muito o escopo. Pode existir seed/configuração inicial e API preparada para futura administração.

---

# 5. DESCOBERTA DE EVENTOS

O sistema deve comparar o snapshot anterior da carteira com o snapshot atual.

Detectar:

### NEW_POSITION
Nova posição relevante apareceu.

### INCREASE_POSITION
Posição existente aumentou significativamente.

### DECREASE_POSITION
Posição foi parcialmente reduzida.

### CLOSE_POSITION
Posição foi encerrada.

### FLIP_POSITION
Mudança de LONG para SHORT ou SHORT para LONG.

### LIQUIDATION_RISK
Preço se aproximou de forma relevante da liquidação.

### WHALE_LIQUIDATED
Quando houver evidência suficiente de liquidação da posição.

Não confundir fechamento manual com liquidação.

---

# 6. CLASSIFICAÇÃO POR TAMANHO

Criar classificação configurável, sem hardcode espalhado pela aplicação.

Valor inicial sugerido:

```js
const WHALE_THRESHOLDS = {
  whale: 5_000_000,
  largeWhale: 20_000_000,
  extreme: 50_000_000,
  critical: 100_000_000,
};
```

Apresentação:

```text
>= US$ 5M    BALEIA
>= US$ 20M   GRANDE BALEIA
>= US$ 50M   EXTREMA
>= US$ 100M  CRÍTICA
```

Os valores devem poder ser alterados posteriormente via configuração.

---

# 7. DISTÂNCIA DA LIQUIDAÇÃO

Calcular:

```text
abs(liquidationPrice - markPrice) / markPrice * 100
```

Classificação inicial sugerida:

```text
> 10%      NORMAL
5–10%      ATENÇÃO
2–5%       ALTO RISCO
1–2%       MUITO ALTO
< 1%       CRÍTICO
```

Não assumir que toda posição próxima da liquidação será liquidada.

---

# 8. CRUZAMENTO COM DADOS EXISTENTES DO ANDROS

Criar um enriquecimento do evento de baleia utilizando dados que o Andros já possui.

Para cada evento relevante, tentar obter:

- preço atual;
- Funding Rate;
- Open Interest;
- direção/tendência do OI, se disponível;
- Long/Short Ratio, se real e disponível;
- mapa de liquidações;
- principais pools de liquidação próximos;
- suporte/resistência;
- tendência técnica;
- volatilidade/ATR;
- volume;
- sinais recentes do Nexus Radar;
- sinal automático recente para o mesmo ativo, se houver.

IMPORTANTE:

Não duplicar requisições caso essas informações já estejam em cache.

Criar uma função central, por exemplo:

```js
enrichWhaleEvent(event, marketContext)
```

---

# 9. WHALE PRESSURE SCORE

Criar um score de contexto chamado:

**Whale Pressure Score**

Escala:

```text
0–100
```

Esse score NÃO é probabilidade de acerto de trade.

Ele mede a relevância/pressão potencial do evento sobre o mercado.

Considerar:

- tamanho nocional;
- alavancagem;
- distância da liquidação;
- concentração de liquidações próximas;
- Open Interest;
- variação recente do OI;
- funding;
- posição em relação a suporte/resistência;
- proximidade de rompimento;
- volatilidade;
- quantidade de baleias expostas na mesma direção.

Estrutura sugerida:

```js
{
  score: 82,
  level: 'VERY_HIGH',
  drivers: [
    'posição acima de US$ 100M',
    'liquidação a 1.2%',
    'grande cluster de shorts acima',
    'OI elevado'
  ]
}
```

NÃO escrever frases como:

```text
82% de chance do BTC subir
```

A menos que exista um modelo estatístico/backtest específico que prove isso.

---

# 10. SQUEEZE CONTEXT

Criar análise contextual independente para:

```text
SHORT_SQUEEZE_PRESSURE
LONG_SQUEEZE_PRESSURE
NEUTRAL
```

Exemplo:

```js
{
  type: 'SHORT_SQUEEZE_PRESSURE',
  score: 84,
  zoneStart: 64420,
  zoneEnd: 64650,
  estimatedLiquidationsUsd: 620000000,
  whaleLiquidationInsideZone: true
}
```

Só calcular `estimatedLiquidationsUsd` a partir de fonte real quando disponível.

Se for estimativa do Andros:

```js
{
  isReal: false,
  source: 'andros_estimate'
}
```

---

# 11. API

Criar endpoints seguindo o padrão atual do backend.

Sugestão:

```text
GET /api/whales
GET /api/whales/positions
GET /api/whales/events
GET /api/whales/events/:symbol
GET /api/whales/summary/:symbol
```

Opcional/admin futuro:

```text
POST   /api/admin/whales/wallets
DELETE /api/admin/whales/wallets/:address
PATCH  /api/admin/whales/wallets/:address
```

As rotas públicas devem retornar apenas os dados necessários ao produto.

Não expor informações sensíveis de configuração do servidor.

---

# 12. CACHE

Criar cache inteligente.

Sugestão inicial:

```text
positions: 5–15 segundos
market context: 15–30 segundos
wallet metadata: 1 hora
historical events: MongoDB
```

Ajustar após auditoria da infraestrutura atual.

O objetivo é evitar dezenas de chamadas idênticas por usuário.

O backend coleta uma vez e distribui o mesmo resultado para todos.

---

# 13. WEBSOCKET

Integrar ao WebSocket interno do Andros.

Eventos sugeridos:

```text
whale:new-position
whale:position-increased
whale:position-decreased
whale:position-closed
whale:liquidation-risk
whale:critical-event
```

Payload resumido:

```js
{
  eventId,
  symbol,
  side,
  positionValueUsd,
  leverage,
  entryPrice,
  markPrice,
  liquidationPrice,
  liquidationDistancePct,
  pressureScore,
  detectedAt
}
```

Evitar transmitir endereço completo da carteira para clientes caso não seja necessário.

---

# 14. PERSISTÊNCIA

Criar histórico no MongoDB.

Modelo sugerido:

```text
WhaleEvent
```

Campos:

```js
{
  eventId,
  wallet,
  walletAlias,
  exchange,
  symbol,
  eventType,
  side,
  sizeCoin,
  positionValueUsd,
  leverage,
  entryPrice,
  markPrice,
  liquidationPrice,
  liquidationDistancePct,
  unrealizedPnlUsd,
  pressureScore,
  pressureLevel,
  squeezeContext,
  source,
  isReal,
  detectedAt,
  createdAt
}
```

Criar índices adequados para:

```text
symbol
eventType
detectedAt
wallet
pressureScore
```

Evitar armazenar snapshots idênticos infinitamente.

Persistir eventos/mudanças relevantes, não todo polling.

---

# 15. DEDUPLICAÇÃO

É obrigatório impedir spam de alertas.

Criar fingerprint de evento, por exemplo:

```text
wallet + symbol + side + eventType + faixa_do_tamanho + faixa_da_liquidacao
```

Não gerar novo alerta a cada atualização de preço.

Novo alerta só quando houver mudança material, por exemplo:

- posição aumenta > 10%;
- posição reduz > 10%;
- muda de faixa de risco;
- liquidação entra em nova faixa crítica;
- pressure score muda significativamente;
- posição fecha;
- posição inverte.

---

# 16. FRONTEND — NEXUS RADAR

Adicionar seção/subfiltro:

```text
🐋 Baleias
```

Card sugerido:

```text
🚨 POSIÇÃO DE BALEIA DETECTADA

BTC/USDT
SHORT
US$ 136.4M

40x
Entrada: US$ 63,851
Atual: US$ 63,862
Liquidação: US$ 64,595

Distância da liquidação: 1.15%

Whale Pressure: 86/100
RISCO EXTREMO

[ Analisar impacto ]
```

O design deve seguir o padrão visual atual do Andros, profissional, clean e responsivo.

Não criar aparência de cassino ou feed sensacionalista.

---

# 17. OVERVIEW

Alertas críticos devem poder aparecer como card abaixo da carteira/área de oportunidades existente.

Mostrar apenas quando:

```text
positionValueUsd >= threshold configurado
OU
pressureScore >= 80
OU
liquidationDistancePct <= 2%
```

Exemplo:

```text
🐋 EVENTO DE BALEIA

SHORT BTC — US$ 136M — 40x
Liquidação a 1.15%
Pressão de squeeze elevada

[ Ver impacto no mercado ]
```

Não revelar informação irrelevante demais no card compacto.

---

# 18. TELA DE DETALHES

Ao clicar em "Analisar impacto", mostrar:

## Posição

- ativo;
- direção;
- valor nocional;
- tamanho em moedas;
- alavancagem;
- entrada;
- mark price;
- liquidação;
- distância percentual;
- PnL não realizado.

## Estrutura de mercado

- tendência;
- suporte;
- resistência;
- ATR;
- volume.

## Derivativos

- Funding Rate;
- Open Interest;
- mudança do OI;
- Long/Short Ratio se disponível.

## Liquidações

- principal cluster acima;
- principal cluster abaixo;
- distância;
- valor real/estimado;
- fonte.

## Nexus

Mostrar se o Nexus já havia identificado pré-movimento no mesmo ativo.

Exemplo:

```text
Radar Nexus detectou pressão compradora 47 minutos antes deste evento.
```

Somente mostrar quando houver correspondência real no histórico.

---

# 19. CORRELAÇÃO COM NEXUS

Criar função para procurar eventos Nexus recentes do mesmo ativo.

Janela inicial:

```text
últimas 6 horas
```

Resultado:

```js
{
  nexusMatch: true,
  detectedBeforeWhaleEvent: true,
  minutesBefore: 47,
  direction: 'LONG',
  score: 78
}
```

Essa função deve reutilizar os registros já existentes de Nexus, sem gerar novo sinal artificial.

---

# 20. CORRELAÇÃO COM SINAIS AUTOMÁTICOS

Também verificar se existe sinal automático recente para o mesmo ativo.

A interface deve deixar explícito que são sistemas diferentes:

```text
Nexus Radar = pré-movimento
Sinais Automáticos = sinal confirmado/mais validado
Whale Radar = fluxo/posicionamento de grandes contas
```

Nunca misturar os três scores como se fossem equivalentes.

---

# 21. NÃO INTERPRETAR BALEIA COMO ORÁCULO

Adicionar lógica e textos deixando explícito:

Uma baleia pode estar:

- hedgeando posição spot;
- arbitrando;
- protegendo exposição em outra exchange;
- operando carteira de terceiros;
- usando posição como parte de estratégia delta-neutral;
- simplesmente errada.

Portanto:

```text
Whale position ≠ trade signal
```

Ela é apenas uma informação contextual.

---

# 22. ALERTAS

Classificação inicial:

```text
INFO
WATCH
HIGH
CRITICAL
```

Sugestão:

### INFO
US$ 5–20M e distante da liquidação.

### WATCH
US$ 20–50M ou leverage elevado.

### HIGH
US$ 50M+ ou liquidação < 5%.

### CRITICAL
US$ 100M+ e/ou liquidação < 2% e pressureScore >= 80.

O algoritmo deve permitir múltiplos fatores, não apenas tamanho.

---

# 23. RATE LIMIT E RESILIÊNCIA

Implementar:

- timeout;
- retries com backoff;
- cache;
- circuit breaker simples se necessário;
- tratamento de HTTP 429;
- fallback para último snapshot válido;
- estado `stale` quando o dado estiver antigo.

Exemplo:

```js
{
  data,
  source: 'hyperliquid',
  isReal: true,
  stale: false,
  updatedAt
}
```

Nunca substituir silenciosamente dado indisponível por número inventado.

---

# 24. TESTES

Criar testes para:

1. normalização Hyperliquid;
2. cálculo do notional;
3. direção LONG/SHORT;
4. distância de liquidação;
5. classificação por tamanho;
6. classificação de risco;
7. deduplicação;
8. detecção NEW_POSITION;
9. INCREASE_POSITION;
10. DECREASE_POSITION;
11. CLOSE_POSITION;
12. FLIP_POSITION;
13. pressure score;
14. cache;
15. API;
16. fallback;
17. ausência de liquidationPrice;
18. valores nulos;
19. carteira sem posições;
20. resposta inválida da API.

---

# 25. SEGURANÇA

- Nunca expor API keys no frontend.
- Toda consulta externa deve ocorrer no backend quando exigir segredo.
- Sanitizar endereços recebidos por API admin.
- Validar formato da carteira.
- Criar limite de requisição nas rotas públicas se necessário.
- Não permitir que o frontend determine arbitrariamente URLs externas a consultar.

---

# 26. PERFORMANCE

O objetivo inicial é permitir monitorar dezenas ou centenas de carteiras sem multiplicar o custo por número de usuários.

Arquitetura desejada:

```text
Hyperliquid
     ↓
WhaleRadarService
     ↓
Cache / Estado atual
     ↓
Detector de mudanças
     ↓
WhaleEvent
     ↓
MongoDB + WebSocket
     ↓
Todos os usuários Andros
```

E NÃO:

```text
cada usuário → Hyperliquid
```

---

# 27. FASE 1

Implementar primeiro:

- Hyperliquid;
- watchlist;
- posições abertas;
- snapshot atual;
- detecção de alterações;
- MongoDB;
- API;
- WebSocket;
- card Nexus;
- card crítico no Overview;
- cruzamento com derivatives/liquidity existentes.

---

# 28. FASE 2 — NÃO IMPLEMENTAR AGORA SEM NECESSIDADE

Preparar arquitetura para futuro:

- descoberta automática de novas baleias;
- ingestão de fills globais;
- ranking de carteiras;
- histórico de performance da baleia;
- win rate aproximado;
- PnL histórico;
- cluster de carteiras;
- múltiplas exchanges;
- copy-trading contextual;
- push notifications;
- Telegram/Discord alerts.

Não aumentar o escopo da primeira implementação desnecessariamente.

---

# 29. DEFINIÇÃO DE PRONTO

A feature só está pronta quando:

1. posição real de carteira monitorada é obtida;
2. dados são normalizados;
3. alterações são detectadas;
4. eventos duplicados não são gerados;
5. dados são persistidos;
6. API retorna corretamente;
7. WebSocket envia mudanças;
8. Nexus exibe o evento;
9. Overview exibe evento crítico;
10. mapa de liquidação e derivativos existentes são reutilizados;
11. fonte real/estimada fica clara;
12. falha de provedor não derruba o backend;
13. nenhum dado fake é apresentado como real;
14. testes principais passam;
15. `npm run build` passa;
16. lint/test existentes não são quebrados.

---

# 30. ENTREGA DO AGENTE

Antes de alterar código, faça uma auditoria curta e apresente:

```text
A. arquivos que serão alterados
B. arquivos novos
C. fluxo atual relevante
D. risco de regressão
E. plano de implementação
```

Depois implemente em etapas.

Ao final, entregue:

```text
1. resumo do que foi implementado
2. arquivos alterados
3. endpoints criados
4. modelos criados
5. variáveis de ambiente necessárias
6. como testar
7. limitações atuais
8. próximos passos recomendados
```

Não apenas gerar mockup visual. O objetivo é deixar o **Andros Whale Radar funcional de ponta a ponta**, integrado ao backend real, dados de mercado, persistência, WebSocket e interface do Andros.
