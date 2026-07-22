# Gate Zero - Limitacoes Conhecidas

1. O replay de 180 dias ainda nao foi executado. Nenhum setup foi revalidado.
2. O modo `historical-real` exige um provedor historico real e falha se ele nao for fornecido. O Gate Zero nao implementou uma nova fonte paga.
3. A deduplicacao economica usa janela de quatro horas e tolerancias documentadas de preco/estrutura. Ela preserva todas as linhas, mas sua sensibilidade deve ser estudada antes de calcular performance consolidada.
4. O smoke gerou poucos fills. Isso nao impede validar o instrumento, mas impede inferir edge, Profit Factor ou qualidade de setups.
5. A comparacao do ADX mede alteracao do indicador e cruzamento do threshold 20; nao atribui causalmente cada mudanca de decisao final.
6. A dependencia `yahoo-finance2` nao estava instalada/declarada no worktree. Um stub local nao versionado foi usado apenas para evitar import irrelevante no replay cripto. Isso deve ser resolvido separadamente se o replay tradicional for executado em ambiente limpo.
7. Avisos de tamanho de bundle e `caniuse-lite` permanecem no build, fora do escopo quantitativo deste Gate.
8. Os artefatos V1, V2 e V3 nao foram sobrescritos. Eles devem ser tratados como pesquisa historica produzida pelo instrumento anterior.
9. O GitHub Actions falhou em duas tentativas antes de iniciar qualquer step (`steps: []`), sem logs de teste. A validacao remota permanece indisponivel; a evidencia executavel desta branch e a suite local de 27 testes e os dois smokes reproduzidos.
