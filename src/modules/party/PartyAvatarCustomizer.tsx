import { useState } from 'react';
import { Award, Check, Coins, Lock, Palette, Sparkles, Trophy } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import { PartyAvatar2D } from './PartyAvatar2D.tsx';
import type { PartyAvatarConfig, PartyProfileStatsResponse } from '../../types/party.ts';

const SKIN_TONES = ['#FDE2CE', '#F5C6A5', '#D99B72', '#A86D44', '#6D4226', '#462819'];
const HAIR_COLORS = ['#1E293B', '#4B2E1E', '#B45309', '#DC2626', '#2563EB', '#7C3AED', '#E2E8F0'];
const OUTFIT_COLORS = ['#2563EB', '#0EA5E9', '#10B981', '#F59E0B', '#EC4899', '#6366F1', '#334155'];

const HAIR_LABELS: Record<PartyAvatarConfig['hairStyle'], string> = {
  short_wave: 'Corto ondulado',
  spiky: 'Puntas',
  bob_cut: 'Media melena',
  long_straight: 'Largo liso',
  buzz_fade: 'Degradado',
  curly_puff: 'Rizos (Armario)',
  ponytail: 'Coleta (Armario)',
  beanie: 'Gorro (1ª Victoria)',
};

const OUTFIT_LABELS: Record<PartyAvatarConfig['outfit'], string> = {
  hoodie: 'Sudadera',
  tshirt: 'Camiseta',
  sweater: 'Jersey',
  tracksuit: 'Chándal',
  varsity: 'Varsity (Armario)',
  blazer: 'Blazer (Armario)',
};

const ACCESSORY_LABELS: Record<PartyAvatarConfig['accessory'], string> = {
  none: 'Ninguno',
  cap: 'Gorra',
  star_pin: 'Pin estrella',
  glasses: 'Gafas (Armario)',
  headphones: 'Auriculares (Armario)',
  crown: 'Corona (MVP)',
};

const EXPRESSION_LABELS: Record<PartyAvatarConfig['expression'], string> = {
  smile: 'Sonrisa',
  wink: 'Guiño',
  focused: 'Concentrado',
  cheer: 'Entusiasta',
  cool: 'Segura (Armario)',
};

const BG_LABELS: Record<PartyAvatarConfig['bgStyle'], string> = {
  ice: 'Azul hielo',
  cobalt: 'Cobalto',
  mint: 'Menta',
  sunset: 'Atardecer',
  aurora: 'Aurora (Armario)',
  gold: 'Dorado (Armario)',
};

interface PartyAvatarCustomizerProps {
  profileStats: PartyProfileStatsResponse;
  onUpdated: () => void;
}

export function PartyAvatarCustomizer({ profileStats, onUpdated }: PartyAvatarCustomizerProps) {
  const { showToast } = useToast();
  const [draft, setDraft] = useState<PartyAvatarConfig>(profileStats.avatarConfig);
  const [saving, setSaving] = useState(false);
  const [buyingSlug, setBuyingSlug] = useState<string | null>(null);

  const unlockedSet = new Set(profileStats.unlockedCosmetics);
  const lockedLookup = new Map(
    profileStats.cosmeticsCatalog.map((item) => [`${item.category}:${item.itemKey}`, item])
  );

  const isOptionUnlocked = (category: string, key: string) => {
    const item = lockedLookup.get(`${category}:${key}`);
    return !item || item.unlocked || unlockedSet.has(item.slug);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await apiFetch('/api/party/profile/avatar', {
        method: 'POST',
        body: JSON.stringify(draft),
      });
      showToast('Avatar 2D guardado.', 'success');
      onUpdated();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar el avatar.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleBuyCosmetic = async (slug: string) => {
    setBuyingSlug(slug);
    try {
      const res = await apiFetch<{ itemName: string }>('/api/party/profile/cosmetics/unlock', {
        method: 'POST',
        body: JSON.stringify({ slug }),
      });
      showToast(`Desbloqueado: ${res.itemName}`, 'success');
      onUpdated();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo desbloquear.', 'error');
    } finally {
      setBuyingSlug(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Live 2D Studio */}
      <div className="lg:col-span-7 ms-surface rounded-3xl p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <PartyAvatar2D config={draft} size="xl" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {profileStats.displayName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Nv. {profileStats.level} · {profileStats.rankTitle} · {profileStats.studyCoins} Study Coins
              </p>
              <div className="mt-2 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                <span>{profileStats.totalMatches} partidas</span>
                <span>·</span>
                <span>{profileStats.totalWins} victorias</span>
                <span>·</span>
                <span>{profileStats.totalMvp} MVP</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="liquid-btn-primary rounded-2xl px-4 py-2.5 min-h-[42px] text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
          >
            <Check className="w-4 h-4" />
            <span>{saving ? 'Guardando...' : 'Guardar avatar'}</span>
          </button>
        </div>

        {/* Color Swatches */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Tono de piel</p>
            <div className="flex flex-wrap gap-2">
              {SKIN_TONES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Tono ${hex}`}
                  onClick={() => setDraft((d) => ({ ...d, skinTone: hex }))}
                  style={{ backgroundColor: hex }}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    draft.skinTone === hex
                      ? 'border-blue-600 scale-110'
                      : 'border-white dark:border-slate-700'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Color de pelo</p>
            <div className="flex flex-wrap gap-2">
              {HAIR_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Pelo ${hex}`}
                  onClick={() => setDraft((d) => ({ ...d, hairColor: hex }))}
                  style={{ backgroundColor: hex }}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    draft.hairColor === hex
                      ? 'border-blue-600 scale-110'
                      : 'border-white dark:border-slate-700'
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Color de ropa</p>
            <div className="flex flex-wrap gap-2">
              {OUTFIT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Ropa ${hex}`}
                  onClick={() => setDraft((d) => ({ ...d, outfitColor: hex }))}
                  style={{ backgroundColor: hex }}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    draft.outfitColor === hex
                      ? 'border-blue-600 scale-110'
                      : 'border-white dark:border-slate-700'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Selectors */}
        <div className="space-y-4">
          <SelectorRow
            title="Peinado"
            options={Object.entries(HAIR_LABELS)}
            selected={draft.hairStyle}
            isUnlocked={(k) => isOptionUnlocked('HAIR', k)}
            onSelect={(k) => setDraft((d) => ({ ...d, hairStyle: k as PartyAvatarConfig['hairStyle'] }))}
          />
          <SelectorRow
            title="Atuendo"
            options={Object.entries(OUTFIT_LABELS)}
            selected={draft.outfit}
            isUnlocked={(k) => isOptionUnlocked('OUTFIT', k)}
            onSelect={(k) => setDraft((d) => ({ ...d, outfit: k as PartyAvatarConfig['outfit'] }))}
          />
          <SelectorRow
            title="Accesorio"
            options={Object.entries(ACCESSORY_LABELS)}
            selected={draft.accessory}
            isUnlocked={(k) => isOptionUnlocked('ACCESSORY', k)}
            onSelect={(k) => setDraft((d) => ({ ...d, accessory: k as PartyAvatarConfig['accessory'] }))}
          />
          <SelectorRow
            title="Expresión"
            options={Object.entries(EXPRESSION_LABELS)}
            selected={draft.expression}
            isUnlocked={(k) => isOptionUnlocked('EXPRESSION', k)}
            onSelect={(k) => setDraft((d) => ({ ...d, expression: k as PartyAvatarConfig['expression'] }))}
          />
          <SelectorRow
            title="Fondo de tarjeta"
            options={Object.entries(BG_LABELS)}
            selected={draft.bgStyle}
            isUnlocked={(k) => isOptionUnlocked('BG', k)}
            onSelect={(k) => setDraft((d) => ({ ...d, bgStyle: k as PartyAvatarConfig['bgStyle'] }))}
          />
        </div>
      </div>

      {/* Right: Cosmetics Wardrobe & Party Ranking */}
      <div className="lg:col-span-5 space-y-6">
        <div className="ms-surface rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-blue-600" />
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Armario Cosmético (Sin ventajas)
              </h3>
            </div>
            <span className="text-xs font-semibold text-blue-700 dark:text-blue-300 inline-flex items-center gap-1 tabular-nums">
              <Coins className="w-3.5 h-3.5" />
              {profileStats.studyCoins}
            </span>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {profileStats.cosmeticsCatalog.map((item) => (
              <div
                key={item.slug}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {item.name}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {item.description}
                  </p>
                </div>
                {item.unlocked ? (
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 inline-flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    Tuyo
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={buyingSlug === item.slug}
                    onClick={() => handleBuyCosmetic(item.slug)}
                    className="rounded-xl ms-surface-inset px-3 py-1.5 min-h-[34px] text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-slate-800 shrink-0 inline-flex items-center gap-1 tabular-nums"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>{buyingSlug === item.slug ? '...' : `${item.priceCoins} c`}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="ms-surface rounded-3xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-amber-500" />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Ranking MyStudent Party
            </h3>
          </div>
          {profileStats.leaderboard.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              Completa la primera partida para inaugurar la clasificación.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {profileStats.leaderboard.map((row) => (
                <div
                  key={row.userId}
                  className="flex items-center justify-between gap-3 rounded-2xl bg-white/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 px-3 py-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 text-xs font-bold text-slate-500 tabular-nums">
                      #{row.rank}
                    </span>
                    <PartyAvatar2D config={row.avatarConfig} size="xs" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {row.displayName}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {row.totalWins} victorias · {row.totalMvp} MVP
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold text-blue-600 dark:text-blue-400 tabular-nums">
                      {row.totalPoints} pts
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SelectorRow({
  title,
  options,
  selected,
  isUnlocked,
  onSelect,
}: {
  title: string;
  options: Array<[string, string]>;
  selected: string;
  isUnlocked: (key: string) => boolean;
  onSelect: (key: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{title}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([key, label]) => {
          const unlocked = isUnlocked(key);
          const active = selected === key;
          return (
            <button
              key={key}
              type="button"
              disabled={!unlocked}
              onClick={() => onSelect(key)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 min-h-[36px] text-xs font-medium transition-colors ${
                active
                  ? 'liquid-btn-primary text-white shadow-xs'
                  : unlocked
                  ? 'ms-surface-inset text-slate-700 dark:text-slate-200 hover:bg-blue-50/80 dark:hover:bg-slate-800'
                  : 'border border-slate-200/70 dark:border-slate-800 text-slate-400 opacity-65 cursor-not-allowed'
              }`}
            >
              {!unlocked && <Lock className="w-3 h-3" />}
              <span>{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
