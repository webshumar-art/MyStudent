import React, { useEffect, useState } from 'react';
import { ShieldAlert, Undo2 } from 'lucide-react';
import { Modal } from '../../components/ui/Modal.tsx';
import { Select } from '../../components/ui/FormControls.tsx';
import { apiFetch } from '../../lib/api.ts';
import { useToast } from '../../contexts/ToastContext.tsx';
import type {
  AdminPartyReportRow,
  AdminPartyRoomRow,
  AdminPartySanctionRow,
  PartySanctionType,
} from '../../types/party.ts';

export interface PartyRoomDetailPayload {
  room: {
    id: string;
    code: string;
    name: string;
    visibility: string;
    status: string;
    maxPlayers: number;
    totalRounds: number;
    currentRound: number;
    currentGame: string | null;
    phase: string;
    voiceEnabled: boolean;
    allowSpectators: boolean;
    rewardsGranted: boolean;
    createdAt: string;
    updatedAt: string;
  };
  players: Array<{
    userId: string;
    displayName: string;
    username: string | null;
    role: string;
    status: string;
    score: number;
    roundWins: number;
    mvpScore: number;
    mutedByMod: boolean;
    joinedAt: string;
  }>;
  rounds: Array<{
    id: string;
    roundNumber: number;
    gameType: string;
    status: string;
    startedAt: string;
    revealedAt: string | null;
  }>;
  reports: Array<{ id: string; reason: string; targetType: string; status: string; createdAt: string }>;
  events: Array<{ id: string; category: string; severity: string; message: string; createdAt: string }>;
}

export interface PartyPlayerDetailPayload {
  player: {
    userId: string;
    displayName: string;
    username: string | null;
    email: string;
    role: string;
    accountStatus: string;
    level: number;
    xp: number;
    studyCoins: number;
    totalMatches: number;
    totalWins: number;
    totalMvp: number;
    totalPoints: number;
    unlockedCosmetics: string[];
  };
  recentMatches: Array<{
    roomId: string;
    roomCode: string;
    roomName: string;
    status: string;
    score: number;
    roundWins: number;
    joinedAt: string;
  }>;
  reportsReceived: Array<{
    id: string;
    targetType: string;
    reason: string;
    status: string;
    createdAt: string;
  }>;
  sanctions: AdminPartySanctionRow[];
}

export function PartyRoomDetailModal({
  roomId,
  onClose,
}: {
  roomId: string | null;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [detail, setDetail] = useState<PartyRoomDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!roomId) {
      setDetail(null);
      return;
    }
    setLoading(true);
    void apiFetch<PartyRoomDetailPayload>(`/api/admin/party/rooms/${roomId}`)
      .then(setDetail)
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'No se pudo cargar la sala.', 'error');
        onClose();
      })
      .finally(() => setLoading(false));
  }, [roomId, onClose, showToast]);

  return (
    <Modal
      open={Boolean(roomId)}
      onClose={onClose}
      title={detail ? `Sala ${detail.room.name} (${detail.room.code})` : 'Detalle de sala Party'}
      subtitle={
        detail
          ? `${detail.room.visibility} · ${detail.room.status} · Ronda ${detail.room.currentRound}/${detail.room.totalRounds}`
          : undefined
      }
      maxWidthClass="max-w-3xl"
    >
      {loading || !detail ? (
        <p className="text-xs text-slate-500 py-6 text-center">Cargando información de sala...</p>
      ) : (
        <div className="space-y-5 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="ms-surface rounded-2xl p-3">
              <p className="text-slate-500">Estado</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5">{detail.room.status}</p>
            </div>
            <div className="ms-surface rounded-2xl p-3">
              <p className="text-slate-500">Minijuego actual</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                {detail.room.currentGame || 'Sin iniciar'}
              </p>
            </div>
            <div className="ms-surface rounded-2xl p-3">
              <p className="text-slate-500">Voz / Espectadores</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                {detail.room.voiceEnabled ? 'Voz Sí' : 'Voz No'} ·{' '}
                {detail.room.allowSpectators ? 'Espect. Sí' : 'Sin espect.'}
              </p>
            </div>
            <div className="ms-surface rounded-2xl p-3">
              <p className="text-slate-500">Recompensas</p>
              <p className="font-bold text-slate-900 dark:text-white mt-0.5">
                {detail.room.rewardsGranted ? 'Entregadas' : 'Pendientes'}
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="font-semibold text-slate-900 dark:text-white">
              Participantes ({detail.players.length})
            </h4>
            <div className="overflow-x-auto rounded-2xl border border-slate-200/70 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/70 dark:bg-slate-900/60 text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Jugador</th>
                    <th className="px-3 py-2">Rol</th>
                    <th className="px-3 py-2">Estado</th>
                    <th className="px-3 py-2">Puntos</th>
                    <th className="px-3 py-2">Rondas G</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {detail.players.map((p) => (
                    <tr key={p.userId}>
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-white">
                        {p.displayName} {p.username ? `(@${p.username})` : ''}
                      </td>
                      <td className="px-3 py-2 font-mono">{p.role}</td>
                      <td className="px-3 py-2">{p.status}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">{p.score}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">{p.roundWins}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h4 className="font-semibold text-slate-900 dark:text-white">
                Rondas ({detail.rounds.length})
              </h4>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {detail.rounds.length === 0 ? (
                  <p className="text-slate-400">Sin rondas iniciadas.</p>
                ) : (
                  detail.rounds.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl ms-surface px-3 py-2 flex items-center justify-between"
                    >
                      <span>
                        Ronda #{r.roundNumber} · <strong>{r.gameType}</strong>
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">{r.status}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="font-semibold text-slate-900 dark:text-white">
                Reportes y eventos ({detail.reports.length + detail.events.length})
              </h4>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {detail.reports.map((rp) => (
                  <div
                    key={rp.id}
                    className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/20 px-3 py-2"
                  >
                    <p className="font-semibold text-rose-700 dark:text-rose-300">
                      Reporte ({rp.status}): {rp.reason}
                    </p>
                  </div>
                ))}
                {detail.events.map((ev) => (
                  <div key={ev.id} className="rounded-xl ms-surface px-3 py-2">
                    <p className="text-slate-700 dark:text-slate-200">{ev.message}</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {ev.category} · {new Date(ev.createdAt).toLocaleString('es-ES')}
                    </p>
                  </div>
                ))}
                {detail.reports.length === 0 && detail.events.length === 0 && (
                  <p className="text-slate-400">Sin reportes ni eventos registrados.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function ConfirmPartyRoomActionModal({
  target,
  onClose,
  onCompleted,
}: {
  target: { room: AdminPartyRoomRow; action: 'close' | 'finish' } | null;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const { showToast } = useToast();
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (target) setReason('');
  }, [target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || !reason.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/party/rooms/${target.room.id}/${target.action}`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      showToast(
        target.action === 'close' ? 'Sala cerrada administrativamente.' : 'Partida finalizada administrativamente.',
        'success'
      );
      onCompleted();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo completar la acción.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title={target?.action === 'close' ? 'Cerrar sala Party' : 'Finalizar partida activa'}
      subtitle={target ? `${target.room.name} (${target.room.code})` : undefined}
    >
      {target && (
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <p className="text-slate-600 dark:text-slate-300">
            {target.action === 'close'
              ? 'Se expulsará de la sala a todos los jugadores conectados y quedará cerrada de forma permanente.'
              : 'Se finalizará inmediatamente la partida en curso y la sala pasará al estado FINISHED.'}
          </p>
          <label className="block space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Motivo obligatorio (se registra en auditoría)
            </span>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej: Sala bloqueada por desconexión o incidencia de moderación..."
              className="w-full rounded-2xl ms-surface-inset px-3.5 py-2.5 text-sm"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="ms-surface-inset rounded-xl px-4 py-2 font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !reason.trim()}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 font-semibold disabled:opacity-50"
            >
              {submitting ? 'Aplicando...' : 'Confirmar acción'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function PartyPlayerDetailModal({
  userId,
  isAdmin,
  onClose,
  onOpenSanction,
  onUpdated,
}: {
  userId: string | null;
  isAdmin: boolean;
  onClose: () => void;
  onOpenSanction: (userId: string, displayName: string) => void;
  onUpdated: () => void;
}) {
  const { showToast } = useToast();
  const [detail, setDetail] = useState<PartyPlayerDetailPayload | null>(null);
  const [loading, setLoading] = useState(false);

  const loadDetail = () => {
    if (!userId) return;
    setLoading(true);
    void apiFetch<PartyPlayerDetailPayload>(`/api/admin/party/players/${userId}`)
      .then(setDetail)
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'No se pudo cargar jugador.', 'error');
        onClose();
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!userId) {
      setDetail(null);
      return;
    }
    loadDetail();
  }, [userId]);

  const handleRevoke = async (sanctionId: string) => {
    try {
      await apiFetch(`/api/admin/party/sanctions/${sanctionId}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Revocación desde panel Party Admin' }),
      });
      showToast('Sanción revocada.', 'success');
      loadDetail();
      onUpdated();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo revocar.', 'error');
    }
  };

  return (
    <Modal
      open={Boolean(userId)}
      onClose={onClose}
      title={detail ? `Jugador Party · ${detail.player.displayName}` : 'Detalle de jugador Party'}
      subtitle={detail ? `${detail.player.email} · Nv. ${detail.player.level}` : undefined}
      maxWidthClass="max-w-3xl"
    >
      {loading || !detail ? (
        <p className="text-xs text-slate-500 py-6 text-center">Cargando ficha del jugador...</p>
      ) : (
        <div className="space-y-5 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="ms-surface rounded-2xl p-3">
              <p className="text-slate-500">Partidas / Victorias</p>
              <p className="font-mono text-base font-bold tabular-nums mt-0.5">
                {detail.player.totalMatches} / {detail.player.totalWins}
              </p>
            </div>
            <div className="ms-surface rounded-2xl p-3">
              <p className="text-slate-500">MVPs / Puntos</p>
              <p className="font-mono text-base font-bold tabular-nums mt-0.5">
                {detail.player.totalMvp} / {detail.player.totalPoints}
              </p>
            </div>
            <div className="ms-surface rounded-2xl p-3">
              <p className="text-slate-500">Study Coins / XP</p>
              <p className="font-mono text-base font-bold tabular-nums mt-0.5">
                {detail.player.studyCoins} / {detail.player.xp}
              </p>
            </div>
            <div className="ms-surface rounded-2xl p-3">
              <p className="text-slate-500">Cosméticos</p>
              <p className="font-mono text-base font-bold tabular-nums mt-0.5">
                {detail.player.unlockedCosmetics.length}
              </p>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onOpenSanction(detail.player.userId, detail.player.displayName)}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 font-semibold inline-flex items-center gap-1.5"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>Aplicar sanción Party</span>
            </button>
          </div>

          <div className="space-y-2">
            <h4 className="font-semibold text-slate-900 dark:text-white">
              Sanciones Party ({detail.sanctions.length})
            </h4>
            {detail.sanctions.length === 0 ? (
              <p className="text-slate-400">Sin sanciones registradas.</p>
            ) : (
              <div className="space-y-2 max-h-44 overflow-y-auto">
                {detail.sanctions.map((s) => (
                  <div
                    key={s.id}
                    className="ms-surface rounded-2xl p-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {s.sanctionType} · {s.isActive ? 'Activa' : 'Revocada/Expirada'}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">{s.reason}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {new Date(s.createdAt).toLocaleString('es-ES')}
                        {s.expiresAt ? ` · Expira: ${new Date(s.expiresAt).toLocaleString('es-ES')}` : ''}
                      </p>
                    </div>
                    {s.isActive && isAdmin && (
                      <button
                        type="button"
                        onClick={() => void handleRevoke(s.id)}
                        className="ms-surface-inset rounded-xl px-3 py-1.5 font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1 shrink-0"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        <span>Revocar</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h4 className="font-semibold text-slate-900 dark:text-white">Últimas salas</h4>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {detail.recentMatches.map((m) => (
                  <div key={`${m.roomId}-${m.joinedAt}`} className="ms-surface rounded-xl px-3 py-2 flex justify-between">
                    <span className="truncate">
                      {m.roomName} ({m.roomCode})
                    </span>
                    <span className="font-mono tabular-nums text-blue-600">{m.score} pts</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold text-slate-900 dark:text-white">Reportes recibidos</h4>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {detail.reportsReceived.length === 0 ? (
                  <p className="text-slate-400">Sin reportes en contra.</p>
                ) : (
                  detail.reportsReceived.map((r) => (
                    <div key={r.id} className="ms-surface rounded-xl px-3 py-2">
                      <p className="font-semibold">{r.status} · {r.targetType}</p>
                      <p className="text-slate-500">{r.reason}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function IssuePartySanctionModal({
  target,
  isAdmin,
  onClose,
  onIssued,
}: {
  target: { userId: string; displayName: string } | null;
  isAdmin: boolean;
  onClose: () => void;
  onIssued: () => void;
}) {
  const { showToast } = useToast();
  const [sanctionType, setSanctionType] = useState<PartySanctionType>('WARNING');
  const [durationHours, setDurationHours] = useState<string>('24');
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (target) {
      setSanctionType('WARNING');
      setDurationHours('24');
      setReason('');
      setDetails('');
    }
  }, [target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || !reason.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/party/players/${target.userId}/sanctions`, {
        method: 'POST',
        body: JSON.stringify({
          sanctionType,
          reason: reason.trim(),
          details: details.trim(),
          durationHours:
            sanctionType === 'WARNING' || !durationHours ? null : Number(durationHours),
        }),
      });
      showToast('Sanción Party aplicada y notificada.', 'success');
      onIssued();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo aplicar la sanción.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title="Aplicar sanción en MyStudent Party"
      subtitle={target ? `Jugador: ${target.displayName}` : undefined}
    >
      {target && (
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Tipo de sanción"
              value={sanctionType}
              onChange={(val) => setSanctionType(val as PartySanctionType)}
              options={[
                { value: 'WARNING', label: 'Advertencia formal' },
                { value: 'CHAT_MUTE', label: 'Silencio de chat en Party' },
                { value: 'VOICE_MUTE', label: 'Silencio de voz en Party' },
                ...(isAdmin
                  ? [{ value: 'PARTY_SUSPENSION', label: 'Suspensión temporal de MyStudent Party' }]
                  : []),
              ]}
            />

            {sanctionType !== 'WARNING' && (
              <label className="space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Duración (horas, vacío = indefinida)
                </span>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={durationHours}
                  onChange={(e) => setDurationHours(e.target.value)}
                  className="w-full rounded-xl ms-surface-inset px-3 py-2.5 text-xs tabular-nums"
                />
              </label>
            )}
          </div>

          <label className="block space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Motivo obligatorio
            </span>
            <input
              type="text"
              required
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej: Spam reiterado o lenguaje inapropiado en sala"
              className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Detalles internos (opcional)
            </span>
            <textarea
              rows={2}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              className="w-full rounded-xl ms-surface-inset px-3.5 py-2 text-xs"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="ms-surface-inset rounded-xl px-4 py-2 font-semibold">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !reason.trim()}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 font-semibold disabled:opacity-50"
            >
              {submitting ? 'Aplicando...' : 'Aplicar sanción'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function EconomyAdjustModal({
  target,
  onClose,
  onSaved,
}: {
  target: { userId: string; displayName: string } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { showToast } = useToast();
  const [coinsDelta, setCoinsDelta] = useState(0);
  const [xpDelta, setXpDelta] = useState(0);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (target) {
      setCoinsDelta(0);
      setXpDelta(0);
      setReason('');
    }
  }, [target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || !reason.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/admin/party/economy/adjust', {
        method: 'POST',
        body: JSON.stringify({
          userId: target.userId,
          coinsDelta,
          xpDelta,
          reason: reason.trim(),
        }),
      });
      showToast('Ajuste económico auditado y aplicado.', 'success');
      onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo aplicar el ajuste.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={Boolean(target)}
      onClose={onClose}
      title="Ajuste manual de XP / Study Coins"
      subtitle={target ? `Jugador: ${target.displayName}` : undefined}
    >
      {target && (
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Delta Study Coins (-2000 a +2000)
              </span>
              <input
                type="number"
                min={-2000}
                max={2000}
                value={coinsDelta}
                onChange={(e) => setCoinsDelta(Number(e.target.value))}
                className="w-full rounded-xl ms-surface-inset px-3 py-2.5 text-sm tabular-nums"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Delta XP (-5000 a +5000)
              </span>
              <input
                type="number"
                min={-5000}
                max={5000}
                value={xpDelta}
                onChange={(e) => setXpDelta(Number(e.target.value))}
                className="w-full rounded-xl ms-surface-inset px-3 py-2.5 text-sm tabular-nums"
              />
            </label>
          </div>
          <label className="block space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Justificación obligatoria
            </span>
            <input
              type="text"
              required
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej: Compensación por incidencia técnica en torneo"
              className="w-full rounded-xl ms-surface-inset px-3.5 py-2.5 text-sm"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="ms-surface-inset rounded-xl px-4 py-2 font-semibold">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !reason.trim() || (coinsDelta === 0 && xpDelta === 0)}
              className="liquid-btn-primary rounded-xl px-4 py-2 font-semibold disabled:opacity-50"
            >
              {submitting ? 'Guardando...' : 'Aplicar ajuste'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function ResolvePartyReportModal({
  report,
  isAdmin,
  onClose,
  onResolved,
}: {
  report: AdminPartyReportRow | null;
  isAdmin: boolean;
  onClose: () => void;
  onResolved: () => void;
}) {
  const { showToast } = useToast();
  const [status, setStatus] = useState<'IN_REVIEW' | 'RESOLVED' | 'DISMISSED'>('RESOLVED');
  const [resolutionNote, setResolutionNote] = useState('');
  const [sanctionType, setSanctionType] = useState<'' | PartySanctionType>('');
  const [sanctionDurationHours, setSanctionDurationHours] = useState(24);
  const [closeRoom, setCloseRoom] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (report) {
      setStatus(report.status === 'OPEN' ? 'RESOLVED' : (report.status as 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED'));
      setResolutionNote(report.resolutionNote || '');
      setSanctionType('');
      setSanctionDurationHours(24);
      setCloseRoom(false);
    }
  }, [report]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!report) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/admin/party/reports/${report.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          resolutionNote: resolutionNote.trim(),
          sanctionType: sanctionType || undefined,
          sanctionDurationHours: sanctionType ? sanctionDurationHours : undefined,
          closeRoom,
        }),
      });
      showToast('Reporte de Party actualizado.', 'success');
      onResolved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo resolver el reporte.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={Boolean(report)}
      onClose={onClose}
      title="Gestionar reporte de MyStudent Party"
      subtitle={report ? `${report.targetType} · Reportado por ${report.reporterName}` : undefined}
    >
      {report && (
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="ms-surface rounded-2xl p-3 space-y-1">
            <p className="font-semibold text-slate-900 dark:text-white">{report.reason}</p>
            {report.details && <p className="text-slate-600 dark:text-slate-300">{report.details}</p>}
            {report.targetUserName && (
              <p className="text-slate-500">Jugador señalado: {report.targetUserName}</p>
            )}
            {report.roomCode && (
              <p className="text-slate-500">Sala: {report.roomName} ({report.roomCode})</p>
            )}
          </div>

          <Select
            label="Resolución"
            value={status}
            onChange={(val) => setStatus(val as 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED')}
            options={[
              { value: 'IN_REVIEW', label: 'En revisión' },
              { value: 'RESOLVED', label: 'Resuelto' },
              { value: 'DISMISSED', label: 'Desestimado' },
            ]}
          />

          {report.targetUserId && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Select
                label="Sanción adicional (opcional)"
                value={sanctionType}
                onChange={(val) => setSanctionType(val as '' | PartySanctionType)}
                options={[
                  { value: '', label: 'Sin sanción adicional' },
                  { value: 'WARNING', label: 'Advertencia' },
                  { value: 'CHAT_MUTE', label: 'Silencio de chat' },
                  { value: 'VOICE_MUTE', label: 'Silencio de voz' },
                  ...(isAdmin ? [{ value: 'PARTY_SUSPENSION', label: 'Suspensión Party' }] : []),
                ]}
              />
              {sanctionType && sanctionType !== 'WARNING' && (
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">Duración (h)</span>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={sanctionDurationHours}
                    onChange={(e) => setSanctionDurationHours(Number(e.target.value))}
                    className="w-full rounded-xl ms-surface-inset px-3 py-2.5 text-xs tabular-nums"
                  />
                </label>
              )}
            </div>
          )}

          {report.roomId && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={closeRoom}
                onChange={(e) => setCloseRoom(e.target.checked)}
              />
              <span>Cerrar también la sala asociada ({report.roomCode || 'Sala'})</span>
            </label>
          )}

          <label className="block space-y-1">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Nota de resolución</span>
            <textarea
              rows={2}
              value={resolutionNote}
              onChange={(e) => setResolutionNote(e.target.value)}
              className="w-full rounded-xl ms-surface-inset px-3.5 py-2 text-xs"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="ms-surface-inset rounded-xl px-4 py-2 font-semibold">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="liquid-btn-primary rounded-xl px-4 py-2 font-semibold"
            >
              {submitting ? 'Guardando...' : 'Guardar decisión'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
