# Andros IA - Classes de Ativos

Cada tipo de ativo se move de forma diferente.

Por isso o Andros IA separa a memoria estatistica por `assetClass`.

## Classes iniciais

- `crypto_btc`
- `crypto_eth`
- `crypto_large_cap`
- `crypto_altcoin`
- `crypto_memecoin`
- `crypto_ai`
- `forex`
- `stock`
- `commodity`

## Motivo

O mesmo estado tecnico pode significar coisas diferentes.

Exemplo:

- RSI forte em BTC pode indicar continuacao controlada;
- RSI forte em memecoin pode indicar pump esticado;
- RSI forte em acao pode depender do pregiao e noticia;
- RSI forte em forex pode ser apenas movimento intraday de baixa amplitude.

## Regra

Nunca misturar estatistica de:

- BTC com memecoin;
- ETH com altcoin pequena;
- cripto com acao;
- forex com commodity;
- ativo liquido com ativo iliquido.

## Campo usado

`AndrosIntelligentMarketStatePattern.assetClass`

## Tags complementares

`assetTags` ajudam a refinar:

- `crypto`;
- `btc`;
- `eth`;
- `large_cap`;
- `altcoin`;
- `memecoin`;
- `ai`;
- `stock`;
- `forex`;
- `commodity`.

Links:

- [[andros_ia_btc]]
- [[andros_ia_eth]]
- [[andros_ia_altcoins]]
- [[andros_ia_memecoins]]
