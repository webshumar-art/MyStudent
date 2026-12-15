import React, { useEffect, useRef } from 'react';

interface PodiumEntry {
  userId: string;
  displayName: string;
  avatarId: string;
  avatarColor: string;
  avatarUrl: string | null;
  score: number;
  placement: number;
  teamKey?: string;
  xpAwarded: number;
  coinsAwarded: number;
}

interface VictoryPodiumCanvasProps {
  podium: PodiumEntry[];
  currentUserId: string;
  teamMode?: boolean;
}

export const VictoryPodiumCanvas: React.FC<VictoryPodiumCanvasProps> = ({
  podium,
  currentUserId,
  teamMode = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animFrameRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Confetti particles
    const confettiCount = prefersReducedMotion ? 0 : 75;
    const particles = Array.from({ length: confettiCount }, () => ({
      x: Math.random() * canvas.clientWidth,
      y: Math.random() * -canvas.clientHeight,
      size: Math.random() * 6 + 3,
      vx: (Math.random() - 0.5) * 2,
      vy: Math.random() * 2 + 1.5,
      color: ['#fbbf24', '#60a5fa', '#34d399', '#f472b6', '#a78bfa'][Math.floor(Math.random() * 5)],
      rot: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 0.1,
    }));

    let startTime = performance.now();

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

      // Arena backdrop glow
      const grad = ctx.createLinearGradient(0, 0, 0, height);
      grad.addColorStop(0, '#090d16');
      grad.addColorStop(1, '#050810');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // Radial spotlight on 1st place
      const spotGrad = ctx.createRadialGradient(width / 2, height * 0.35, 10, width / 2, height * 0.45, 200);
      spotGrad.addColorStop(0, 'rgba(245, 158, 11, 0.18)');
      spotGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = spotGrad;
      ctx.fillRect(0, 0, width, height);

      // Confetti physics
      if (!prefersReducedMotion) {
        for (const p of particles) {
          p.x += p.vx;
          p.y += p.vy;
          p.rot += p.vRot;
          if (p.y > height + 20) {
            p.y = -10;
            p.x = Math.random() * width;
          }

          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
          ctx.restore();
        }
      }

      // 3 Podium Pillars: 2nd (left), 1st (center), 3rd (right)
      const centerX = width / 2;
      const pillarWidth = Math.min(110, Math.max(70, width * 0.26));
      const gap = 14;
      const baseY = height - 16;

      const firstPlace = podium.find((p) => p.placement === 1) || podium[0];
      const secondPlace = podium.find((p) => p.placement === 2) || podium[1];
      const thirdPlace = podium.find((p) => p.placement === 3) || podium[2];

      const pillarConfigs = [
        {
          place: 2,
          entry: secondPlace,
          x: centerX - pillarWidth - gap,
          pillarHeight: height * 0.38,
          color: '#64748b',
          glow: 'rgba(148, 163, 184, 0.4)',
          label: '2º',
        },
        {
          place: 1,
          entry: firstPlace,
          x: centerX - pillarWidth / 2,
          pillarHeight: height * 0.52,
          color: '#d97706',
          glow: 'rgba(245, 158, 11, 0.6)',
          label: '1º',
        },
        {
          place: 3,
          entry: thirdPlace,
          x: centerX + pillarWidth / 2 + gap,
          pillarHeight: height * 0.28,
          color: '#b45309',
          glow: 'rgba(180, 83, 9, 0.4)',
          label: '3º',
        },
      ];

      pillarConfigs.forEach((cfg) => {
        const topY = baseY - cfg.pillarHeight;

        // Pillar pedestal gradient
        const pGrad = ctx.createLinearGradient(cfg.x, topY, cfg.x + pillarWidth, baseY);
        pGrad.addColorStop(0, cfg.color);
        pGrad.addColorStop(1, '#0f172a');
        ctx.fillStyle = pGrad;

        ctx.beginPath();
        ctx.roundRect(cfg.x, topY, pillarWidth, cfg.pillarHeight, [12, 12, 0, 0]);
        ctx.fill();

        ctx.strokeStyle = cfg.glow;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Place label on pedestal
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 22px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cfg.label, cfg.x + pillarWidth / 2, topY + 28);

        // Player avatar & trophy above pedestal
        if (cfg.entry) {
          const avatarY = topY - 32;
          const avatarX = cfg.x + pillarWidth / 2;
          const isMe = cfg.entry.userId === currentUserId;

          // Crown for 1st place
          if (cfg.place === 1) {
            ctx.font = '24px sans-serif';
            ctx.fillText('👑', avatarX, avatarY - 24);
          }

          // Avatar circle
          ctx.save();
          ctx.fillStyle = cfg.entry.avatarColor || '#2563EB';
          ctx.shadowColor = cfg.glow;
          ctx.shadowBlur = isMe ? 18 : 8;
          ctx.beginPath();
          ctx.arc(avatarX, avatarY, 20, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = isMe ? '#60a5fa' : '#ffffff';
          ctx.lineWidth = 2.5;
          ctx.stroke();
          ctx.restore();

          // Emoji glyph
          ctx.font = '14px sans-serif';
          ctx.fillStyle = '#ffffff';
          const glyph =
            cfg.entry.avatarId === 'fox'
              ? '🦊'
              : cfg.entry.avatarId === 'panda'
              ? '🐼'
              : cfg.entry.avatarId === 'rocket'
              ? '🚀'
              : cfg.entry.avatarId === 'cat'
              ? '🐱'
              : cfg.entry.avatarId === 'robot'
              ? '🤖'
              : '🦉';
          ctx.fillText(glyph, avatarX, avatarY);

          // Name and score text
          ctx.font = isMe ? 'bold 11px sans-serif' : '11px sans-serif';
          ctx.fillStyle = isMe ? '#93c5fd' : '#e2e8f0';
          ctx.fillText(cfg.entry.displayName.slice(0, 12), avatarX, topY + 54);

          ctx.font = 'bold 10px monospace';
          ctx.fillStyle = '#fbbf24';
          ctx.fillText(`${cfg.entry.score} pts`, avatarX, topY + 70);
        }
      });

      ctx.restore();
      animFrameRef.current = requestAnimationFrame(render);
    };

    animFrameRef.current = requestAnimationFrame(render);
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [podium, currentUserId, teamMode]);

  return (
    <div className="relative w-full h-64 sm:h-72 rounded-3xl overflow-hidden border border-slate-700/60 shadow-2xl bg-slate-950">
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
};
