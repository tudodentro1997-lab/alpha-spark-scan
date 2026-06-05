<<<<<<< HEAD
# Bugs Abertos

Modelo para novo bug:

```md
## AAAA-MM-DD - Titulo

Severidade: CRITICO | ALTO | MEDIO | BAIXO
Status: ABERTO
Modulo:
Arquivo(s):
Descricao:
Impacto:
Como reproduzir:
Evidencia:
Plano de correcao:
Links:
- nome_da_nota_relacionada
```

## Lista Atual

### 2026-06-05 - Suite completa do binanceExecutor possui falhas legadas de registry em testes antigos

Severidade: MEDIO
Status: ABERTO
Modulo: Nexus / Testes
Arquivo(s): `backend/src/tests/binanceExecutor.test.js`, `backend/src/services/exchange/ExchangeRegistry.js`
Descricao: O teste especifico do TEST automatico passa, mas a suite completa do arquivo possui falhas antigas quando alguns testes legados dependem de registry nao inicializado.
Impacto: Pode dificultar validacao completa do executor.
Plano de correcao: Isolar mocks do ExchangeRegistry ou inicializar registry nos testes legados.
Links:
- [[regras_nexus]]
- [[backtest]]
=======
# Bugs Abertos / Riscos Conhecidos

Este arquivo registra problemas, suspeitas e riscos que ainda precisam de auditoria ou correção.

## Modelo de registro

```md
## [ABERTO] Título do problema

- Data:
- Módulo:
- Gravidade: Baixa / Média / Alta / Crítica
- Descrição:
- Evidência:
- Impacto:
- Como reproduzir:
- Próximo passo:
```

---

## [ABERTO] Risco de motores paralelos divergentes

- Data: 2026-06-04
- Módulo: Nexus / análise manual / varredura automática / backtest
- Gravidade: Alta
- Descrição: Existe risco de o projeto possuir lógicas diferentes para análise ao vivo, varredura e backtest.
- Impacto: O backtest pode validar uma lógica que não é a mesma usada pelo usuário real.
- Próximo passo: Auditar os motores existentes e definir uma fonte de verdade.

## [ABERTO] Risco de lookahead bias no backtest

- Data: 2026-06-04
- Módulo: Backtest
- Gravidade: Crítica
- Descrição: Todo backtest precisa ser revisado para garantir que não usa dados futuros.
- Impacto: Pode gerar resultado falso e fazer o usuário confiar em estratégia inválida.
- Próximo passo: Criar testes específicos contra lookahead bias.

## [ABERTO] Risco de candle aberto usado como confirmação

- Data: 2026-06-04
- Módulo: Nexus / varredura automática
- Gravidade: Alta
- Descrição: Sinais baseados em candle ainda aberto podem sumir ou inverter após fechamento.
- Impacto: Repainting e sinais falsos.
- Próximo passo: Separar alerta em tempo real de confirmação por candle fechado.

## [ABERTO] Risco de score inflado por indicadores correlacionados

- Data: 2026-06-04
- Módulo: Motor de análise
- Gravidade: Média
- Descrição: Indicadores parecidos podem estar somando pontos repetidos para a mesma informação de mercado.
- Impacto: Score alto sem vantagem real.
- Próximo passo: Reestruturar score por blocos independentes: tendência, momentum, volume, estrutura, liquidez e risco.
>>>>>>> adb9527ec72965dde1598f5d04e3b36706d1f265
