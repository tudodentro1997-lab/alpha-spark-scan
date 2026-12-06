import { useState } from 'react';
import { Activity, Database } from 'lucide-react';
import { AndrosBadge, AndrosButton, AndrosCard, AndrosInput, AndrosModal, AndrosModalContent, AndrosModalDescription, AndrosModalTitle, AndrosModalTrigger, AndrosTabs, AndrosTabsContent, AndrosTabsList, AndrosTabsTrigger, EmptyState, ErrorState, MarketStatus, MetricCard, ProgressIndicator, RiskBadge, TechnicalScore, TradeLevels } from './components';
import './gallery.css';

export default function DesignGallery() {
  const [value, setValue] = useState('BTC/USDT');
  return <main className="ads-gallery">
    <header className="ads-gallery-header"><div><p className="ads-gallery-eyebrow">ANDROS</p><h1>Design System</h1></div><AndrosBadge>Desenvolvimento</AndrosBadge></header>
    <section aria-labelledby="buttons"><h2 id="buttons">Ações</h2><div className="ads-gallery-row"><AndrosButton tone="primary">Confirmar</AndrosButton><AndrosButton>Detalhes</AndrosButton><AndrosButton tone="danger">Cancelar</AndrosButton><AndrosButton disabled>Indisponível</AndrosButton></div></section>
    <section aria-labelledby="surfaces"><h2 id="surfaces">Superfícies e indicadores</h2><div className="ads-gallery-grid"><MetricCard label="Registros" value="—" icon={Database} /><MetricCard label="Publicados" value="12" icon={Activity} /><AndrosCard className="ads-gallery-panel"><AndrosBadge>Em observação</AndrosBadge><p>Dados de demonstração</p></AndrosCard></div></section>
    <section aria-labelledby="finance"><h2 id="finance">Leitura financeira</h2><AndrosCard className="ads-gallery-panel"><div className="ads-gallery-row"><MarketStatus status="unknown" /><RiskBadge label="Risco não informado" /><TechnicalScore value={null} /></div><div className="ads-gallery-levels"><TradeLevels validated={false} /></div></AndrosCard></section>
    <section aria-labelledby="form"><h2 id="form">Formulário</h2><label htmlFor="gallery-asset">Ativo</label><AndrosInput id="gallery-asset" value={value} onChange={event => setValue(event.target.value)} /></section>
    <section aria-labelledby="states"><h2 id="states">Estados</h2><AndrosTabs defaultValue="loading"><AndrosTabsList><AndrosTabsTrigger value="loading">Carregando</AndrosTabsTrigger><AndrosTabsTrigger value="empty">Sem dados</AndrosTabsTrigger><AndrosTabsTrigger value="error">Erro</AndrosTabsTrigger></AndrosTabsList><AndrosTabsContent value="loading"><ProgressIndicator value={45} aria-label="Progresso de demonstração" /></AndrosTabsContent><AndrosTabsContent value="empty"><EmptyState title="Nenhum registro disponível." /></AndrosTabsContent><AndrosTabsContent value="error"><ErrorState title="Não foi possível carregar os dados." /></AndrosTabsContent></AndrosTabs></section>
    <section aria-labelledby="dialogs"><h2 id="dialogs">Diálogo</h2><AndrosModal><AndrosModalTrigger asChild><AndrosButton>Abrir diálogo</AndrosButton></AndrosModalTrigger><AndrosModalContent><AndrosModalTitle>Confirmação</AndrosModalTitle><AndrosModalDescription>Exemplo de diálogo do Design System.</AndrosModalDescription></AndrosModalContent></AndrosModal></section>
  </main>;
}
