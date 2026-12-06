# Andros na Cube Fortress

Esta branch contém uma cópia revisada do código web e backend do PC. A lógica do Andros não foi modificada para a Cube. Não contém bancos locais, segredos, relatórios, APK de teste nem arquivos compilados. A main continua intacta.

## Só compilar (sem iniciar o serviço)
Em uma cópia isolada desta branch com Node.js 24, a partir da raiz:

    npm ci --ignore-scripts --no-audit --no-fund
    npm ci --prefix backend --ignore-scripts --no-audit --no-fund
    npm run build

O resultado do frontend fica em dist/index.html. Não é necessário banco, segredo de produção nem executar npm start para compilar. A instalação separada do backend usa o lockfile próprio. Em um primeiro teste já houve build e 18 testes web simulados aprovados; isso não testa o runtime Linux ou a inicialização com MongoDB.

## Configuração para quando a publicação for aprovada
Consultar cube.json.example. É só um modelo, não ativa publicação. Tipo Site (Node.js 24), raiz do repositório, configuração do build acima e início com npm start. A Cube injeta PORT. Reservar 6144 MB como ponto de partida dentro dos 8 GB do Fortress; ajustar após medir app e banco.

A tela Novo projeto > GitHub informa que cada push dispara deploy. Não conectar a branch ou iniciar um projeto sem aprovação específica para colocar uma cópia de teste no ar.

Antes de ligar o backend: preparar banco de teste isolado, MONGO_URI ou MONGODB_URI, JWT_SECRET próprio do teste e ALLOWED_ORIGIN com o endereço exato quando definido. Usar NODE_ENV de produção no piloto hospedado e conferir demais requisitos do backend sem trazer os segredos do PC. Confirmar que Nexus, execução de ordens, pagamentos e entregas a usuários não serão ativados. Não conectar contas ou banco de produção. Google fora deste escopo; não alterar Firebase.

Validar inicialização e health check, acesso de teste pelo fluxo disponível e análise manual com dados de teste. Não declarar o pacote pronto para lançamento comercial caso rotas opcionais dependam de código experimental não incluído ou se houver integrações ativas sem autorização.
