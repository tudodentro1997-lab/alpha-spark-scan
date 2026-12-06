import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, CircleAlert, Clock3, LoaderCircle, MessageCircle, Pencil, Plus, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { authFetch } from '@/lib/exchange-hub-api';
import { AndrosBadge, AndrosButton, AndrosCard, AndrosInput, EmptyState, ErrorState, LoadingState, SectionHeader } from '@/design-system/components';
import { Switch } from '@/components/ui/switch';

const CATEGORY_META = [
  { id: 'radar_signals', label: 'Sinais do Radar' },
  { id: 'radar_reevaluations', label: 'Reavaliações dos sinais' },
  { id: 'trade_updates', label: 'Atualizações de operações' },
  { id: 'system', label: 'Sistema e alertas técnicos' },
] as const;

type AlertCategory = typeof CATEGORY_META[number]['id'];
type TelegramDestination = {
  id: string;
  name: string;
  chatId: string;
  enabled: boolean;
  categories: AlertCategory[];
  legacy?: boolean;
};
type Delivery = {
  at: number;
  destinationId: string;
  category: string;
  phase: string;
  status: 'SENT' | 'FAILED' | 'SKIPPED' | 'UNCERTAIN';
  reason?: string | null;
  attempts?: number;
};

const emptyDraft = { name: '', chatId: '', categories: CATEGORY_META.map(category => category.id) as AlertCategory[], enabled: true };

function formatTime(value: number) {
  return Number.isFinite(Number(value)) ? new Date(Number(value)).toLocaleString('pt-BR') : 'Horário indisponível';
}

export const TelegramDestinationsSettings = () => {
  const [destinations, setDestinations] = useState<TelegramDestination[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState(emptyDraft);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const [destinationResponse, deliveryResponse] = await Promise.all([
        authFetch('/api/bot/telegram/destinations'),
        authFetch('/api/bot/telegram/deliveries?limit=250')
      ]);
      const [destinationData, deliveryData] = await Promise.all([destinationResponse.json(), deliveryResponse.json()]);
      if (!destinationResponse.ok || destinationData.success !== true) throw new Error('DESTINATIONS_LOAD_FAILED');
      setDestinations(Array.isArray(destinationData.destinations) ? destinationData.destinations : []);
      setConfigured(destinationData.configured === true);
      setDeliveries(Array.isArray(deliveryData.deliveries) ? deliveryData.deliveries : []);
    } catch (loadError) {
      console.error('Falha ao carregar destinos Telegram:', loadError);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  const recentByDestination = useMemo(() => {
    const grouped = new Map<string, Delivery[]>();
    for (const delivery of deliveries) {
      const current = grouped.get(delivery.destinationId) || [];
      current.push(delivery);
      grouped.set(delivery.destinationId, current);
    }
    return grouped;
  }, [deliveries]);

  const resetForm = () => {
    setEditingId(null);
    setDraft({ ...emptyDraft, categories: [...emptyDraft.categories] });
  };

  const beginEdit = (destination: TelegramDestination) => {
    setEditingId(destination.id);
    setDraft({ name: destination.name, chatId: destination.chatId, enabled: destination.enabled, categories: [...destination.categories] });
  };

  const saveDestination = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await authFetch(editingId
        ? `/api/bot/telegram/destinations/${encodeURIComponent(editingId)}`
        : '/api/bot/telegram/destinations', {
          method: editingId ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(draft)
        });
      const data = await response.json();
      if (!response.ok || data.success !== true) {
        const messages: Record<string, string> = {
          CHAT_ID_ALREADY_REGISTERED: 'Esse Chat ID já está cadastrado.',
          CHAT_ID_INVALID: 'Informe um Chat ID numérico ou @username de canal válido.',
          DESTINATION_LIMIT_REACHED: 'Limite de 25 destinos atingido.',
          DESTINATION_NAME_INVALID: 'Use um nome de até 60 caracteres.'
        };
        throw new Error(messages[data.error] || 'Não foi possível salvar o destino.');
      }
      toast.success(editingId ? 'Destino atualizado.' : 'Destino cadastrado.');
      resetForm();
      await loadData();
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : 'Falha ao salvar o destino.');
    } finally {
      setSaving(false);
    }
  };

  const toggleDestination = async (destination: TelegramDestination, enabled: boolean) => {
    setWorkingId(destination.id);
    try {
      const response = await authFetch(`/api/bot/telegram/destinations/${encodeURIComponent(destination.id)}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled })
      });
      const data = await response.json();
      if (!response.ok || data.success !== true) throw new Error('Não foi possível atualizar o destino.');
      await loadData();
    } catch (toggleError) {
      toast.error(toggleError instanceof Error ? toggleError.message : 'Falha ao atualizar o destino.');
    } finally {
      setWorkingId(null);
    }
  };

  const testDestination = async (destination: TelegramDestination) => {
    setWorkingId(destination.id);
    try {
      const response = await authFetch(`/api/bot/telegram/destinations/${encodeURIComponent(destination.id)}/test`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok || data.success !== true) throw new Error(data.receipt?.reason || data.error || 'Falha no teste de envio.');
      toast.success(`Mensagem de teste enviada para ${destination.name}.`);
      await loadData();
    } catch (testError) {
      toast.error(testError instanceof Error ? testError.message : 'Falha no teste de envio.');
      await loadData();
    } finally {
      setWorkingId(null);
    }
  };

  const deleteDestination = async (destination: TelegramDestination) => {
    if (!window.confirm(`Excluir o destino "${destination.name}"?`)) return;
    setWorkingId(destination.id);
    try {
      const response = await authFetch(`/api/bot/telegram/destinations/${encodeURIComponent(destination.id)}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok || data.success !== true) throw new Error('Não foi possível excluir o destino.');
      if (editingId === destination.id) resetForm();
      toast.success('Destino excluído.');
      await loadData();
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : 'Falha ao excluir o destino.');
    } finally {
      setWorkingId(null);
    }
  };

  const toggleCategory = (category: AlertCategory) => {
    setDraft(current => ({
      ...current,
      categories: current.categories.includes(category)
        ? current.categories.filter(item => item !== category)
        : [...current.categories, category]
    }));
  };

  if (loading && !destinations.length) return <LoadingState label="Carregando Destinos Telegram..." />;
  if (error && !destinations.length) return <ErrorState title="Não foi possível carregar os destinos" action={<AndrosButton onClick={() => void loadData()}><RefreshCw size={15} /> Tentar novamente</AndrosButton>} />;

  return (
    <div className="space-y-4 pb-3">
      <SectionHeader
        title="Destinos Telegram"
        action={<AndrosButton onClick={() => void loadData()} disabled={loading} aria-label="Atualizar destinos"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /></AndrosButton>}
      />
      <AndrosCard className="space-y-2 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ads-text)]">
          <MessageCircle size={16} className="text-[var(--ads-gold)]" />
          <span>{configured ? 'Bot Andros configurado no backend' : 'Token do bot não configurado no backend'}</span>
        </div>
        <p className="text-xs leading-5 text-[var(--ads-text-muted)]">
          Adicione o bot às conversas e conceda permissão para publicar em grupos ou canais. Em grupos, um administrador autorizado pode usar <code>/chatid</code> para obter o ID.
        </p>
      </AndrosCard>

      <AndrosCard className="p-4">
        <form className="space-y-4" onSubmit={saveDestination}>
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[var(--ads-text)]">{editingId ? 'Editar destino' : 'Cadastrar destino'}</h3>
            {editingId && <AndrosButton onClick={resetForm} aria-label="Cancelar edição"><X size={15} /></AndrosButton>}
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label className="space-y-1.5 text-xs font-medium text-[var(--ads-text-muted)]">
              Nome do destino
              <AndrosInput value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} maxLength={60} required placeholder="Ex.: Grupo Radar Spot" />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-[var(--ads-text-muted)]">
              Chat ID ou @username do canal
              <AndrosInput value={draft.chatId} onChange={event => setDraft({ ...draft, chatId: event.target.value })} maxLength={40} required placeholder="Ex.: -1001234567890" />
            </label>
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-xs font-semibold text-[var(--ads-text-muted)]">Categorias recebidas</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {CATEGORY_META.map(category => (
                <label key={category.id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-[var(--ads-border)] px-3 text-xs text-[var(--ads-text)]">
                  <input type="checkbox" checked={draft.categories.includes(category.id)} onChange={() => toggleCategory(category.id)} className="h-4 w-4 accent-[var(--ads-gold)]" />
                  {category.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ads-border)] pt-3">
            <label className="flex min-h-11 items-center gap-3 text-xs font-medium text-[var(--ads-text)]">
              Ativar destino
              <Switch checked={draft.enabled} onCheckedChange={enabled => setDraft({ ...draft, enabled })} />
            </label>
            <AndrosButton type="submit" tone="primary" disabled={saving}>
              {saving ? <LoaderCircle size={16} className="animate-spin" /> : editingId ? <Check size={16} /> : <Plus size={16} />}
              {editingId ? 'Salvar alterações' : 'Adicionar destino'}
            </AndrosButton>
          </div>
        </form>
      </AndrosCard>

      <div className="space-y-3">
        {destinations.length === 0 ? (
          <EmptyState title="Nenhum destino cadastrado" description="Cadastre uma conversa privada, grupo ou canal para começar a distribuir os alertas." />
        ) : destinations.map(destination => {
          const recent = (recentByDestination.get(destination.id) || []).slice(0, 3);
          const busy = workingId === destination.id;
          return (
            <AndrosCard key={destination.id} className="space-y-3 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="break-words text-sm font-semibold text-[var(--ads-text)]">{destination.name}</h3>
                    <AndrosBadge variant="outline" className={destination.enabled ? 'text-[var(--ads-positive)]' : 'text-[var(--ads-text-muted)]'}>{destination.enabled ? 'Ativo' : 'Inativo'}</AndrosBadge>
                    {destination.legacy && <AndrosBadge variant="outline">Principal</AndrosBadge>}
                  </div>
                  <p className="break-all font-mono text-xs text-[var(--ads-text-muted)]">{destination.chatId}</p>
                </div>
                <div className="flex items-center gap-1">
                  <Switch checked={destination.enabled} onCheckedChange={enabled => void toggleDestination(destination, enabled)} disabled={busy} aria-label={`Ativar ${destination.name}`} />
                  <AndrosButton onClick={() => void testDestination(destination)} disabled={busy} aria-label={`Testar envio para ${destination.name}`} title="Testar envio">
                    {busy ? <LoaderCircle size={15} className="animate-spin" /> : <Send size={15} />}
                  </AndrosButton>
                  <AndrosButton onClick={() => beginEdit(destination)} disabled={busy} aria-label={`Editar ${destination.name}`} title="Editar"><Pencil size={15} /></AndrosButton>
                  <AndrosButton tone="danger" onClick={() => void deleteDestination(destination)} disabled={busy} aria-label={`Excluir ${destination.name}`} title="Excluir"><Trash2 size={15} /></AndrosButton>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CATEGORY_META.filter(category => destination.categories.includes(category.id)).map(category => (
                  <AndrosBadge key={category.id} variant="secondary" className="text-[10px]">{category.label}</AndrosBadge>
                ))}
                {!destination.categories.length && <span className="text-xs text-[var(--ads-text-muted)]">Nenhuma categoria selecionada</span>}
              </div>

              <div className="border-t border-[var(--ads-border)] pt-2">
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--ads-text-muted)]"><Clock3 size={13} /> Entregas recentes</p>
                {recent.length ? (
                  <ul className="space-y-1.5">
                    {recent.map((delivery, index) => (
                      <li key={`${delivery.at}-${delivery.phase}-${index}`} className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="flex items-center gap-1.5 text-[var(--ads-text-muted)]">
                          {delivery.status === 'SENT' ? <Check size={13} className="text-[var(--ads-positive)]" /> : <CircleAlert size={13} className={delivery.status === 'UNCERTAIN' ? 'text-[var(--ads-text-muted)]' : 'text-[var(--ads-negative)]'} />}
                          {delivery.phase}{delivery.status === 'UNCERTAIN' ? ' (entrega incerta)' : ''}
                        </span>
                        <span className="text-[var(--ads-text-muted)]">{formatTime(delivery.at)}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-xs text-[var(--ads-text-muted)]">Ainda sem entregas registradas.</p>}
              </div>
            </AndrosCard>
          );
        })}
      </div>
    </div>
  );
};
