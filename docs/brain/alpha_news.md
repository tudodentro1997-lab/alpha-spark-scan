# Alpha News

Nota do modulo Alpha News / noticias do Alpha Spark Scan.

## Objetivo

Entregar noticias cripto rastreaveis, com fontes, data, impacto, confianca e contexto, sem transformar manchete isolada em recomendacao direta de trade.

## Arquivos principais

- `backend/src/services/newsService.js`
- `backend/src/models/News.js`
- `src/lib/news-api.ts`
- `src/components/NewsMonitor.tsx`
- `src/pages/Index.tsx`

## Regras

- Mostrar fonte e link sempre que possivel.
- Diferenciar noticia real, mock, traduzida e resumida.
- Nao sugerir LONG/SHORT diretamente por palavra-chave de noticia.
- Alertas de noticia devem orientar contexto/cautela, nao ordem operacional.
- Se fonte gratuita falhar, registrar warning e continuar com fallback seguro.
- Nao inventar dado quando fonte/API falhar.

## Fontes gratuitas atuais

- CryptoCompare
- CoinDesk
- CoinTelegraph
- The Block
- Decrypt
- Bitcoin Magazine
- CryptoSlate
- Bitcoin.com News
- Binance Blog
- Coinbase Blog
- Kraken Blog

## Estado atual conhecido

- A aba foi renomeada de `NOTICIAS` para `ALPHA NEWS`.
- O backend normaliza noticias com URL canonica, fonte, tier, data publicada/coletada, ativos relacionados, confianca e flags de risco.
- O modelo `News` permite persistencia opcional no Mongo quando conectado.
- O resumo PT-BR atual e conservador/extrativo, sem API paga.

## Melhorias futuras

- Cluster semantico para confirmar a mesma noticia em multiplas fontes.
- Traducao/summary com API paga quando houver retorno financeiro.
- Preferencias de noticia por usuario.
- Alertas push por impacto/fonte/ativo.

## Registro de alteracoes do modulo

### 2026-06-10 - Noticias viraram Alpha News com fontes ampliadas

Arquivos:
- `backend/src/services/newsService.js`
- `backend/src/models/News.js`
- `src/lib/news-api.ts`
- `src/components/NewsMonitor.tsx`
- `src/pages/Index.tsx`

Resumo:
- Aba renomeada para Alpha News.
- Adicionadas novas fontes gratuitas.
- Adicionados campos de rastreabilidade e confianca.
- Alertas passaram a usar cautela/contexto em vez de direcao operacional LONG/SHORT.

Validacao:
- `node --check backend/src/services/newsService.js`
- `node --check backend/src/models/News.js`
- `npx.cmd tsc --noEmit`
- `npm.cmd run build`

Links:
- [[arquitetura_atual]]
- [[changelog]]
- [[seguranca]]
