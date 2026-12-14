# Revisao dos achados

| ID | Revisao | Severidade | Decisao |
|---|---|---|---|
| P0-001 shadow alterava direcao | CONFIRMED | P0 | Corrigir |
| P0-002 identidade Radar somente por simbolo | CONFIRMED | P0 | Corrigir e preparar migracao |
| P0-003 Futures publico | PARTIALLY_CONFIRMED | P0 produto | Formalizar politica; nao remover analise manual |
| P1-004 remocao posicional de candle | CONFIRMED | P1 | Corrigir |
| P1-005 `Long/Short` comparado com enum | CONFIRMED | P1 | Corrigir |
| P1-006 score como probabilidade | PARTIALLY_CONFIRMED | P1 | Versionar sem recalibrar pesos |
| P1-007 feed antigo executavel | CONFIRMED | P1 | Corrigir freshness |
| P1-008 estagio tecnico misturado com produto | PARTIALLY_CONFIRMED | P1 | Separar actions; manter politica legitima |
| P1-009 dado ausente convertido em zero | CONFIRMED | P1 | Contrato tri-state |
| P1-010 especialistas tradicionais | REJECTED | P2 | Arquitetura intencional; nao reescrever |
| P1-011 fallback visual LONG | CONFIRMED | P1 | Remover |
| P2-012 CVD com efeito de import | CONFIRMED | P2 | Bootstrap explicito |
| P2-013 cache manual incompleto | CONFIRMED | P2 | Versionar identidade |

Nao houve mudanca de threshold, peso ou regra quantitativa.
