import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Crown, MonitorCog, RotateCw, Users } from 'lucide-react';
import type { GameAvatarAppearance } from '../../../../games/hideAndSeek/cosmetics.ts';
import { getHideSeekMap } from '../../../../games/hideAndSeek/maps.ts';
import type { HideSeekMapId, HideSeekPlayerState } from '../../../../games/hideAndSeek/protocol.ts';
import {
  box,
  createAvatar,
  cylinder,
  detectSoftwareWebGL,
  disposeObject,
  getAppearanceKey,
  material,
  type VisualEntity,
} from './props.ts';

export interface Lobby3DSceneProps {
  players: HideSeekPlayerState[];
  selfProfileId: string;
  selfDisplayName: string;
  appearance: GameAvatarAppearance;
  mapId: HideSeekMapId;
  lowSpec?: boolean;
  onToggleLowSpec?: () => void;
}

export function Lobby3DScene({
  players,
  selfProfileId,
  selfDisplayName,
  appearance,
  mapId,
  lowSpec = false,
  onToggleLowSpec,
}: Lobby3DSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const yawOffsetRef = useRef(0.25);

  const map = getHideSeekMap(mapId);
  const roster = players.length > 0
    ? players
    : [
        {
          profileId: selfProfileId || 'local-preview',
          displayName: selfDisplayName || 'Estudiante',
          ready: false,
          isHost: true,
          connected: true,
          seatNumber: 1,
          appearance,
        } satisfies HideSeekPlayerState,
      ];

  const effectiveLowSpec = lowSpec || webglUnavailable;

  useEffect(() => {
    if (effectiveLowSpec) return;
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const isSoftware = detectSoftwareWebGL(renderer);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftware ? 0.85 : 1.5));
    renderer.setSize(host.clientWidth || 320, host.clientHeight || 280);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftware;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;outline:none;touch-action:pan-y;cursor:grab';
    host.insertBefore(renderer.domElement, host.firstChild);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(map.skyColor);
    scene.fog = new THREE.Fog(map.skyColor, 14, 34);

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
    camera.position.set(0, 2.7, 6.2);
    camera.lookAt(0, 1.05, 0);

    scene.add(new THREE.HemisphereLight('#ffffff', '#64748b', 2.0));
    const key = new THREE.DirectionalLight('#fff5dc', 2.4);
    key.position.set(5, 9, 6);
    key.castShadow = !isSoftware;
    scene.add(key);

    // Stage floor & center podium
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(9, 32),
      material('#e2e8f0', 0.78)
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const ring = cylinder(2.35, 2.55, 0.24, material(map.accentColor, 0.45), 0, 0.12, 0, 28);
    const innerPad = cylinder(2.05, 2.1, 0.28, material('#ffffff', 0.6), 0, 0.14, 0, 28);
    scene.add(ring, innerPad);

    // Background architectural silhouettes matching map accent
    const archMat = material('#cbd5e1', 0.85);
    scene.add(box(2.2, 3.2, 1.2, archMat, -5.2, 1.6, -5.5));
    scene.add(box(2.6, 4.1, 1.2, archMat, 5.4, 2.05, -5.8));
    scene.add(box(3.4, 2.3, 1.0, material(map.accentColor, 0.6), 0, 1.15, -6.4));

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const visuals: Array<{ entity: VisualEntity; ready: boolean; hasCelebration: boolean; baseY: number }> = [];
    const sorted = [...roster].sort((a, b) => {
      if (a.profileId === selfProfileId) return -1;
      if (b.profileId === selfProfileId) return 1;
      return a.seatNumber - b.seatNumber;
    });

    sorted.forEach((player, idx) => {
      const playerAppearance = player.profileId === selfProfileId ? appearance : player.appearance;
      const visual = createAvatar(playerAppearance);
      if (idx === 0) {
        visual.root.position.set(0, 0.28, 0);
        visual.root.scale.setScalar(1.06);
      } else {
        const angle = ((idx - 1) / Math.max(1, sorted.length - 1) - 0.5) * 1.9;
        const radius = 3.1;
        visual.root.position.set(Math.sin(angle) * radius, 0, -Math.cos(angle) * 1.2 - 0.8);
        visual.root.rotation.y = -angle * 0.45;
      }
      stageGroup.add(visual.root);
      visuals.push({
        entity: visual,
        ready: player.ready,
        hasCelebration: playerAppearance?.celebrationSlug === 'game-cel-confetti',
        baseY: visual.root.position.y,
      });
    });

    let dragging = false;
    let lastX = 0;
    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      renderer.domElement.style.cursor = 'grabbing';
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      yawOffsetRef.current += (e.clientX - lastX) * 0.01;
      lastX = e.clientX;
    };
    const onPointerUp = () => {
      dragging = false;
      renderer.domElement.style.cursor = 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(host);
    onResize();

    const clock = new THREE.Clock();
    let elapsed = 0;
    let raf = 0;
    let lastFrameAt = 0;

    const animate = () => {
      raf = window.requestAnimationFrame(animate);
      const now = performance.now();
      if (isSoftware && now - lastFrameAt < 66) return;
      lastFrameAt = now;

      const dt = Math.min(clock.getDelta(), 0.1);
      elapsed += dt;
      if (!dragging) yawOffsetRef.current += dt * 0.25;
      if (visuals[0]) {
        visuals[0].entity.root.rotation.y = yawOffsetRef.current;
      }

      visuals.forEach((v, idx) => {
        const bounce = v.ready || v.hasCelebration ? Math.abs(Math.sin(elapsed * 3.2 + idx)) * 0.12 : Math.sin(elapsed * 1.8 + idx) * 0.025;
        v.entity.root.position.y = v.baseY + bounce;
        v.entity.arms.forEach((arm, armIdx) => {
          arm.rotation.x = v.ready
            ? -1.2 + Math.sin(elapsed * 5 + armIdx) * 0.25
            : Math.sin(elapsed * 1.4 + armIdx) * 0.06;
        });
        v.entity.trailMeshes.forEach((orb, tIdx) => {
          orb.position.y = 0.35 + ((elapsed * 0.9 + tIdx * 0.3) % 0.7);
        });
      });

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      disposeObject(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [
    effectiveLowSpec,
    map.skyColor,
    map.accentColor,
    selfProfileId,
    getAppearanceKey(appearance),
    roster.map((p) => `${p.profileId}:${p.ready}:${getAppearanceKey(p.appearance)}`).join(';'),
  ]);

  if (effectiveLowSpec) {
    return (
      <div className="relative flex h-[280px] flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-br from-slate-100 to-blue-50 p-5 dark:border-slate-800 dark:from-slate-900 dark:to-slate-950">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
            <Users size={15} aria-hidden="true" />
            <span>Escenario de sala (modo ligero 2D)</span>
          </div>
          {onToggleLowSpec && (
            <button
              type="button"
              onClick={onToggleLowSpec}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <MonitorCog size={13} aria-hidden="true" />
              Activar 3D
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {roster.map((p) => {
            const a = p.profileId === selfProfileId ? appearance : p.appearance;
            return (
              <div
                key={p.profileId}
                className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white/90 p-2.5 shadow-sm dark:border-slate-800 dark:bg-slate-900/90"
              >
                <span
                  className="grid size-9 shrink-0 place-items-center rounded-full text-xs font-bold text-white shadow-inner"
                  style={{ background: a?.primaryColor || '#ED6B56' }}
                >
                  {p.displayName.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="flex items-center gap-1 truncate text-xs font-semibold text-slate-900 dark:text-white">
                    {p.isHost && <Crown size={11} className="shrink-0 text-amber-500" aria-hidden="true" />}
                    {p.displayName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {p.ready ? 'Listo' : 'En espera'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Mapa activo: <strong className="text-slate-800 dark:text-slate-200">{map.name}</strong> · {map.subtitle}
        </p>
      </div>
    );
  }

  return (
    <div
      ref={hostRef}
      className="relative h-[280px] w-full overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800"
      aria-label="Lobby 3D interactivo"
    >
      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950/75 px-2.5 py-1 text-[11px] font-medium text-white">
          <RotateCw size={12} aria-hidden="true" />
          Arrastra para rotar tu personaje · {map.name}
        </span>
        {onToggleLowSpec && (
          <button
            type="button"
            onClick={onToggleLowSpec}
            className="pointer-events-auto inline-flex items-center gap-1 rounded-lg bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-900"
          >
            <MonitorCog size={12} aria-hidden="true" />
            Modo 2D
          </button>
        )}
      </div>
    </div>
  );
}
