# Motor - Continuacao

Nota especifica para continuacao de tendencia, tendencia forte e inicio de movimento.

## Objetivo

Fazer o Nexus capturar movimentos de continuidade sem perseguir candle esticado ou comprar topo/vender fundo.

## Continuacao LONG deve procurar

- Tendencia de alta previa.
- HH/HL.
- BOS bullish.
- Pullback saudavel ou base de acumulacao.
- Preco acima ou recuperando EMA/VWAP.
- Volume retornando.
- Momentum ainda saudavel.
- Ausencia de exaustao forte.
- Entrada perto de base, reteste, suporte, OB/FVG ou VWAP.

## Continuacao SHORT deve procurar

- Tendencia de baixa previa.
- LH/LL.
- BOS bearish.
- Repique ate resistencia, EMA, VWAP, OB/FVG ou zona de oferta.
- Rejeicao vendedora.
- Volume vendedor retornando.
- Momentum bearish ainda saudavel.
- Ausencia de exaustao de queda.

## Inicio de grande movimento

Sinais de observacao antes de entrada cheia:

- Compressao de volatilidade.
- Range estreitando.
- Volume seco antes de expansao.
- Pressao em suporte/resistencia.
- Equal highs/lows proximos.
- Sweep seguido de reclaim.
- Micro CHOCH/BOS em 5m/15m alinhado ao contexto.
- Candle de displacement inicial.

## Nao pode

- Esperar confirmacao tao tarde que o RR desaparece.
- Comprar/vender candle climatico sem reteste ou base.
- Exigir volume alto antes da expansao em squeeze.
- Bloquear toda continuacao por filtro global desenhado para reversao.

## Registro de mudancas

### 2026-08-03 - Shadow de qualidade do plano bloqueia recalibracao

- Criado avaliador shadow sobre trades congelados do replay Spot 90d, sem
  alterar motor, score, plano, blockers ou producao.
- Continuacao teve apenas 15 trades no Conservador e 19 no Hunter, todos
  `BULLISH_CONTINUATION`; esta rodada nao mede continuacao bearish/Futures.
- Hunter: PF 0,763, media -0,130R, stop mediano 2,522 ATR 15m, TP1 mediano
  0,950R, entrada mediana 2,503 ATR distante da EMA21 e 14/19 entradas late.
- Conservador: PF 0,416, media -0,405R, stop mediano 2,496 ATR, TP1 mediano
  0,950R e 11/15 entradas late.
- Walk-forward 30d treino/15d holdout gerou zero folds com minimo de cinco
  trades; todas as politicas ficaram `EVIDENCIA_INSUFICIENTE`.
- Exigir isoladamente TP1/R >= 1,2 ou remover toda entrada late nao melhorou o
  pequeno holdout. Nenhuma regra foi promovida.

Artefato:
- `audit_results/replay_runs/spot_90d_10_assets_analysis15m_execution5m_v1/2026-08-03T07-58-27-023Z_04f8f24/plan_quality_shadow/PLAN_QUALITY_SHADOW_REPORT.md`

### 2026-07-07 - EMA9/EMA21/EMA50 para organizacao e chase

- ContinuationAgent passou a aceitar `marketContext.maContext`.
- EMA9/EMA21/EMA50 ajudam a classificar organizacao de tendencia e compressao antes da expansao.
- Candle esticado longe da EMA21/EMA50 vira alerta/bloqueio de chase, preservando a regra `WAIT_PULLBACK`.
- EMA nao transforma compressao ou continuacao em entrada executavel sem rompimento, volume, risco e candle fechado.

## Links

- [[motor_visao_geral]]
- [[motor_pullback]]
- [[motor_breakout_squeeze]]
- [[entrada_stop_tp]]
- [[score_e_filtros]]
