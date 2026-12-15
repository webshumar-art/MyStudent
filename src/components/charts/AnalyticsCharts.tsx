import { useState } from 'react';

interface TrendPoint {
  label: string;
  value: number;
  secondaryValue?: number;
}

export function LineTrendChart({
  data,
  primaryLabel,
  secondaryLabel,
  primaryColor = '#2563EB',
  secondaryColor = '#0EA5E9',
  height = 190,
}: {
  data: TrendPoint[];
  primaryLabel: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  height?: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!data || data.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center text-xs text-slate-400">
        Sin datos registrados en el periodo seleccionado.
      </div>
    );
  }

  const width = 640;
  const padL = 34;
  const padR = 14;
  const padT = 14;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allVals = data.flatMap((d) =>
    d.secondaryValue !== undefined ? [d.value, d.secondaryValue] : [d.value]
  );
  const maxVal = Math.max(1, ...allVals);

  const xFor = (i: number) =>
    data.length === 1 ? padL + plotW / 2 : padL + (i / (data.length - 1)) * plotW;
  const yFor = (v: number) => padT + plotH - (v / maxVal) * plotH;

  const primaryPoints = data.map((d, i) => `${xFor(i).toFixed(1)},${yFor(d.value).toFixed(1)}`);
  const primaryPath = `M ${primaryPoints.join(' L ')}`;
  const areaPath = `${primaryPath} L ${xFor(data.length - 1).toFixed(1)},${(
    padT + plotH
  ).toFixed(1)} L ${xFor(0).toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

  const hasSecondary = data.some((d) => d.secondaryValue !== undefined);
  const secondaryPath = hasSecondary
    ? `M ${data
        .map((d, i) => `${xFor(i).toFixed(1)},${yFor(d.secondaryValue || 0).toFixed(1)}`)
        .join(' L ')}`
    : null;

  const labelIndices =
    data.length <= 7
      ? data.map((_, i) => i)
      : [0, Math.floor((data.length - 1) / 3), Math.floor(((data.length - 1) * 2) / 3), data.length - 1];

  const activePoint = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: primaryColor }} />
            <span>{primaryLabel}</span>
          </span>
          {secondaryLabel && hasSecondary && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: secondaryColor }} />
              <span>{secondaryLabel}</span>
            </span>
          )}
        </div>
        {activePoint && (
          <div className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
            {activePoint.label}: <strong>{activePoint.value}</strong>
            {secondaryLabel && activePoint.secondaryValue !== undefined
              ? ` · ${secondaryLabel}: ${activePoint.secondaryValue}`
              : ''}
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible select-none"
        role="img"
        aria-label={primaryLabel}
      >
        {[0, 0.5, 1].map((ratio) => {
          const y = padT + plotH * (1 - ratio);
          const tickVal = Math.round(maxVal * ratio);
          return (
            <g key={ratio}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {tickVal}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={primaryColor} fillOpacity={0.08} />
        <path d={primaryPath} fill="none" stroke={primaryColor} strokeWidth={2.2} />
        {secondaryPath && (
          <path
            d={secondaryPath}
            fill="none"
            stroke={secondaryColor}
            strokeWidth={1.8}
            strokeDasharray="4 3"
          />
        )}

        {data.map((d, i) => {
          const cx = xFor(i);
          const cy = yFor(d.value);
          return (
            <g
              key={`${d.label}-${i}`}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
            >
              <rect
                x={cx - Math.max(8, plotW / data.length / 2)}
                y={padT}
                width={Math.max(16, plotW / data.length)}
                height={plotH}
                fill="transparent"
              />
              {(hoverIdx === i || data.length <= 14) && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={hoverIdx === i ? 4.5 : 2.5}
                  fill={primaryColor}
                />
              )}
            </g>
          );
        })}

        {labelIndices.map((idx) => (
          <text
            key={idx}
            x={xFor(idx)}
            y={height - 6}
            textAnchor="middle"
            className="fill-slate-400 text-[10px] font-mono"
          >
            {data[idx]?.label}
          </text>
        ))}
      </svg>
    </div>
  );
}

export function BarComparisonChart({
  items,
  barColor = '#2563EB',
}: {
  items: Array<{ label: string; value: number; hint?: string }>;
  barColor?: string;
}) {
  if (!items || items.length === 0) {
    return (
      <div className="py-8 text-center text-xs text-slate-400">
        Sin datos disponibles para comparar.
      </div>
    );
  }

  const maxVal = Math.max(1, ...items.map((i) => i.value));

  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const pct = Math.max(2, Math.round((item.value / maxVal) * 100));
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-700 dark:text-slate-300 truncate">{item.label}</span>
              <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white shrink-0">
                {item.value.toLocaleString('es-ES')}
                {item.hint ? ` (${item.hint})` : ''}
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${item.value === 0 ? 0 : pct}%`, backgroundColor: barColor }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
