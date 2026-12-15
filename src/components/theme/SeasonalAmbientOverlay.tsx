import { useMemo } from 'react';
import { useTheme } from '../../contexts/ThemeContext.tsx';

interface ParticleSpec {
  id: number;
  left: string;
  delay: string;
  duration: string;
  size: number;
  opacity: number;
}

export function SeasonalAmbientOverlay() {
  const { activeSeason, preferences, effectiveReduceMotion } = useTheme();

  const particles = useMemo<ParticleSpec[]>(() => {
    return Array.from({ length: 10 }, (_, idx) => ({
      id: idx,
      left: `${8 + ((idx * 9.3) % 84)}%`,
      delay: `${((idx * 1.1) % 8).toFixed(1)}s`,
      duration: `${(14 + (idx % 4) * 3).toFixed(1)}s`,
      size: 6 + (idx % 3) * 3,
      opacity: 0.14 + (idx % 3) * 0.06,
    }));
  }, []);

  if (!activeSeason.active || !activeSeason.definition || !preferences.effectsEnabled) {
    return null;
  }

  const { accentTint, secondaryTint, ambientMotif } = activeSeason.definition;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden select-none"
    >
      {/* Subtle dual chromatic light field calibrated for readability */}
      <div
        className="absolute -top-32 left-1/5 h-80 w-80 rounded-full blur-3xl transition-opacity duration-700"
        style={{
          background: accentTint,
          opacity: 0.06,
        }}
      />
      <div
        className="absolute -bottom-32 right-1/5 h-96 w-96 rounded-full blur-3xl transition-opacity duration-700"
        style={{
          background: secondaryTint,
          opacity: 0.05,
        }}
      />

      {/* Lightweight seasonal motif layer disabled under reduced motion */}
      {!effectiveReduceMotion && (
        <div className="absolute inset-0">
          {particles.map((p) => {
            const symbol =
              ambientMotif === 'snow'
                ? '❄'
                : ambientMotif === 'stars'
                ? '✦'
                : ambientMotif === 'hearts'
                ? '♡'
                : ambientMotif === 'leaves'
                ? '🍂'
                : ambientMotif === 'petals'
                ? '✿'
                : ambientMotif === 'pumpkins'
                ? '✦'
                : ambientMotif === 'confetti'
                ? '•'
                : '·';

            return (
              <span
                key={p.id}
                className="ms-seasonal-particle absolute -top-6 inline-block"
                style={{
                  left: p.left,
                  fontSize: `${p.size + 4}px`,
                  color: p.id % 2 === 0 ? accentTint : secondaryTint,
                  opacity: p.opacity,
                  animationDelay: p.delay,
                  animationDuration: p.duration,
                }}
              >
                {symbol}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
