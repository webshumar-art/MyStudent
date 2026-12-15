import React, { useEffect, useRef } from 'react';
import type { QuizArenaPlayerState } from '../../types/quizArena.ts';

interface QuizRaceTrackCanvasProps {
  players: QuizArenaPlayerState[];
  currentUserId: string;
  isSpeedRound?: boolean;
}

export const QuizRaceTrackCanvas: React.FC<QuizRaceTrackCanvasProps> = ({
  players,
  currentUserId,
  isSpeedRound = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const smoothedProgressRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let startTime = performance.now();
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const render = (now: number) => {
      const elapsed = (now - startTime) / 1000;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Background gradient: retro futuristic sports arena track
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, '#0a0f1d');
      bgGrad.addColorStop(0.5, '#0f172a');
      bgGrad.addColorStop(1, '#081120');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      const activePlayers = players.filter(
        (p) => p.status === 'ACTIVE' || p.status === 'DISCONNECTED' || p.status === 'ELIMINATED'
      );
      const laneCount = Math.max(1, activePlayers.length);
      const laneHeight = height / laneCount;

      // Draw grid lines and lanes
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.12)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= laneCount; i++) {
        const y = i * laneHeight;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      // Track distance markers
      const trackStart = 64;
      const trackEnd = width - 70;
      const trackDistance = Math.max(100, trackEnd - trackStart);

      // Subtle track speed dashed lines
      const speedOffset = prefersReducedMotion ? 0 : (elapsed * (isSpeedRound ? 80 : 35)) % 40;
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.setLineDash([12, 18]);
      ctx.lineDashOffset = -speedOffset;
      for (let i = 0; i < laneCount; i++) {
        const y = i * laneHeight + laneHeight / 2;
        ctx.beginPath();
        ctx.moveTo(trackStart, y);
        ctx.lineTo(trackEnd, y);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // Finish line checkerboard banner
      const checkWidth = 14;
      const checkRows = Math.floor(height / 10);
      for (let r = 0; r < checkRows; r++) {
        ctx.fillStyle = r % 2 === 0 ? '#f8fafc' : '#0f172a';
        ctx.fillRect(trackEnd, r * 10, checkWidth / 2, 10);
        ctx.fillStyle = r % 2 === 1 ? '#f8fafc' : '#0f172a';
        ctx.fillRect(trackEnd + checkWidth / 2, r * 10, checkWidth / 2, 10);
      }
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('META', trackEnd + checkWidth / 2, 12);

      // Start line
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(trackStart, 0);
      ctx.lineTo(trackStart, height);
      ctx.stroke();

      // Render player runners
      activePlayers.forEach((player, idx) => {
        const targetProgress = Math.min(100, Math.max(0, player.raceProgress || 0));
        let curr = smoothedProgressRef.current.get(player.userId) ?? targetProgress;
        curr += (targetProgress - curr) * 0.12;
        smoothedProgressRef.current.set(player.userId, curr);

        const laneY = idx * laneHeight + laneHeight / 2;
        const progressPct = curr / 100;
        const x = trackStart + progressPct * trackDistance;
        const isMe = player.userId === currentUserId;

        // Player lane highlight if current user
        if (isMe) {
          ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
          ctx.fillRect(0, idx * laneHeight, width, laneHeight);
        }

        // Streak glow or speed booster flame
        if (player.streak >= 2 && !prefersReducedMotion) {
          ctx.save();
          const flameGradient = ctx.createRadialGradient(x - 14, laneY, 2, x - 14, laneY, 20);
          flameGradient.addColorStop(0, 'rgba(245, 158, 11, 0.6)');
          flameGradient.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = flameGradient;
          ctx.beginPath();
          ctx.arc(x - 14, laneY, 20, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Runner body: circle avatar capsule
        const avatarColor = player.avatarColor || (isMe ? '#2563EB' : '#10B981');
        const bobble = prefersReducedMotion ? 0 : Math.sin(elapsed * 6 + idx) * 2;

        ctx.save();
        ctx.shadowColor = isMe ? 'rgba(59, 130, 246, 0.8)' : 'rgba(0, 0, 0, 0.4)';
        ctx.shadowBlur = isMe ? 12 : 6;
        ctx.fillStyle = avatarColor;
        ctx.beginPath();
        ctx.arc(x, laneY + bobble, 15, 0, Math.PI * 2);
        ctx.fill();

        // Runner ring
        ctx.strokeStyle = isMe ? '#ffffff' : 'rgba(255, 255, 255, 0.6)';
        ctx.lineWidth = isMe ? 2.5 : 1.5;
        ctx.stroke();
        ctx.restore();

        // Avatar icon glyph inside
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const glyph =
          player.avatarId === 'fox'
            ? '🦊'
            : player.avatarId === 'panda'
            ? '🐼'
            : player.avatarId === 'rocket'
            ? '🚀'
            : player.avatarId === 'cat'
            ? '🐱'
            : player.avatarId === 'robot'
            ? '🤖'
            : '🦉';
        ctx.fillText(glyph, x, laneY + bobble);

        // Player Name & Points Badge
        ctx.font = isMe ? 'bold 11px sans-serif' : '10px sans-serif';
        ctx.fillStyle = isMe ? '#93c5fd' : '#cbd5e1';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        const nameText = isMe ? `Tú (${player.displayName})` : player.displayName;
        ctx.fillText(nameText, Math.min(x + 22, width - 110), laneY - 5);

        // Streak or score badge
        ctx.font = '9px monospace';
        ctx.fillStyle = player.streak >= 3 ? '#f59e0b' : '#94a3b8';
        const streakTag = player.streak >= 2 ? `🔥 ${player.streak}x` : `${player.score} pts`;
        ctx.fillText(streakTag, Math.min(x + 22, width - 110), laneY + 8);

        // Shield indicator
        if (player.shieldActive) {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, laneY + bobble, 19, 0, Math.PI * 2);
          ctx.stroke();
        }
      });

      ctx.restore();
      animFrameRef.current = requestAnimationFrame(render);
    };

    animFrameRef.current = requestAnimationFrame(render);
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [players, currentUserId, isSpeedRound]);

  return (
    <div className="relative w-full h-44 sm:h-52 rounded-2xl overflow-hidden border border-slate-700/60 shadow-inner bg-slate-950">
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div className="absolute top-2 left-3 flex items-center gap-2 pointer-events-none">
        <span className="text-[10px] font-mono tracking-wider uppercase text-blue-400 bg-blue-950/80 px-2 py-0.5 rounded-md border border-blue-800/60">
          Modo Quiz Race 2D
        </span>
        {isSpeedRound && (
          <span className="text-[10px] font-mono tracking-wider uppercase text-amber-400 bg-amber-950/80 px-2 py-0.5 rounded-md border border-amber-800/60 animate-pulse">
            ⚡ Velocidad x1.5
          </span>
        )}
      </div>
    </div>
  );
};
