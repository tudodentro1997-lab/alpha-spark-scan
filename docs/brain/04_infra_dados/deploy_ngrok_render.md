# Deploy, Ngrok e Render

Nota especifica para ambiente local remoto, ngrok, Render e comandos de dev.

## Regras

- Controle de terminal pela UI deve ser admin, fixo e desabilitado em producao salvo `ALLOW_DEV_CONTROL=true`.
- Ngrok local deve apontar para o frontend correto.
- Nao expor comandos arbitrarios ao publico.
- Render deve subir `backend/server.js` via `npm start`.

## Usos

- Diagnosticar ERR_NGROK_8012.
- Verificar se porta local esta ativa.
- Separar frontend/backend em ambiente local.
- Registrar scripts de build/dev remotos.

## Links

- [[infraestrutura]]
- [[seguranca]]
- [[testes_pre_lancamento]]
