import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type {
  HideSeekAbility,
  HideSeekGameEntity,
  HideSeekGameSnapshot,
  HideSeekInput,
  HideSeekProp,
} from '../../../../games/hideAndSeek/protocol.ts';
import { HIDE_SEEK_QUALITY, HIDE_SEEK_RULES, type HideSeekQuality } from '../../../../games/hideAndSeek/config.ts';
import { getHideSeekMap } from '../../../../games/hideAndSeek/maps.ts';
import { moveCharacter, type MotionBody, type MotionInput } from '../../../../games/hideAndSeek/simulation.ts';
import { loadMapScene } from './maps/loadMapScene.ts';
import {
  createAvatar,
  createPropModel,
  detectSoftwareWebGL,
  disposeObject,
  getAppearanceKey,
  material,
  mesh,
  type VisualEntity,
} from './props.ts';
import { gameSfx } from './sfx.ts';

export interface GameSceneProps {
  snapshot: HideSeekGameSnapshot;
  onInput(input: HideSeekInput): void;
  onTag(entityId: string): void;
  onTransform(propType: HideSeekProp | null): void;
  onAbility(ability: HideSeekAbility): void;
  quality?: HideSeekQuality;
  isConnected: boolean;
}

const ABILITY_KEYS: Record<string, HideSeekAbility> = {
  '1': 'SPRINT',
  '2': 'DECOY',
  '3': 'CAMOUFLAGE',
  '4': 'TRACKER',
};
const ABILITY_ROLES: Record<HideSeekAbility, 'HIDER' | 'SEEKER'> = {
  SPRINT: 'HIDER',
  DECOY: 'HIDER',
  CAMOUFLAGE: 'HIDER',
  TRACKER: 'SEEKER',
};
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const smoothAngle = (a: number, b: number, t: number) => {
  const delta = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + delta * t;
};

interface VisualEffect {
  root: THREE.Group;
  expiresAt: number;
}

function createEntityVisual(entity: HideSeekGameEntity, highFoliage: boolean): VisualEntity {
  if (entity.renderType === 'AVATAR') return createAvatar(entity.appearance);
  const root = createPropModel(
    entity.renderType,
    entity.renderType === 'TOPIARY' && !highFoliage ? 0.88 : 1
  );
  const mats: VisualEntity['baseMaterials'] = [];
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      const list = Array.isArray(object.material) ? object.material : [object.material];
      list.forEach((mat) =>
        mats.push({ material: mat, opacity: mat.opacity, transparent: mat.transparent })
      );
    }
  });
  return {
    root,
    type: entity.renderType,
    legs: [],
    arms: [],
    trailMeshes: [],
    baseMaterials: mats,
    phase: Math.random() * 6,
  };
}

function setOpacity(visual: VisualEntity, faded: boolean) {
  visual.baseMaterials.forEach(({ material: mat, opacity, transparent }) => {
    mat.transparent = faded || transparent;
    mat.opacity = faded ? Math.min(opacity, 0.48) : opacity;
    mat.depthWrite = !faded;
  });
}

function snapshotBody(entity: HideSeekGameEntity): MotionBody {
  return {
    x: entity.x,
    y: entity.y,
    z: entity.z,
    yaw: entity.yaw,
    velocityX: entity.velocityX,
    velocityY: 0,
    velocityZ: entity.velocityZ,
    grounded: entity.y <= 0.001,
    jumpWasDown: false,
  };
}

export function GameScene({
  snapshot,
  onInput,
  onTag,
  onTransform,
  onAbility,
  quality = 'MEDIUM',
  isConnected,
}: GameSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const snapshotRef = useRef(snapshot);
  const callbacksRef = useRef({ onInput, onTag, onTransform, onAbility });
  const connectedRef = useRef(isConnected);
  const keysRef = useRef(new Set<string>());
  const yawRef = useRef(snapshot.players.find((p) => p.isSelf)?.yaw ?? 0);
  const sequenceRef = useRef(snapshot.self.lastInputSequence);
  const pendingRef = useRef<Array<{ input: HideSeekInput; dt: number }>>([]);
  const predictedRef = useRef<MotionBody | null>(null);
  const renderSelfRef = useRef<THREE.Vector3 | null>(null);
  const sprintUntilRef = useRef(0);
  const cooldownRef = useRef(snapshot.self.abilityReadyAt);
  const transformReadyRef = useRef(snapshot.self.transformReadyAt);
  const containerFocusRef = useRef(false);
  const lastPhaseRef = useRef(snapshot.phase);
  const lastSecondRef = useRef(Math.ceil(snapshot.remainingMs / 1000));

  snapshotRef.current = snapshot;
  callbacksRef.current = { onInput, onTag, onTransform, onAbility };
  connectedRef.current = isConnected;

  for (const ability of ['SPRINT', 'DECOY', 'CAMOUFLAGE', 'TRACKER'] as const) {
    cooldownRef.current[ability] = Math.max(
      cooldownRef.current[ability] ?? 0,
      snapshot.self.abilityReadyAt[ability] ?? 0
    );
  }
  transformReadyRef.current = Math.max(transformReadyRef.current, snapshot.self.transformReadyAt);

  useEffect(() => {
    const sec = Math.ceil(snapshot.remainingMs / 1000);
    if (snapshot.phase !== 'RESULTS' && sec > 0 && sec <= 5 && sec !== lastSecondRef.current) {
      gameSfx.playCountdownTick();
    }
    lastSecondRef.current = sec;

    if (snapshot.phase === 'RESULTS' && lastPhaseRef.current !== 'RESULTS') {
      const won =
        (snapshot.winner === 'SEEKERS' && snapshot.self.role === 'SEEKER') ||
        (snapshot.winner === 'HIDERS' && snapshot.self.role === 'HIDER');
      gameSfx.playVictory(won);
    }
    lastPhaseRef.current = snapshot.phase;
  }, [snapshot.phase, snapshot.remainingMs, snapshot.winner, snapshot.self.role]);

  useEffect(() => {
    const selfEntity = snapshot.players.find((entity) => entity.isSelf);
    if (!selfEntity) return;
    const mapDef = getHideSeekMap(snapshot.mapId);
    const lastAck = snapshot.self.lastInputSequence;
    sequenceRef.current = Math.max(sequenceRef.current, lastAck);
    pendingRef.current = pendingRef.current.filter((entry) => entry.input.sequence > lastAck);
    const previous = predictedRef.current;
    let corrected = snapshotBody(selfEntity);
    for (const entry of pendingRef.current) {
      corrected = moveCharacter(
        corrected,
        entry.input,
        entry.dt,
        {
          role: snapshot.self.role,
          propType: snapshot.self.propType,
          sprintActive: Date.now() < sprintUntilRef.current,
          canMove:
            snapshot.phase !== 'RESULTS' &&
            (snapshot.phase === 'SEEKING' || snapshot.self.role === 'HIDER'),
        },
        mapDef.colliders,
        mapDef.walkableLimit
      );
    }
    if (previous && Math.hypot(previous.x - corrected.x, previous.z - corrected.z) > 1.5 && renderSelfRef.current) {
      renderSelfRef.current.set(corrected.x, corrected.y, corrected.z);
    }
    predictedRef.current = corrected;
    if (!renderSelfRef.current) renderSelfRef.current = new THREE.Vector3(corrected.x, corrected.y, corrected.z);
    if (!document.pointerLockElement) yawRef.current = corrected.yaw;
  }, [snapshot]);

  const activeMapId = snapshot.mapId;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: quality !== 'LOW',
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch (error) {
      console.error('No se pudo iniciar la escena WebGL de Hide & Seek.', error);
      return;
    }

    const softwareWebGL = detectSoftwareWebGL(renderer);
    const effectiveQuality: HideSeekQuality = softwareWebGL ? 'LOW' : quality;
    const profile = HIDE_SEEK_QUALITY[effectiveQuality];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.pixelRatio));
    renderer.setSize(host.clientWidth || 1, host.clientHeight || 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = profile.shadows;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute('aria-label', 'Escena 3D de Hide & Seek. Haz clic para jugar.');
    renderer.domElement.tabIndex = 0;
    renderer.domElement.style.cssText =
      'display:block;width:100%;height:100%;outline:none;touch-action:none;cursor:crosshair';
    host.insertBefore(renderer.domElement, host.firstChild);

    const mapDef = getHideSeekMap(activeMapId);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(mapDef.skyColor);
    scene.fog = new THREE.Fog(
      mapDef.fogColor,
      effectiveQuality === 'LOW' ? 54 : 65,
      effectiveQuality === 'HIGH' ? 115 : 96
    );

    const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 180);
    camera.position.set(0, 6, 10);
    scene.add(new THREE.HemisphereLight('#ffffff', '#64748b', 2.2));
    const sun = new THREE.DirectionalLight('#fff0cc', 2.9);
    sun.position.set(-28, 42, -24);
    sun.castShadow = profile.shadows;
    sun.shadow.mapSize.set(
      effectiveQuality === 'HIGH' ? 2048 : 1024,
      effectiveQuality === 'HIGH' ? 2048 : 1024
    );
    sun.shadow.camera.left = -42;
    sun.shadow.camera.right = 42;
    sun.shadow.camera.top = 42;
    sun.shadow.camera.bottom = -42;
    sun.shadow.normalBias = 0.035;
    scene.add(sun);
    const fill = new THREE.DirectionalLight('#d5f4ff', 0.8);
    fill.position.set(25, 18, 28);
    scene.add(fill);

    let disposed = false;
    let mapGroup: THREE.Group | null = null;
    void loadMapScene(mapDef.id, effectiveQuality).then((loadedGroup) => {
      if (disposed) {
        disposeObject(loadedGroup);
        return;
      }
      mapGroup = loadedGroup;
      scene.add(loadedGroup);
    });

    const entityVisuals = new Map<string, VisualEntity>();
    const effects = new Map<string, VisualEffect>();
    // Pre-allocated vectors: zero per-frame allocations inside animate()
    const targetSelf = new THREE.Vector3();
    const predictedTargetVec = new THREE.Vector3();
    const cameraTarget = new THREE.Vector3();
    const cameraDesired = new THREE.Vector3();
    const clock = new THREE.Clock();
    let raf = 0;
    let lastInputAt = 0;
    let lastDrawAt = 0;
    let animationTime = 0;

    const onResize = () => {
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    resizeObserver?.observe(host);
    window.addEventListener('resize', onResize);
    onResize();

    const isGameFocused = () =>
      document.pointerLockElement === renderer.domElement || containerFocusRef.current;

    const onPointerDown = (event: PointerEvent) => {
      if (!connectedRef.current) return;
      containerFocusRef.current = true;
      renderer.domElement.focus({ preventScroll: true });
      try {
        const request = renderer.domElement.requestPointerLock?.();
        if (request && typeof (request as Promise<void>).catch === 'function') {
          void (request as Promise<void>).catch(() => undefined);
        }
      } catch {
        // Pointer lock may not be available in embedded iframes
      }
      if (event.button === 0) {
        const current = snapshotRef.current;
        if (current.self.role !== 'SEEKER' || current.phase !== 'SEEKING') return;
        const self = current.players.find((entity) => entity.isSelf);
        if (!self) return;
        const target = current.players
          .filter((entity) => !entity.isSelf && entity.role === 'HIDER' && entity.connected)
          .map((entity) => ({ entity, distance: Math.hypot(entity.x - self.x, entity.z - self.z) }))
          .filter(({ distance }) => distance <= HIDE_SEEK_RULES.tagRadius)
          .sort((a, b) => a.distance - b.distance)[0];
        if (target) {
          gameSfx.playTag();
          callbacksRef.current.onTag(target.entity.entityId);
        }
      }
    };

    const onMouseMove = (event: MouseEvent) => {
      if (document.pointerLockElement !== renderer.domElement || !connectedRef.current) return;
      yawRef.current += event.movementX * 0.0027;
      yawRef.current = Math.atan2(Math.sin(yawRef.current), Math.cos(yawRef.current));
      camera.userData.pitch = clamp(
        (camera.userData.pitch ?? 0.24) - event.movementY * 0.0019,
        -0.05,
        0.72
      );
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isGameFocused() || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (
        /^(ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Space|ShiftLeft|ShiftRight|KeyW|KeyA|KeyS|KeyD|KeyQ|Digit[1-4])$/.test(
          event.code
        )
      ) {
        event.preventDefault();
      }
      keysRef.current.add(event.code);
      if (!connectedRef.current) return;
      const current = snapshotRef.current;
      const activeCatalog = getHideSeekMap(current.mapId).propsCatalog;
      if (event.code === 'KeyQ' && current.self.role === 'HIDER' && Date.now() >= transformReadyRef.current) {
        const currentType = current.self.propType;
        const idx = currentType === null ? -1 : activeCatalog.indexOf(currentType);
        const next = activeCatalog[(idx + 1) % activeCatalog.length];
        transformReadyRef.current = Date.now() + HIDE_SEEK_RULES.transformCooldownMs;
        gameSfx.playTransform();
        callbacksRef.current.onTransform(next);
      }
      const ability =
        ABILITY_KEYS[event.code.replace('Numpad', '')] ??
        (event.code.startsWith('Digit') ? ABILITY_KEYS[event.code.slice(-1)] : undefined);
      if (
        ability &&
        ABILITY_ROLES[ability] === current.self.role &&
        Date.now() >= (cooldownRef.current[ability] ?? 0)
      ) {
        cooldownRef.current = {
          ...cooldownRef.current,
          [ability]: Date.now() + HIDE_SEEK_RULES.abilities[ability].cooldownMs,
        };
        if (ability === 'SPRINT') {
          sprintUntilRef.current = Date.now() + HIDE_SEEK_RULES.abilities.SPRINT.durationMs;
        }
        gameSfx.playAbility();
        callbacksRef.current.onAbility(ability);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      keysRef.current.delete(event.code);
    };
    const onWindowBlur = () => {
      keysRef.current.clear();
      containerFocusRef.current = false;
    };
    const onPointerLockChange = () => {
      if (document.pointerLockElement !== renderer.domElement) containerFocusRef.current = false;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('keydown', onKeyDown, { passive: false });
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    const addEffect = (effect: HideSeekGameSnapshot['effects'][number]) => {
      if (effects.has(effect.id)) return;
      const root = new THREE.Group();
      root.position.set(effect.x, effect.y, effect.z);
      const ring = mesh(
        new THREE.TorusGeometry(0.68, 0.09, 8, 24),
        material('#f6d66d', 0.4, { emissive: '#edb950', emissiveIntensity: 0.24 }),
        0,
        0.08,
        0
      );
      ring.rotation.x = Math.PI / 2;
      const ghost = mesh(
        new THREE.SphereGeometry(0.35, 10, 8),
        material('#fff0ae', 0.5, {
          transparent: true,
          opacity: 0.65,
          emissive: '#ffd86b',
          emissiveIntensity: 0.26,
        }),
        0,
        0.85,
        0
      );
      ghost.scale.set(0.8, 1.25, 0.8);
      root.add(ring, ghost);
      scene.add(root);
      effects.set(effect.id, { root, expiresAt: effect.expiresAt });
    };

    const animate = () => {
      raf = window.requestAnimationFrame(animate);
      const frameNow = performance.now();
      if (softwareWebGL && frameNow - lastDrawAt < 50) return;
      lastDrawAt = frameNow;

      const delta = Math.min(clock.getDelta(), 0.1);
      animationTime += delta;
      const now = Date.now();
      const current = snapshotRef.current;
      const currentMapDef = getHideSeekMap(current.mapId);
      const selfEntity = current.players.find((entity) => entity.isSelf);

      if (selfEntity && connectedRef.current) {
        if (!predictedRef.current) predictedRef.current = snapshotBody(selfEntity);
        const keys = keysRef.current;
        const forward =
          Number(keys.has('KeyW') || keys.has('ArrowUp')) -
          Number(keys.has('KeyS') || keys.has('ArrowDown'));
        const strafe =
          Number(keys.has('KeyD') || keys.has('ArrowRight')) -
          Number(keys.has('KeyA') || keys.has('ArrowLeft'));
        const jump = keys.has('Space');
        const wantsSprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
        const input: HideSeekInput = {
          sequence: sequenceRef.current + 1,
          forward,
          strafe,
          yaw: yawRef.current,
          jump,
          sprint: wantsSprint,
        };
        const canMove =
          current.phase !== 'RESULTS' &&
          (current.phase === 'SEEKING' || current.self.role === 'HIDER');
        const motionInput: MotionInput = {
          forward,
          strafe,
          yaw: yawRef.current,
          jump,
          sprint: wantsSprint,
        };
        predictedRef.current = moveCharacter(
          predictedRef.current,
          motionInput,
          delta,
          {
            role: current.self.role,
            propType: current.self.propType,
            sprintActive: now < sprintUntilRef.current,
            canMove,
          },
          currentMapDef.colliders,
          currentMapDef.walkableLimit
        );
        yawRef.current = predictedRef.current.yaw;
        if (!renderSelfRef.current) {
          renderSelfRef.current = new THREE.Vector3(
            predictedRef.current.x,
            predictedRef.current.y,
            predictedRef.current.z
          );
        }
        const blend = 1 - Math.exp(-delta * 10);
        predictedTargetVec.set(
          predictedRef.current.x,
          predictedRef.current.y,
          predictedRef.current.z
        );
        renderSelfRef.current.lerp(predictedTargetVec, blend);

        if (canMove && (forward !== 0 || strafe !== 0)) {
          gameSfx.playStep(now < sprintUntilRef.current && wantsSprint);
        }

        if (now - lastInputAt >= 50) {
          lastInputAt = now;
          sequenceRef.current += 1;
          input.sequence = sequenceRef.current;
          pendingRef.current.push({ input, dt: Math.max(0.001, delta) });
          if (pendingRef.current.length > 60) {
            pendingRef.current.splice(0, pendingRef.current.length - 60);
          }
          callbacksRef.current.onInput(input);
        }
      } else if (!connectedRef.current) {
        keysRef.current.clear();
      }

      const selfPosition = renderSelfRef.current;
      if (selfEntity && selfPosition) {
        targetSelf.set(selfPosition.x, selfPosition.y, selfPosition.z);
        cameraTarget.set(targetSelf.x, targetSelf.y + 1.18, targetSelf.z);
        const yaw = yawRef.current;
        const pitch = camera.userData.pitch ?? 0.24;
        const distance = 7.6;
        cameraDesired.set(
          cameraTarget.x + Math.sin(yaw) * Math.cos(pitch) * distance,
          cameraTarget.y + 2.2 + Math.sin(pitch) * distance,
          cameraTarget.z + Math.cos(yaw) * Math.cos(pitch) * distance
        );
        camera.position.lerp(cameraDesired, 1 - Math.exp(-delta * 6.5));
        camera.lookAt(cameraTarget);
      }

      const liveIds = new Set(current.players.map((entity) => entity.entityId));
      for (const [id, visual] of entityVisuals) {
        if (!liveIds.has(id)) {
          scene.remove(visual.root);
          disposeObject(visual.root);
          entityVisuals.delete(id);
        }
      }
      for (const entity of current.players) {
        let visual = entityVisuals.get(entity.entityId);
        const desiredAppearanceKey =
          entity.renderType === 'AVATAR' ? getAppearanceKey(entity.appearance) : undefined;
        if (
          !visual ||
          visual.type !== entity.renderType ||
          (entity.renderType === 'AVATAR' && visual.appearanceKey !== desiredAppearanceKey)
        ) {
          if (visual) {
            scene.remove(visual.root);
            disposeObject(visual.root);
          }
          visual = createEntityVisual(entity, profile.foliage >= 0.9);
          visual.root.position.set(entity.x, entity.y, entity.z);
          entityVisuals.set(entity.entityId, visual);
          scene.add(visual.root);
        }

        const isSelf = Boolean(entity.isSelf);
        let groundY = visual.root.position.y;
        if (isSelf && selfPosition) {
          visual.root.position.set(selfPosition.x, selfPosition.y, selfPosition.z);
          groundY = selfPosition.y;
          visual.root.rotation.y =
            entity.renderType === 'AVATAR' ? yawRef.current + Math.PI : yawRef.current;
        } else {
          const maxSpeed = entity.sprinting
            ? HIDE_SEEK_RULES.sprintSpeed
            : entity.renderType === 'AVATAR'
              ? HIDE_SEEK_RULES.seekerSpeed
              : HIDE_SEEK_RULES.propSpeed;
          const lead = Math.min(0.075, (HIDE_SEEK_RULES.snapshotTickMs / 1000) * 1.5);
          const vx = clamp(entity.velocityX * lead, -maxSpeed * 0.1, maxSpeed * 0.1);
          const vz = clamp(entity.velocityZ * lead, -maxSpeed * 0.1, maxSpeed * 0.1);
          const tx = entity.x + vx;
          const tz = entity.z + vz;
          const follow = 1 - Math.exp(-delta * 13);
          visual.root.position.x += (tx - visual.root.position.x) * follow;
          visual.root.position.y += (entity.y - visual.root.position.y) * follow;
          visual.root.position.z += (tz - visual.root.position.z) * follow;
          groundY = visual.root.position.y;
          visual.root.rotation.y = smoothAngle(
            visual.root.rotation.y,
            entity.yaw + (entity.renderType === 'AVATAR' ? Math.PI : 0),
            follow
          );
        }

        const running = entity.isSelf
          ? now < sprintUntilRef.current &&
            (keysRef.current.has('ShiftLeft') || keysRef.current.has('ShiftRight'))
          : entity.sprinting;
        const moving = entity.isSelf
          ? Math.hypot(predictedRef.current?.velocityX ?? 0, predictedRef.current?.velocityZ ?? 0) > 0.08
          : entity.moving;
        const stride = moving ? (running ? 11 : 7) : 1.3;
        visual.legs.forEach((leg, index) => {
          leg.rotation.x = moving
            ? Math.sin(animationTime * stride + visual!.phase + index * Math.PI) *
              (running ? 0.62 : 0.43)
            : Math.sin(animationTime * 1.4 + visual!.phase + index) * 0.035;
        });
        visual.arms.forEach((arm, index) => {
          arm.rotation.x = moving
            ? -Math.sin(animationTime * stride + visual!.phase + index * Math.PI) *
              (running ? 0.64 : 0.42)
            : Math.sin(animationTime * 1.2 + visual!.phase + index) * 0.035;
        });
        visual.trailMeshes.forEach((orb, idx) => {
          orb.visible = moving || running;
          orb.position.y = 0.25 + ((animationTime * 1.6 + idx * 0.25) % 0.65);
        });
        const bob =
          entity.renderType === 'AVATAR' && moving
            ? Math.abs(Math.sin(animationTime * stride * 2)) * 0.055
            : 0;
        visual.root.position.y = groundY + bob;
        setOpacity(visual, entity.camouflaged || !entity.connected);
      }

      for (const effect of current.effects) addEffect(effect);
      for (const [id, effect] of effects) {
        if (effect.expiresAt <= now) {
          scene.remove(effect.root);
          disposeObject(effect.root);
          effects.delete(id);
          continue;
        }
        const life = clamp(
          (effect.expiresAt - now) / HIDE_SEEK_RULES.abilities.DECOY.durationMs,
          0,
          1
        );
        const wobble = Math.sin(animationTime * 3.8 + id.length) * 0.12;
        effect.root.rotation.y += delta * 0.8;
        effect.root.scale.setScalar(0.85 + (1 - life) * 0.42 + wobble);
        effect.root.position.y = 0.05 + Math.sin(animationTime * 2.8 + id.length) * 0.12;
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(raf);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
      if (mapGroup) disposeObject(mapGroup);
      disposeObject(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [quality, activeMapId]);

  return (
    <div
      ref={hostRef}
      className="hide-seek-game-scene"
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: 280,
        overflow: 'hidden',
        background: getHideSeekMap(activeMapId).skyColor,
      }}
    >
      <div
        aria-live="polite"
        role="status"
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 2,
          display: isConnected ? 'none' : 'grid',
          placeItems: 'center',
          padding: 24,
          pointerEvents: 'none',
          background: 'rgba(19, 44, 56, 0.54)',
          color: '#fff7df',
          textAlign: 'center',
          font: '600 16px/1.5 system-ui, sans-serif',
          textShadow: '0 2px 8px rgba(0,0,0,.35)',
        }}
      >
        <span>
          <strong style={{ display: 'block', fontSize: 21 }}>Reconectando…</strong>
          La partida está pausada mientras vuelve la conexión.
        </span>
      </div>
    </div>
  );
}
