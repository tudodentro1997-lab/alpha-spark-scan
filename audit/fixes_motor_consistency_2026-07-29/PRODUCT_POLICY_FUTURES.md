# Politica Futures

- Usuario publico pode consultar analise manual de Futures.
- Usuario publico nao recebe execucao Futures nem sinal automatico Futures operacional.
- Usuario publico Spot nao executa SHORT.
- Admin pode analisar e operar LONG/SHORT Futures, sujeito ao Risk Guard.
- Spot publico real continua bloqueado ate existir isolamento seguro por usuario.

A politica e centralizada em `marketAccessPolicy.js`; controllers nao devem criar regras locais divergentes.
