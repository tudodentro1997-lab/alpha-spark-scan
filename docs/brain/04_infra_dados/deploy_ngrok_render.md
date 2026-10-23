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
- Quando o ngrok estiver indisponivel, um tunel Serveo temporario pode apontar para o frontend `8080`. O frontend deve reconhecer `*.serveousercontent.com` e usar `/api` relativo para que o proxy do Vite encaminhe o login e as demais chamadas ao backend `3001`.

## 2026-08-13 - Acesso mobile e URL da API

- O frontend local nao pode levar `VITE_API_URL=http://localhost:3001/api` para um navegador publico ou telefone: nesse contexto `localhost` aponta para o proprio dispositivo.
- `src/lib/exchange-hub-api.ts` agora ignora URLs configuradas para localhost, loopback e redes privadas quando a pagina nao esta em host local/tunel, usando o fallback publico do Render.
- `VITE_MOBILE_API_URL` deve apontar para uma API publica no build nativo Capacitor. Para desenvolvimento remoto, o tunel deve apontar para o frontend `8080`, que encaminha `/api` ao backend `3001`.
- Em 2026-08-13, as portas locais `8080` e `3001` estavam ativas, mas nao havia tunel ngrok ativo. O acesso pelo celular permanece dependente de tunel autorizado ou de um backend publico saudavel.
- O APK nativo usa `VITE_MOBILE_API_URL` e, quando a variavel nao esta presente no build, cai em `https://alpha-spark-scan-1.onrender.com/api`. Um APK novo nao corrige sozinho um Render que responde 5xx ou um MongoDB Atlas que bloqueia a origem; o backend publico precisa ser republicado e ficar `connected`.

## 2026-08-14 - Recuperacao do backend local sem Render

- O Render nao e o caminho atual de recuperacao. O acesso mobile deve usar o frontend local na porta `8080`, o backend local na porta `3001` e o proxy relativo `/api` do Vite.
- O login falhava porque o MongoDB Atlas rejeitava o IP de saida do computador. O IP `45.233.108.165` foi liberado no Network Access do Atlas e a conexao foi confirmada no boot.
- Validacao concluida: `/api/system/health` local e pelo tunel retornou `success: true` e `ready: true`; o endpoint `/api/auth/login` respondeu JSON `401` com credenciais ficticias, sem retornar `500` ou resposta HTML.
- O quick tunnel Cloudflare e temporario e seu endereco nao deve ser persistido como configuracao de producao.

## 2026-08-14 - Recuperacao apos 502 do quick tunnel

- O erro `502 Host Error` ocorreu porque o processo Vite caiu e a porta `8080` ficou sem listener; o backend `3001` permaneceu saudavel.
- O frontend foi iniciado novamente em modo oculto pelo executavel local do Node, sem reiniciar o backend ou alterar o banco.
- Validacao concluida: a pagina local e o endereco publico do quick tunnel retornaram HTTP `200`.
- A causa operacional registrada e queda do processo frontend; o quick tunnel continua temporario e pode exigir nova inicializacao se o processo cair novamente.

## 2026-08-16 - Launcher Titan online sem ngrok

- O atalho `INICIAR_TITAN.bat - Atalho.lnk` passou a iniciar `scripts/start-online-titan.cmd`, que mantem o backend local na porta `3001`, o frontend Vite na porta `8080` e um Cloudflare Quick Tunnel para o frontend.
- `scripts/start-online-titan.ps1` grava `current-url.txt` e `online-status.json`, verifica backend, frontend e URL publica periodicamente e reinicia somente o tunel apos duas falhas consecutivas, gerando um novo endereco.
- O estado operacional fica fora do Git em `%LOCALAPPDATA%\\Titan` por padrao; o runtime local de validacao `.titan-runtime/` tambem esta ignorado.
- A tarefa agendada `Titan Daily GitHub Commit` executa diariamente as `03:00` e limita o commit aos scripts do launcher e `.gitignore`; dados, banco, `.env` e alteracoes gerais ficam fora do escopo automatico.
- O Quick Tunnel e temporario: o endereco pode mudar depois de uma queda ou reinicio e nao e uma garantia de hospedagem de producao.
- O sincronizador diario usa `force-with-lease` apenas na branch isolada do launcher, conferindo o SHA remoto antes de atualizar; a `main` nunca e alvo do agendamento.

## 2026-08-20 - Verificacao do commit diario

- A tarefa `Titan Daily GitHub Commit` executou em `20/08/2026 03:00` com `LastTaskResult=0` e proxima execucao em `21/08/2026 03:00`.
- O log registrou `Sem alteracoes nos arquivos do launcher; nenhum commit criado.`
- Portanto o agendamento esta funcionando, mas o escopo automatico continua limitado aos scripts do launcher e `.gitignore`; alteracoes do motor Andros permanecem fora.

## 2026-08-20 - Escopo seguro do sincronizador diario

- O script `scripts/titan-daily-github-sync.ps1` foi preparado para identificar alteracoes do projeto sem usar `git add -A`.
- O filtro exclui segredos `.env`, bancos, logs, anexos, artefatos de build, arquivos compactados, `backend/data` e `backend/scratch`.
- A `main` e `master` ficam bloqueadas; o push continua limitado a branch de trabalho com `force-with-lease` sobre o SHA remoto observado.
- O primeiro ciclo manual do escopo ampliado nao foi publicado por exigir revisao do conjunto amplo. O commit restrito atualiza somente o script e esta nota; a cobertura dos proximos ciclos deve ser verificada no log antes de considerar a rotina operacionalmente validada.

## Links

- [[infraestrutura]]
- [[seguranca]]
- [[testes_pre_lancamento]]

## 2026-10-04 - Quick Tunnel: correção do probe HTTPS

- Causa reproduzida no Windows: `Test-HttpEndpoint` encerrava o processo Node com `process.exit()` logo após receber os headers do `fetch`, antes de consumir o corpo. O resultado foi `UV_HANDLE_CLOSING`, estado `degraded` e ausência de notificação.
- O probe agora consome a resposta com `arrayBuffer()` e usa `process.exitCode`, permitindo o encerramento normal do Node.
- Validação: parser PowerShell sem erros, build Vite aprovado, frontend público HTTP 200, `/api/system/health` HTTP 200 (`ready=true`), monitor `online` e envio do link aceito pelo Telegram.
- O backend saudável foi reutilizado; não foi reiniciado nem houve alteração no bot, motor, sinais ou regras de execução.
- O Quick Tunnel é temporário e não equivale a deploy estável no Render.
