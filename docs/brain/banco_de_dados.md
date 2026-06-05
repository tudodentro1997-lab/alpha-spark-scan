# Banco de Dados

Nota de banco e persistencia.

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
