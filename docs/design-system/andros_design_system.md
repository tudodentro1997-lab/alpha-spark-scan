# ANDROS Design System

Design system oficial da plataforma ANDROS.

Objetivo: criar uma interface institucional, premium e disciplinada para uma IA especializada em mercados financeiros. A linguagem visual deve comunicar inteligencia, estrategia, precisao, crescimento e resultado sem parecer gamer, template ou excesso futurista.

## Principios

- Precisao antes de decoracao.
- Densidade informacional com hierarquia clara.
- Movimento sutil, nunca chamativo.
- Contraste financeiro: alto para numeros importantes, baixo para suporte.
- Componentes consistentes em todas as areas.
- Estados sempre claros: ativo, aguardando, risco, sucesso, erro.

## Paleta

Base:

- Obsidian: `hsl(220 31% 5%)`
- Graphite: `hsl(220 22% 8%)`
- Slate: `hsl(219 18% 13%)`
- Steel: `hsl(216 12% 64%)`
- Ivory: `hsl(42 31% 94%)`

Acentos:

- ANDROS Blue: `hsl(217 91% 58%)`
- Intelligence Cyan: `hsl(190 88% 58%)`
- Growth Green: `hsl(153 64% 45%)`
- Discipline Amber: `hsl(38 92% 58%)`
- Risk Red: `hsl(358 72% 58%)`

Uso:

- Azul: acao primaria, foco, marca.
- Ciano: dados, IA, insights.
- Verde: crescimento, long, sucesso.
- Ambar: espera, risco moderado, atencao.
- Vermelho: perda, short, bloqueio, erro.

## Tipografia

Fonte principal: Inter.
Fonte numerica: JetBrains Mono.

Escala:

- Display: 32-44px, peso 650-800, tracking `-0.04em`.
- Page title: 24-30px, peso 650-750.
- Section title: 14-16px, peso 650, uppercase seletivo.
- Body: 14px, line-height 1.6.
- Caption: 11-12px, uppercase com tracking.
- Numeros: JetBrains Mono com `tabular-nums`.

Regra: numeros financeiros, percentuais, preco, score, volume e ranges de indicadores usam mono tabular.

## Grid e Espacamento

Base: escala de 4px.

Tokens:

- `--space-1`: 4px
- `--space-2`: 8px
- `--space-3`: 12px
- `--space-4`: 16px
- `--space-5`: 20px
- `--space-6`: 24px
- `--space-8`: 32px
- `--space-10`: 40px
- `--space-12`: 48px

Layout:

- Mobile: 16px de margem.
- Tablet: 24px.
- Desktop: 32px.
- Cards em grid: gap 12-20px.
- Dashboards densos: blocos de 12px internos e 16-20px externos.

## Raios e Bordas

- Pequeno: 8px.
- Medio: 10px.
- Padrao: 12px.
- XL: 16px.
- 2XL: 20px.

Bordas usam `border-border/70`. Evitar linhas brancas fortes. Separadores devem parecer instrumentos financeiros, nao molduras decorativas.

## Sombras

Sombras ANDROS sao profundas e discretas:

- XS: pequenos inputs/skeletons.
- SM: cards.
- MD: cards interativos.
- LG: modais e paineis superiores.
- Focus: anel azul com halo suave.

Nao usar neon forte.

## Gradientes

Gradientes sao reservados para marca, botoes primarios e estados especiais.

- Primario: azul para ciano.
- Long: verde para teal.
- Short: vermelho para coral.
- Wait: ambar para ouro.
- Surface: graphite para obsidian.

## Componentes

### Botoes

- Primario: azul solido, borda azul, sombra discreta.
- Secundario: slate, borda suave.
- Outline: fundo card translucido, borda visivel.
- Ghost: apenas hover de superficie.
- Destructive: vermelho controlado.

Hover: elevar `-0.5px`, sombra MD.
Focus: `--shadow-andros-focus`.
Disabled: opacidade 45%.

### Inputs

Inputs sao superficies de dados:

- fundo `card/55`;
- borda `input/85`;
- foco com borda azul;
- placeholder mutado;
- altura padrao 40px.

### Cards

Cards oficiais usam:

- `rounded-2xl`;
- `border-border/70`;
- `bg-card/85`;
- `shadow-andros-sm`;
- backdrop blur sutil.

Cards importantes podem usar `andros-surface-elevated`.

### Menus, Sidebar e Header

- Sidebar: fundo obsidian/graphite, borda sutil, item ativo com azul baixo.
- Header: superficie translucida, altura compacta, informacao objetiva.
- Menus: popover graphite, borda `border/80`, sombra MD.
- Item hover: `muted/45`, nunca neon.

### Alertas e Badges

Badges sao informativos, nao decorativos.

- Default: azul em baixa opacidade.
- Secondary: slate.
- Destructive: vermelho em baixa opacidade.
- Outline: card neutro.

Alertas usam card escuro, borda suave e iconografia clara.

### Graficos

- Fundo transparente ou graphite.
- Grid muito sutil.
- Alta: verde.
- Queda: vermelho.
- Linha de preco: ivory/blue conforme contexto.
- Volume: muted com destaque apenas em anomalias.
- Zonas: preenchimento 8-14% de opacidade.

### Tabelas

- Numeros com JetBrains Mono.
- Header uppercase 11px.
- Row hover `muted/35`.
- Bordas `border/55`.
- Evitar zebra pesada.

### Avatares e Icones

- Icones Lucide com stroke consistente.
- Tamanho comum: 16px, 18px, 20px, 24px.
- Avatares circulares ou rounded-xl, nunca estilo gamer.

### Loading e Skeleton

- Skeleton com `muted/55`, borda leve e shimmer/pulse discreto.
- Loading usa spinner simples ou barra fina.
- Evitar animacoes girando grandes.

## Motion

Duracao:

- Hover: 150-200ms.
- Expansao/colapso: 200ms.
- Modais: 180-240ms.
- Progress: 300ms.

Easing: `ease-out` para entradas e hover.

Regras:

- Motion informa estado, nao entretenimento.
- Sem pulso forte em elementos permanentes.
- Sem scanlines agressivas em UI principal.

## Estados Financeiros

- Long/sucesso: verde.
- Short/erro/risco alto: vermelho.
- Aguardando/observacao: ambar.
- IA/dado/insight: ciano.
- Acao principal: azul.
- Neutro/sem oportunidade: steel/muted.

## Classes Utilitarias

- `andros-shell`
- `andros-surface`
- `andros-surface-elevated`
- `andros-panel`
- `andros-kicker`
- `andros-title`
- `andros-copy`
- `andros-divider`
- `andros-grid`
- `number-mono`

## Proibido

- Neon forte como padrao.
- Gradiente em todos os cards.
- Cores diferentes para o mesmo estado.
- Sombras coloridas excessivas.
- Letras muito espacadas em texto normal.
- Aparencia gamer.
- Aparencia de template SaaS generico.

## Implementacao

Arquivos base:

- `src/index.css`
- `tailwind.config.ts`
- `src/components/ui/button.tsx`
- `src/components/ui/card.tsx`
- `src/components/ui/input.tsx`
- `src/components/ui/badge.tsx`
- `src/components/ui/table.tsx`
- `src/components/ui/alert.tsx`
- `src/components/ui/progress.tsx`
- `src/components/ui/skeleton.tsx`

Este design system nao altera funcionalidades, APIs, backend, regras de negocio ou banco de dados.
