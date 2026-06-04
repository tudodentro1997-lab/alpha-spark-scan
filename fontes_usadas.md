# Fontes Usadas e Fontes Necessarias - Aba Analise

## Fontes implementadas hoje

| Fonte | Onde aparece no codigo | Usada para | Status | Risco |
|---|---|---|---|---|
| CoinGecko Search | `backend/src/services/fundamentalService.js:36-40` | resolver coin id | Ativa | Pode escolher primeiro resultado errado quando simbolo e ambiguo |
| CoinGecko Coins Detail | `backend/src/services/fundamentalService.js:94-96` | market data, tickers, categorias, comunidade, dev data, links | Ativa | Dados podem estar incompletos/desatualizados |
| CoinGecko Market Chart | `backend/src/services/fundamentalService.js:77-80` | historico 7d do ativo/BTC/ETH | Ativa | Isto e dado de mercado, nao fundamento de longo prazo |
| DexScreener | `backend/src/services/fundamentalService.js:62-74` | pares DEX, liquidez, volume | Ativa | Busca por simbolo pode retornar par errado em microcaps |
| Binance Futures | `backend/src/services/fundamentalService.js:43-59` | OI e funding | Ativa | Dado de trading/derivativos, nao fundamento de hold |
| GoPlus Security | `backend/src/services/fundamentalService.js:145-165` | honeypot, taxas, mint, owner, cannot sell all | Parcial | Apenas redes mapeadas e tokens com contrato suportado |
| Gemini | `backend/src/services/fundamentalService.js:168-249` | equipe, vesting, conclusao | Ativa se configurado | Pode inferir errado; precisa source ledger e validador |

## Fontes citadas no produto, mas nao implementadas no fluxo da aba

| Fonte | Necessidade | Prioridade |
|---|---|---|
| CoinMarketCap | confirmacao cruzada de market data, rankings e links | Media |
| DefiLlama | TVL, receita, fees, protocolo ativo | Alta |
| Token Terminal | receita, fees, usuarios e fundamentos financeiros | Alta |
| Messari | perfil institucional, setor, investidores | Media |
| CryptoRank | rounds, investidores, unlocks, vesting | Alta |
| ICODrops | ICO/IDO, investidores e vesting historico | Alta |
| VestLab / DropsTab | proximos unlocks e pressao de venda | Critica |
| Dune Analytics | dashboards on-chain por protocolo | Media |
| LunarCrush / Santiment | social, sentimento, atividade on-chain | Media |
| GitHub API | commits, releases, repos, contribuidores reais | Alta |
| Etherscan/BscScan/Solscan/Arbiscan | contrato oficial, holders, transferencias, top wallets | Critica |
| CertiK/Hacken/PeckShield/SlowMist | auditoria e exploits | Alta |
| RugDoc/TokenSniffer | risco de scam/rug em pequenos tokens | Alta |
| GeckoTerminal/Dextools | liquidez DEX, pares, volume suspeito | Media |
| Binance/Bybit/OKX/Gate/MEXC Spot | listagens, liquidez CEX e mercado | Media |

## Fonte por secao da aba

| Secao | Fonte atual | Suficiente? | Comentario |
|---|---|---|---|
| Identificacao do projeto | CoinGecko | Parcial | Nao valida se link e oficial |
| Site/whitepaper | CoinGecko links | Parcial | Sem checagem de dominio oficial |
| Tokenomics basica | CoinGecko market_data | Parcial | Supply/FDV sim, alocacao nao |
| Vesting/unlocks | Gemini + heuristica por supply | Nao | Falta fonte real de unlock |
| Contrato/seguranca | GoPlus | Parcial | Bom para EVM, incompleto para multi-chain |
| Liquidez DEX | DexScreener | Parcial | Falta profundidade, concentracao e validacao de par |
| CEX listings | CoinGecko tickers | Parcial | Bom resumo, mas sem profundidade de book |
| Comunidade | CoinGecko community_data | Fraco | Nao mede engajamento real |
| Equipe | Gemini/fallback | Fraco | Nao valida fonte oficial/LinkedIn |
| Desenvolvimento | CoinGecko developer_data | Parcial | Falta GitHub API direta |
| On-chain/holders | Nulo | Nao | Campos existem mas nao sao preenchidos |
| Hold ate 2027 | Gemini/fallback | Fraco | Falta motor de tese e risco |

## Regra recomendada

Cada campo exibido na aba deve trazer:

```json
{
  "value": "...",
  "source": "coingecko|dexscreener|goplus|github|explorer|ai|heuristic",
  "confidence": "confirmed|estimated|unknown",
  "updatedAt": "ISO_DATE",
  "warning": "texto opcional"
}
```

Sem isso, a aba continua misturando dado real, heuristica e IA como se tudo tivesse o mesmo peso.
