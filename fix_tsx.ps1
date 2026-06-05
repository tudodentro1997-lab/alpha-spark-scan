$filePath = "c:\Users\rob-s\OneDrive\Desktop\Projeto titan\alpha-spark-scan\src\components\FundamentalAnalysis.tsx"
$content = [System.IO.File]::ReadAllText($filePath)

# Find the start of the conclusion section (the line before it starts with the comment)
$searchStart = "{/* "
$conclusaoComment = "Conclus"
$subviewsMarker = "// "  # Sub-views comment

# Find line-by-line
$lines = $content -split "`r`n"
$startLine = -1
$endLine = -1

for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match "Conclus.o Avan" -and $startLine -eq -1) {
        $startLine = $i
    }
    if ($lines[$i] -match "Sub-views" -and $startLine -ne -1) {
        $endLine = $i
        break
    }
}

Write-Output "Start line: $startLine (0-indexed), End line: $endLine"
Write-Output "Line content at start: $($lines[$startLine])"
Write-Output "Line before start: $($lines[$startLine - 1])"

# The new section to insert
$newSection = @'
      {/* ── Conclusão Avançada ────────────────────────────────────────────────── */}
      <div className="rounded-xl border p-6 mt-6 shadow-xl relative overflow-hidden" style={{
        background: `linear-gradient(180deg, ${nivelCol}08, rgba(22, 27, 34, 0.4))`,
        borderColor: `${nivelCol}35`,
      }}>
        <div className="absolute top-0 left-0 w-full h-[3px]" style={{ background: `linear-gradient(90deg, transparent, ${nivelCol}, transparent)` }} />
        <div className="flex justify-between items-start flex-wrap gap-4 mb-5">
          <div className="flex-1 min-w-[280px]">
            <p className="m-0 mb-2.5 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5" style={{ color: nivelCol }}>
              <Target size={14} /> {t("final_conclusion_analyst")}
            </p>
            <p className="m-0 text-sm font-medium leading-relaxed text-foreground/90">
              {result.conclusion.resumo}
            </p>
          </div>
          <div className="flex gap-2 shrink-0 flex-wrap">
            <Badge text={getTipoAtivoLabel(result.conclusion.tipoAtivo)} color={result.conclusion.tipoAtivo === "Projeto sólido" ? "#26a69a" : result.conclusion.tipoAtivo === "Possível scam" ? "#ef5350" : "#f7c948"} />
            <Badge text={`${t("confidence_label")}: ${result.conclusion.confiancaAnalise}`} color={result.conclusion.confiancaAnalise === "Alta" || result.conclusion.confiancaAnalise === "High" ? "#26a69a" : "#f7c948"} />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {result.conclusion.riscos.length > 0 && (
            <div className="space-y-2">
              <p className="m-0 text-[10px] font-bold text-destructive uppercase tracking-wider flex items-center gap-1">
                <AlertTriangle size={12} /> {t("risks_identified")}
              </p>
              <div className="space-y-1.5">
                {result.conclusion.riscos.map((r, i) => (
                  <div key={i} className="flex gap-2.5 items-start p-2.5 bg-destructive/5 rounded-lg border border-destructive/15 transition-all hover:bg-destructive/10">
                    <XCircle size={13} className="text-destructive shrink-0 mt-0.5" />
                    <span className="text-[11px] text-muted-foreground leading-normal font-medium">{r}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {result.conclusion.oportunidades.length > 0 && (
            <div className="space-y-2">
              <p className="m-0 text-[10px] font-bold text-success uppercase tracking-wider flex items-center gap-1">
                <CheckCircle2 size={12} /> {t("opportunities_detected") || "Oportunidades"}
              </p>
              <div className="space-y-1.5">
                {result.conclusion.oportunidades.map((o, i) => (
                  <div key={i} className="flex gap-2.5 items-start p-2.5 bg-success/5 rounded-lg border border-success/15 transition-all hover:bg-success/10">
                    <CheckCircle2 size={13} className="text-success shrink-0 mt-0.5" />
                    <span className="text-[11px] text-muted-foreground leading-normal font-medium">{o}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <p className="m-0 mt-6 text-[10px] text-muted-foreground/60 border-t border-border/40 pt-3">
          {t("generated_at_source", { date: new Date(result.timestamp).toLocaleString(locale === "pt" ? "pt-BR" : "en-US") })}
        </p>
      </div>

      {/* ── Hold Assessment ───────────────────────────────────────────────── */}
      {result.holdAssessment && (
        <div className="rounded-xl border p-6 mt-6 shadow-xl relative overflow-hidden" style={{ background: 'linear-gradient(180deg, #1f6feb08, rgba(22,27,34,0.4))', borderColor: '#1f6feb35' }}>
          <div className="absolute top-0 left-0 w-full h-[3px]" style={{ background: 'linear-gradient(90deg, transparent, #1f6feb, #7c3aed, transparent)' }} />
          <div className="flex justify-between items-start flex-wrap gap-4 mb-5">
            <div className="flex-1 min-w-[280px]">
              <p className="m-0 mb-3 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 text-blue-400"><Target size={14} /> RECOMENDAÇÃO DE HOLD</p>
              <p className="m-0 text-lg font-extrabold" style={{ color: result.holdAssessment.recommendation.includes('Evitar') ? '#ef5350' : result.holdAssessment.recommendation.includes('Boa') ? '#26a69a' : result.holdAssessment.recommendation.includes('especula') ? '#ff9800' : '#f7c948' }}>{result.holdAssessment.recommendation}</p>
            </div>
            <div className="flex gap-3 shrink-0 flex-wrap">
              <div className="text-center rounded-lg p-3 min-w-[100px]" style={{ background: '#1f6feb10', border: '1px solid #1f6feb30' }}>
                <p className="m-0 mb-1 text-[9px] text-muted-foreground uppercase font-bold">Máx. Portfólio</p>
                <p className="m-0 text-2xl font-black text-blue-400">{result.holdAssessment.maxPortfolioPct}%</p>
              </div>
              <div className="text-center rounded-lg p-3 min-w-[100px]" style={{ background: '#7c3aed10', border: '1px solid #7c3aed30' }}>
                <p className="m-0 mb-1 text-[9px] text-muted-foreground uppercase font-bold">Horizonte</p>
                <p className="m-0 text-[11px] font-bold text-purple-400">{result.holdAssessment.horizon}</p>
              </div>
              <div className="text-center rounded-lg p-3 min-w-[80px]" style={{ background: result.holdAssessment.confidence === 'Alta' ? '#26a69a10' : '#f7c94810', border: `1px solid ${result.holdAssessment.confidence === 'Alta' ? '#26a69a30' : '#f7c94830'}` }}>
                <p className="m-0 mb-1 text-[9px] text-muted-foreground uppercase font-bold">Confiança</p>
                <p className="m-0 text-[11px] font-bold" style={{ color: result.holdAssessment.confidence === 'Alta' ? '#26a69a' : '#f7c948' }}>{result.holdAssessment.confidence}</p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {result.holdAssessment.reasons.length > 0 && (<div className="space-y-2"><p className="m-0 text-[10px] font-bold text-success uppercase tracking-wider flex items-center gap-1"><CheckCircle2 size={12} /> Motivos Positivos</p><div className="space-y-1.5">{result.holdAssessment.reasons.map((r, i) => (<div key={i} className="flex gap-2 items-start p-2 bg-success/5 rounded-lg border border-success/15"><CheckCircle2 size={11} className="text-success shrink-0 mt-0.5" /><span className="text-[10px] text-muted-foreground leading-normal">{r}</span></div>))}</div></div>)}
            {result.holdAssessment.risks.length > 0 && (<div className="space-y-2"><p className="m-0 text-[10px] font-bold text-destructive uppercase tracking-wider flex items-center gap-1"><AlertTriangle size={12} /> Riscos para Hold</p><div className="space-y-1.5">{result.holdAssessment.risks.map((r, i) => (<div key={i} className="flex gap-2 items-start p-2 bg-destructive/5 rounded-lg border border-destructive/15"><XCircle size={11} className="text-destructive shrink-0 mt-0.5" /><span className="text-[10px] text-muted-foreground leading-normal">{r}</span></div>))}</div></div>)}
            {result.holdAssessment.conditionsToImprove.length > 0 && (<div className="space-y-2"><p className="m-0 text-[10px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1"><Zap size={12} /> Condições para Melhorar</p><div className="space-y-1.5">{result.holdAssessment.conditionsToImprove.map((c, i) => (<div key={i} className="flex gap-2 items-start p-2 bg-amber-500/5 rounded-lg border border-amber-500/15"><ArrowUpRight size={11} className="text-amber-400 shrink-0 mt-0.5" /><span className="text-[10px] text-muted-foreground leading-normal">{c}</span></div>))}</div></div>)}
          </div>
          <p className="m-0 mt-5 text-[9px] text-muted-foreground/50 border-t border-border/30 pt-2.5">⚠️ Recomendação informativa baseada em dados públicos. Não constitui conselho financeiro. Faça sua própria pesquisa (DYOR).</p>
        </div>
      )}
    </div>
  );
}

'@

# Build new file: everything before conclusion + new section + everything from Sub-views onward
$beforeLines = $lines[0..($startLine - 1)]
# Find the line with "Sub-views" - we need lines from there onward
# But we also need to skip the old closing "    </div>" and "  );" and "}" lines between old conclusion and Sub-views
$afterLines = $lines[$endLine..($lines.Count - 1)]

$newContent = ($beforeLines -join "`r`n") + "`r`n" + $newSection + "`r`n`r`n" + ($afterLines -join "`r`n")
[System.IO.File]::WriteAllText($filePath, $newContent)
Write-Output "File written successfully. Lines replaced: $startLine to $($endLine - 1)"
