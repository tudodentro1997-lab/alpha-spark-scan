# Testes Pre Lancamento

Checklist para lancar publico.

## Obrigatorio

- Login funcionando.
- Assinatura/plano funcionando.
- Recursos bloqueados por plano.
- Execucao real publica escondida ou marcada como em breve se nao estiver pronta.
- Sem API key publica exposta.
- Radar e analise sem travar.
- Hold/Fundamental validado preservado.
- ICO sem alucinacao de dados.
- Build Android passando.
- UX mobile com cara de aplicativo, nao apenas site empacotado em APK.
- Header, bottom navigation, safe areas e menu mobile revisados em telas pequenas.

## Nexus

- Publico sem Futures.
- Admin Futures preservado.
- TEST separado de REAL.
- Logs de execucao auditaveis.

## Historico

### 2026-07-02 - Primeira reforma mobile-first

- Shell mobile, header contextual, bottom navigation e folha "Mais" foram refinados no frontend.
- A camada `andros-apk-shell` aplica ajustes adicionais apenas no APK/Capacitor nativo, preservando web/desktop.
- Validacao web: `npm.cmd run build` aprovado.
- Ainda falta validar visualmente em Android real/emulador antes de gerar AAB.

Links:
- [[roadmap]]
- [[seguranca]]
- [[planos_e_creditos]]
