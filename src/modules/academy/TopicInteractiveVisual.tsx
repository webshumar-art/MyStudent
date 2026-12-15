import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, RotateCcw } from 'lucide-react';

interface TopicInteractiveVisualProps {
  diagramType: string;
}

const PERIODIC_ELEMENTS = [
  { z: 1, sym: 'H', name: 'Hidrógeno', group: 'No metal', mass: '1,008', valence: 1, use: 'Combustible limpio y agua (H₂O)' },
  { z: 2, sym: 'He', name: 'Helio', group: 'Gas noble', mass: '4,003', valence: 2, use: 'Globos meteorológicos y criogenia' },
  { z: 6, sym: 'C', name: 'Carbono', group: 'No metal', mass: '12,011', valence: 4, use: 'Base de la química orgánica y vida' },
  { z: 7, sym: 'N', name: 'Nitrógeno', group: 'No metal', mass: '14,007', valence: 5, use: '78% de la atmósfera terrestre' },
  { z: 8, sym: 'O', name: 'Oxígeno', group: 'No metal', mass: '15,999', valence: 6, use: 'Respiración celular y combustión' },
  { z: 11, sym: 'Na', name: 'Sodio', group: 'Alcalino', mass: '22,990', valence: 1, use: 'Sal común (NaCl) y transmisión nerviosa' },
  { z: 12, sym: 'Mg', name: 'Magnesio', group: 'Alcalinotérreo', mass: '24,305', valence: 2, use: 'Clorofila y aleaciones ligeras' },
  { z: 17, sym: 'Cl', name: 'Cloro', group: 'Halógeno', mass: '35,45', valence: 7, use: 'Potabilización de agua y sales' },
  { z: 19, sym: 'K', name: 'Potasio', group: 'Alcalino', mass: '39,098', valence: 1, use: 'Fertilizantes y equilibrio celular' },
  { z: 20, sym: 'Ca', name: 'Calcio', group: 'Alcalinotérreo', mass: '40,078', valence: 2, use: 'Huesos, dientes y roca caliza' },
  { z: 26, sym: 'Fe', name: 'Hierro', group: 'Metal transición', mass: '55,845', valence: 2, use: 'Hemoglobina y acero estructural' },
  { z: 29, sym: 'Cu', name: 'Cobre', group: 'Metal transición', mass: '63,546', valence: 1, use: 'Cableado eléctrico y electrónica' },
];

const CAPITALS_REFERENCE = [
  { region: 'Europa', place: 'España', capital: 'Madrid' },
  { region: 'Europa', place: 'Francia', capital: 'París' },
  { region: 'Europa', place: 'Alemania', capital: 'Berlín' },
  { region: 'Europa', place: 'Italia', capital: 'Roma' },
  { region: 'Europa', place: 'Portugal', capital: 'Lisboa' },
  { region: 'España (CC.AA.)', place: 'Andalucía', capital: 'Sevilla' },
  { region: 'España (CC.AA.)', place: 'Galicia', capital: 'Santiago de Compostela' },
  { region: 'España (CC.AA.)', place: 'Extremadura', capital: 'Mérida' },
  { region: 'España (CC.AA.)', place: 'País Vasco', capital: 'Vitoria-Gasteiz' },
  { region: 'América', place: 'Canadá', capital: 'Ottawa' },
  { region: 'América', place: 'Brasil', capital: 'Brasilia' },
  { region: 'Asia / Oceanía', place: 'Australia', capital: 'Canberra' },
];

const IRREGULAR_VERBS = [
  { base: 'be', past: 'was / were', participle: 'been', es: 'ser / estar' },
  { base: 'begin', past: 'began', participle: 'begun', es: 'empezar' },
  { base: 'choose', past: 'chose', participle: 'chosen', es: 'elegir' },
  { base: 'do', past: 'did', participle: 'done', es: 'hacer' },
  { base: 'fly', past: 'flew', participle: 'flown', es: 'volar' },
  { base: 'know', past: 'knew', participle: 'known', es: 'saber / conocer' },
  { base: 'speak', past: 'spoke', participle: 'spoken', es: 'hablar' },
  { base: 'take', past: 'took', participle: 'taken', es: 'tomar / coger' },
  { base: 'write', past: 'wrote', participle: 'written', es: 'escribir' },
];

const HISTORY_ERAS = [
  {
    era: 'Edad Antigua',
    span: '3000 a.C. – 476 d.C.',
    anchor: 'Invención de la escritura → Caída de Roma',
    keyIdea: 'Polis griegas, democracia ateniense, Derecho Romano y expansión mediterránea.',
  },
  {
    era: 'Edad Media',
    span: '476 – 1492',
    anchor: 'Caída de Roma → Descubrimiento de América',
    keyIdea: 'Feudalismo, poder eclesiástico, Al-Ándalus, gremios y nacimiento de universidades.',
  },
  {
    era: 'Edad Moderna',
    span: '1492 – 1789',
    anchor: '1492 → Revolución Francesa',
    keyIdea: 'Renacimiento, imprenta, Humanismo, Revolución Científica e Ilustración.',
  },
  {
    era: 'Edad Contemporánea',
    span: '1789 – Actualidad',
    anchor: 'Revolución Francesa → Siglo XXI',
    keyIdea: 'Revolución Industrial, constitucionalismo, guerras mundiales y era digital.',
  },
];

export function TopicInteractiveVisual({ diagramType }: TopicInteractiveVisualProps) {
  // Equation state
  const [eqA, setEqA] = useState(2);
  const [eqB, setEqB] = useState(4);
  const [eqC, setEqC] = useState(14);

  // Geometry state
  const [catA, setCatA] = useState(6);
  const [catB, setCatB] = useState(8);

  // Periodic table state
  const [selectedZ, setSelectedZ] = useState(6);

  // Geography / Grammar hide-answers toggle
  const [hideCapitals, setHideCapitals] = useState(false);
  const [geoRegion, setGeoRegion] = useState('ALL');
  const [hideParticiple, setHideParticiple] = useState(false);

  // History era state
  const [selectedEraIdx, setSelectedEraIdx] = useState(2);

  // Web box model state
  const [boxPadding, setBoxPadding] = useState(16);
  const [boxBorder, setBoxBorder] = useState(3);
  const [boxMargin, setBoxMargin] = useState(14);

  const equationSolution = useMemo(() => {
    const safeA = eqA === 0 ? 1 : eqA;
    const rhs = eqC - eqB;
    const xVal = rhs / safeA;
    return {
      safeA,
      rhs,
      xFormatted: Number.isInteger(xVal) ? String(xVal) : xVal.toFixed(2),
    };
  }, [eqA, eqB, eqC]);

  if (!diagramType || diagramType === 'none') return null;

  if (diagramType === 'equation_steps') {
    return (
      <div className="rounded-2xl ms-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Laboratorio interactivo de ecuaciones (ax + b = c)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cambia los coeficientes para observar cada paso del despeje manteniendo la igualdad.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEqA(2);
              setEqB(4);
              setEqC(14);
            }}
            className="inline-flex items-center gap-1 rounded-xl ms-surface-inset px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reiniciar</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <label className="text-xs space-y-1">
            <span className="text-slate-500 font-medium">Coeficiente a (≠ 0)</span>
            <input
              type="number"
              min={-12}
              max={12}
              value={eqA}
              onChange={(e) => setEqA(Number(e.target.value) || 1)}
              className="w-full rounded-xl ms-surface-inset px-3 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="text-slate-500 font-medium">Término b</span>
            <input
              type="number"
              min={-30}
              max={30}
              value={eqB}
              onChange={(e) => setEqB(Number(e.target.value) || 0)}
              className="w-full rounded-xl ms-surface-inset px-3 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="text-slate-500 font-medium">Resultado c</span>
            <input
              type="number"
              min={-50}
              max={50}
              value={eqC}
              onChange={(e) => setEqC(Number(e.target.value) || 0)}
              className="w-full rounded-xl ms-surface-inset px-3 py-2 font-mono tabular-nums text-sm text-slate-900 dark:text-white"
            />
          </label>
        </div>

        <div className="rounded-xl border border-blue-200/70 dark:border-blue-800/60 bg-blue-50/50 dark:bg-blue-950/25 p-4 font-mono text-xs sm:text-sm space-y-2 tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">Ecuación original:</span>
            <strong className="text-slate-900 dark:text-white">
              {equationSolution.safeA}x {eqB >= 0 ? `+ ${eqB}` : `- ${Math.abs(eqB)}`} = {eqC}
            </strong>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500 dark:text-slate-400">
              1. Pasa {eqB >= 0 ? `+${eqB}` : eqB} al otro lado:
            </span>
            <span className="text-slate-800 dark:text-slate-200">
              {equationSolution.safeA}x = {eqC} {eqB >= 0 ? `- ${eqB}` : `+ ${Math.abs(eqB)}`} ={' '}
              {equationSolution.rhs}
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-blue-200/60 dark:border-blue-800/50 pt-2">
            <span className="text-blue-700 dark:text-blue-300 font-semibold">
              2. Divide entre {equationSolution.safeA}:
            </span>
            <strong className="text-blue-700 dark:text-blue-300 text-base">
              x = {equationSolution.xFormatted}
            </strong>
          </div>
        </div>
      </div>
    );
  }

  if (diagramType === 'geometry') {
    const hyp = Math.sqrt(catA * catA + catB * catB);
    const area = (catA * catB) / 2;
    const scale = 14;
    const svgW = Math.max(40, catB * scale);
    const svgH = Math.max(40, catA * scale);

    return (
      <div className="rounded-2xl ms-surface p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Simulador visual: Triángulo rectángulo y Teorema de Pitágoras
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ajusta los catetos a y b para visualizar el triángulo y comprobar h² = a² + b².
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
          <div className="rounded-xl border border-slate-200/70 dark:border-white/10 bg-slate-50/70 dark:bg-slate-950/50 p-4 flex items-center justify-center min-h-[210px]">
            <svg viewBox="0 0 240 200" className="w-full max-w-[240px] h-44">
              <polygon
                points={`30,${175 - svgH} 30,175 ${30 + svgW},175`}
                fill="rgba(37, 99, 235, 0.16)"
                stroke="#2563EB"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <rect
                x="30"
                y="163"
                width="12"
                height="12"
                fill="none"
                stroke="#2563EB"
                strokeWidth="1.5"
              />
              <text x="14" y={175 - svgH / 2} fontSize="11" className="fill-slate-700 dark:fill-slate-300 font-mono">
                a={catA}
              </text>
              <text x={24 + svgW / 2} y="192" fontSize="11" className="fill-slate-700 dark:fill-slate-300 font-mono">
                b={catB}
              </text>
              <text
                x={36 + svgW / 2}
                y={168 - svgH / 2}
                fontSize="11"
                className="fill-blue-700 dark:fill-blue-300 font-mono font-bold"
              >
                h={hyp.toFixed(2)}
              </text>
            </svg>
          </div>

          <div className="space-y-4">
            <label className="block text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="font-medium text-slate-700 dark:text-slate-200">Cateto a</span>
                <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">{catA} u</span>
              </div>
              <input
                type="range"
                min={2}
                max={10}
                value={catA}
                onChange={(e) => setCatA(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>

            <label className="block text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="font-medium text-slate-700 dark:text-slate-200">Cateto b</span>
                <span className="font-mono tabular-nums text-blue-600 dark:text-blue-400">{catB} u</span>
              </div>
              <input
                type="range"
                min={2}
                max={12}
                value={catB}
                onChange={(e) => setCatB(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5 text-xs font-mono tabular-nums">
              <div className="rounded-xl ms-surface-inset p-3">
                <p className="text-slate-500 font-sans">Hipotenusa h</p>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">
                  √({catA * catA + catB * catB}) = {hyp.toFixed(2)}
                </p>
              </div>
              <div className="rounded-xl ms-surface-inset p-3">
                <p className="text-slate-500 font-sans">Área (b·a/2)</p>
                <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white">{area} u²</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (diagramType === 'periodic_table') {
    const activeEl = PERIODIC_ELEMENTS.find((e) => e.z === selectedZ) || PERIODIC_ELEMENTS[0];
    return (
      <div className="rounded-2xl ms-surface p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Selector interactivo de elementos esenciales
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pulsa un elemento para inspeccionar su número atómico Z, valencia y aplicación real.
          </p>
        </div>

        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
          {PERIODIC_ELEMENTS.map((el) => {
            const active = el.z === activeEl.z;
            return (
              <button
                key={el.z}
                type="button"
                onClick={() => setSelectedZ(el.z)}
                className={`rounded-xl p-2.5 text-left transition-colors border ${
                  active
                    ? 'border-blue-500 bg-blue-600 text-white shadow-sm'
                    : 'ms-surface-inset text-slate-800 dark:text-slate-100 hover:border-blue-300'
                }`}
              >
                <span className="block text-[10px] font-mono tabular-nums opacity-75">{el.z}</span>
                <span className="block font-display text-base font-bold leading-tight">{el.sym}</span>
                <span className="block text-[10px] truncate opacity-85">{el.name}</span>
              </button>
            );
          })}
        </div>

        <div className="rounded-xl ms-surface-inset p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {activeEl.name} ({activeEl.sym}) · Z = {activeEl.z}
            </p>
            <p className="text-slate-600 dark:text-slate-300 mt-0.5">
              Familia: {activeEl.group} · Masa atómica: {activeEl.mass} u · Electrones valencia: {activeEl.valence}
            </p>
          </div>
          <p className="text-slate-700 dark:text-slate-200 font-medium">{activeEl.use}</p>
        </div>
      </div>
    );
  }

  if (diagramType === 'geography_capitals') {
    const regions = ['ALL', 'Europa', 'España (CC.AA.)', 'América', 'Asia / Oceanía'];
    const filtered = CAPITALS_REFERENCE.filter((c) => geoRegion === 'ALL' || c.region === geoRegion);
    return (
      <div className="rounded-2xl ms-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Tabla de repaso activo: Países, Comunidades y Capitales
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Activa &quot;Ocultar capitales&quot; para ponerte a prueba antes del test.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHideCapitals((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            {hideCapitals ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{hideCapitals ? 'Mostrar capitales' : 'Ocultar capitales'}</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {regions.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setGeoRegion(r)}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                geoRegion === r
                  ? 'bg-emerald-600 text-white'
                  : 'ms-surface-inset text-slate-600 dark:text-slate-300'
              }`}
            >
              {r === 'ALL' ? 'Todas' : r}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
          {filtered.map((item) => (
            <div
              key={`${item.region}-${item.place}`}
              className="rounded-xl ms-surface-inset px-3.5 py-2.5 flex items-center justify-between gap-2"
            >
              <span className="font-medium text-slate-900 dark:text-white">{item.place}</span>
              <span className="font-mono text-emerald-700 dark:text-emerald-300 font-semibold">
                {hideCapitals ? '••••••' : item.capital}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (diagramType === 'timeline') {
    const active = HISTORY_ERAS[selectedEraIdx] || HISTORY_ERAS[0];
    return (
      <div className="rounded-2xl ms-surface p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Línea temporal interactiva de la Historia
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Selecciona una etapa histórica para revisar sus hitos frontera y rasgos clave.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {HISTORY_ERAS.map((item, idx) => (
            <button
              key={item.era}
              type="button"
              onClick={() => setSelectedEraIdx(idx)}
              className={`rounded-xl p-3 text-left transition-colors border ${
                idx === selectedEraIdx
                  ? 'border-amber-500 bg-amber-600 text-white'
                  : 'ms-surface-inset text-slate-800 dark:text-slate-200'
              }`}
            >
              <span className="block font-semibold text-xs">{item.era}</span>
              <span className="block text-[11px] font-mono tabular-nums opacity-85 mt-0.5">
                {item.span}
              </span>
            </button>
          ))}
        </div>

        <div className="rounded-xl ms-surface-inset p-4 space-y-1 text-xs">
          <p className="font-semibold text-slate-900 dark:text-white">
            {active.era} · {active.anchor}
          </p>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{active.keyIdea}</p>
        </div>
      </div>
    );
  }

  if (diagramType === 'grammar_table') {
    return (
      <div className="rounded-2xl ms-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Matriz de verbos irregulares frecuentes (3 formas)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Practica el recuerdo activo ocultando el participio pasado.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHideParticiple((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl ms-surface-inset px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            {hideParticiple ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{hideParticiple ? 'Mostrar participios' : 'Ocultar participios'}</span>
          </button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200/70 dark:border-white/10">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-100/70 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300">
              <tr>
                <th className="px-3.5 py-2.5">Infinitivo</th>
                <th className="px-3.5 py-2.5">Past Simple</th>
                <th className="px-3.5 py-2.5">Past Participle</th>
                <th className="px-3.5 py-2.5">Significado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
              {IRREGULAR_VERBS.map((v) => (
                <tr key={v.base}>
                  <td className="px-3.5 py-2 font-mono font-semibold text-slate-900 dark:text-white">
                    {v.base}
                  </td>
                  <td className="px-3.5 py-2 font-mono text-blue-700 dark:text-blue-300">{v.past}</td>
                  <td className="px-3.5 py-2 font-mono text-indigo-700 dark:text-indigo-300">
                    {hideParticiple ? '••••••' : v.participle}
                  </td>
                  <td className="px-3.5 py-2 text-slate-600 dark:text-slate-300">{v.es}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (diagramType === 'web_code') {
    const contentW = 160;
    const totalBoxW = contentW + boxPadding * 2 + boxBorder * 2;
    return (
      <div className="rounded-2xl ms-surface p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Inspector visual del Box Model CSS (box-sizing: content-box)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ajusta padding, border y margin para ver cómo cambia el tamaño total ocupado.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-center">
          <div className="rounded-xl border border-slate-200/70 dark:border-white/10 bg-slate-100/70 dark:bg-slate-950/60 p-4 flex items-center justify-center min-h-[190px]">
            <div
              style={{ padding: `${boxMargin}px` }}
              className="rounded-lg border border-dashed border-amber-500 bg-amber-100/50 dark:bg-amber-900/20 text-center"
            >
              <div
                style={{
                  padding: `${boxPadding}px`,
                  borderWidth: `${boxBorder}px`,
                }}
                className="rounded-md border-solid border-blue-600 bg-emerald-100/70 dark:bg-emerald-900/30"
              >
                <div className="rounded bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono font-semibold text-slate-900 dark:text-white">
                  content ({contentW}px)
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <div className="flex justify-between">
                <span>padding (interior)</span>
                <span className="font-mono tabular-nums">{boxPadding}px</span>
              </div>
              <input
                type="range"
                min={4}
                max={28}
                value={boxPadding}
                onChange={(e) => setBoxPadding(Number(e.target.value))}
                className="w-full accent-emerald-600"
              />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between">
                <span>border (borde)</span>
                <span className="font-mono tabular-nums">{boxBorder}px</span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={boxBorder}
                onChange={(e) => setBoxBorder(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between">
                <span>margin (espacio exterior)</span>
                <span className="font-mono tabular-nums">{boxMargin}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                value={boxMargin}
                onChange={(e) => setBoxMargin(Number(e.target.value))}
                className="w-full accent-amber-600"
              />
            </label>
            <p className="rounded-xl ms-surface-inset px-3 py-2 font-mono tabular-nums text-slate-800 dark:text-slate-200">
              Ancho visible caja = {contentW} + 2×{boxPadding} + 2×{boxBorder} ={' '}
              <strong>{totalBoxW}px</strong>
            </p>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
