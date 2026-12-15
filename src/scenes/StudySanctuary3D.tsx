import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ChevronDown, ChevronUp, Pause, Play, RotateCcw, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useToast } from '../contexts/ToastContext.tsx';

type CameraPreset = 'general' | 'orrery' | 'books';
type LightingMood = 'morning' | 'sunset' | 'night';

const CAMERA_TARGETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  general: { pos: [3.2, 2.35, 3.6], target: [0, 1.05, 0] },
  orrery: { pos: [1.35, 1.65, 1.75], target: [0.05, 1.32, 0] },
  books: { pos: [-1.75, 1.75, 1.9], target: [-0.85, 1.05, -0.1] },
};

const MOOD_CONFIG: Record<
  LightingMood,
  { bg: number; fogDensity: number; keyColor: number; keyInt: number; hemiSky: number; hemiGround: number; lampInt: number }
> = {
  morning: {
    bg: 0xf1f5f9,
    fogDensity: 0.045,
    keyColor: 0xfff5e4,
    keyInt: 2.2,
    hemiSky: 0xdbeafe,
    hemiGround: 0x94a3b8,
    lampInt: 0.2,
  },
  sunset: {
    bg: 0xfef3e2,
    fogDensity: 0.05,
    keyColor: 0xffb878,
    keyInt: 2.4,
    hemiSky: 0xfde68a,
    hemiGround: 0x64748b,
    lampInt: 1.4,
  },
  night: {
    bg: 0x0f172a,
    fogDensity: 0.055,
    keyColor: 0x93c5fd,
    keyInt: 1.15,
    hemiSky: 0x334155,
    hemiGround: 0x0f172a,
    lampInt: 3.4,
  },
};

const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();

function createProceduralWoodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#c8a37e';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 140; i++) {
    const y = (i / 140) * 512;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(130, 88, 52, 0.14)' : 'rgba(235, 205, 175, 0.12)';
    ctx.lineWidth = 1 + (i % 4);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170, y + Math.sin(i) * 8, 340, y - Math.cos(i) * 8, 512, y);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.42)');
  grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.16)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function StudySanctuary3D({ compact = false }: { compact?: boolean }) {
  const { refreshProfile, darkMode } = useAuth();
  const { showToast } = useToast();

  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('general');
  const [mood, setMood] = useState<LightingMood>(darkMode ? 'night' : 'morning');

  // Focus timer state (25m default)
  const [durationMins, setDurationMins] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const stateRef = useRef({
    cameraPreset: 'general' as CameraPreset,
    transitioningCamera: false,
    mood: (darkMode ? 'night' : 'morning') as LightingMood,
    timerRunning: false,
    progressRatio: 0,
  });

  useEffect(() => {
    stateRef.current.cameraPreset = cameraPreset;
    stateRef.current.transitioningCamera = true;
  }, [cameraPreset]);

  useEffect(() => {
    stateRef.current.mood = mood;
  }, [mood]);

  useEffect(() => {
    stateRef.current.timerRunning = timerRunning;
    stateRef.current.progressRatio = 1 - secondsLeft / Math.max(1, durationMins * 60);
  }, [timerRunning, secondsLeft, durationMins]);

  // Countdown effect
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  // Auto-claim verified XP when focus timer completes
  useEffect(() => {
    if (secondsLeft === 0 && !timerRunning && !claiming) {
      setClaiming(true);
      apiFetch<{ reward: { xpAdded: number } }>('/api/gamification/focus-complete', {
        method: 'POST',
        body: JSON.stringify({ minutes: durationMins }),
      })
        .then((res) => {
          if (res.reward.xpAdded > 0) {
            showToast(`Sesión de estudio completada (+${res.reward.xpAdded} XP)`, 'success');
            refreshProfile();
          } else {
            showToast('Sesión completada. Espera unos minutos antes de registrar otra recompensa.', 'info');
          }
        })
        .catch(() => {})
        .finally(() => {
          setClaiming(false);
          setSecondsLeft(durationMins * 60);
        });
    }
  }, [secondsLeft, timerRunning, claiming, durationMins, showToast, refreshProfile]);

  // Keyboard H toggle for dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.key === 'h' || e.key === 'H') &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        setDockOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 500;
    renderer.setSize(width, height);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const onContextRestored = () => {
      setWebglError(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const initialMood = MOOD_CONFIG[stateRef.current.mood];
    scene.background = new THREE.Color(initialMood.bg);
    scene.fog = new THREE.FogExp2(initialMood.bg, initialMood.fogDensity);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
    camera.position.set(...CAMERA_TARGETS.general.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...CAMERA_TARGETS.general.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 1.4;
    controls.maxDistance = 7.5;
    controls.maxPolarAngle = Math.PI / 2 - 0.04;
    controls.addEventListener('start', () => {
      stateRef.current.transitioningCamera = false;
    });

    // Studio 3-point lighting
    const hemiLight = new THREE.HemisphereLight(initialMood.hemiSky, initialMood.hemiGround, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(initialMood.keyColor, initialMood.keyInt);
    keyLight.position.set(4.2, 6.2, 3.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -4.2;
    keyLight.shadow.camera.right = 4.2;
    keyLight.shadow.camera.top = 4.2;
    keyLight.shadow.camera.bottom = -4.2;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    rimLight.position.set(-4, 3.5, -4);
    scene.add(rimLight);

    const lampPointLight = new THREE.PointLight(0xffcf87, initialMood.lampInt, 5.5, 1.8);
    lampPointLight.position.set(1.05, 1.45, -0.35);
    scene.add(lampPointLight);

    // Track disposable resources
    const disposables: Array<{ dispose: () => void }> = [envTex];
    const trackGeo = <T extends THREE.BufferGeometry>(g: T) => {
      disposables.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T) => {
      disposables.push(m);
      return m;
    };

    const woodTex = createProceduralWoodTexture();
    woodTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    disposables.push(woodTex);

    const shadowTex = createRadialShadowTexture();
    disposables.push(shadowTex);

    // Floor & Contact Shadow
    const floorMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.92, metalness: 0.02 })
    );
    const floor = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(14, 64)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const contactMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      })
    );
    const contactPlane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(4.2, 2.6)), contactMat);
    contactPlane.rotation.x = -Math.PI / 2;
    contactPlane.position.y = 0.004;
    scene.add(contactPlane);

    // 1. COMPOSITE DESK GROUP (6 parts)
    const deskGroup = new THREE.Group();
    const topShape = new THREE.Shape();
    const w = 1.45;
    const d = 0.72;
    const r = 0.06;
    topShape.moveTo(-w + r, -d);
    topShape.lineTo(w - r, -d);
    topShape.quadraticCurveTo(w, -d, w, -d + r);
    topShape.lineTo(w, d - r);
    topShape.quadraticCurveTo(w, d, w - r, d);
    topShape.lineTo(-w + r, d);
    topShape.quadraticCurveTo(-w, d, -w, d - r);
    topShape.lineTo(-w, -d + r);
    topShape.quadraticCurveTo(-w, -d, -w + r, -d);

    const tabletopGeo = trackGeo(
      new THREE.ExtrudeGeometry(topShape, {
        depth: 0.055,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 3,
      })
    );
    tabletopGeo.rotateX(Math.PI / 2);
    const woodMat = trackMat(
      new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.58, metalness: 0.05 })
    );
    const tabletop = new THREE.Mesh(tabletopGeo, woodMat);
    tabletop.position.y = 0.88;
    tabletop.castShadow = true;
    tabletop.receiveShadow = true;
    deskGroup.add(tabletop);

    const steelMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.28, metalness: 0.85 })
    );
    const legGeo = trackGeo(new THREE.CylinderGeometry(0.028, 0.02, 0.84, 16));
    const legOffsets: [number, number][] = [
      [-1.25, -0.54],
      [1.25, -0.54],
      [-1.25, 0.54],
      [1.25, 0.54],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(lx, 0.42, lz);
      leg.castShadow = true;
      deskGroup.add(leg);
    }

    const matBlotter = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.88, metalness: 0.05 })
    );
    const blotter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 0.012, 0.68)), matBlotter);
    blotter.position.set(0.04, 0.898, 0.06);
    blotter.receiveShadow = true;
    deskGroup.add(blotter);
    scene.add(deskGroup);

    // 2. COMPOSITE PRECISION ASTROLABE / ORRERY (8 parts)
    const orreryGroup = new THREE.Group();
    orreryGroup.position.set(0.04, 0.904, 0.04);

    const bronzeMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xb48a48, roughness: 0.22, metalness: 0.92 })
    );
    const cobaltMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.25, metalness: 0.78 })
    );

    const lathePoints = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.19, 0.0),
      new THREE.Vector2(0.17, 0.03),
      new THREE.Vector2(0.07, 0.06),
      new THREE.Vector2(0.045, 0.14),
      new THREE.Vector2(0.08, 0.16),
      new THREE.Vector2(0.0, 0.16),
    ];
    const baseGeo = trackGeo(new THREE.LatheGeometry(lathePoints, 32));
    const baseMesh = new THREE.Mesh(baseGeo, bronzeMat);
    baseMesh.castShadow = true;
    orreryGroup.add(baseMesh);

    const cradleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.15, -0.28),
      new THREE.Vector3(0, 0.28, -0.24),
      new THREE.Vector3(0, 0.42, 0),
      new THREE.Vector3(0, 0.28, 0.24),
      new THREE.Vector3(0, 0.15, 0.28),
    ]);
    const cradleGeo = trackGeo(new THREE.TubeGeometry(cradleCurve, 32, 0.014, 12, false));
    const cradleMesh = new THREE.Mesh(cradleGeo, steelMat);
    cradleMesh.castShadow = true;
    orreryGroup.add(cradleMesh);

    const outerRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.28, 0.014, 16, 48)),
      bronzeMat
    );
    outerRing.position.y = 0.42;
    outerRing.castShadow = true;
    orreryGroup.add(outerRing);

    const midRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.21, 0.011, 16, 48)),
      cobaltMat
    );
    midRing.position.y = 0.42;
    midRing.rotation.x = Math.PI / 4;
    midRing.castShadow = true;
    orreryGroup.add(midRing);

    const innerRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.14, 0.009, 14, 42)),
      steelMat
    );
    innerRing.position.y = 0.42;
    innerRing.rotation.y = Math.PI / 3;
    orreryGroup.add(innerRing);

    const crystalMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x60a5fa,
        roughness: 0.08,
        metalness: 0.05,
        clearcoat: 1.0,
        ior: 1.55,
        transmission: isSoftwareGl ? 0 : 0.85,
        transparent: true,
        opacity: isSoftwareGl ? 0.55 : 1.0,
        thickness: 0.6,
      })
    );
    const coreCrystal = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.075, 0)), crystalMat);
    coreCrystal.position.y = 0.42;
    coreCrystal.castShadow = true;
    orreryGroup.add(coreCrystal);

    const satGeo = trackGeo(new THREE.SphereGeometry(0.022, 16, 16));
    const satA = new THREE.Mesh(satGeo, bronzeMat);
    satA.position.set(0.28, 0, 0);
    outerRing.add(satA);

    const satB = new THREE.Mesh(satGeo, cobaltMat);
    satB.position.set(0, 0.21, 0);
    midRing.add(satB);
    scene.add(orreryGroup);

    // 3. COMPOSITE TEXTBOOK STACK & DESK LAMP (9 parts)
    const booksGroup = new THREE.Group();
    booksGroup.position.set(-0.88, 0.892, -0.08);
    const bookSpecs = [
      { w: 0.36, h: 0.055, d: 0.26, color: 0x1d4ed8, rot: 0.08 },
      { w: 0.33, h: 0.048, d: 0.24, color: 0x0f766e, rot: -0.12 },
      { w: 0.3, h: 0.042, d: 0.22, color: 0xb45309, rot: 0.16 },
    ];
    let curY = 0;
    const pageMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.95, metalness: 0.0 })
    );
    for (const spec of bookSpecs) {
      const sub = new THREE.Group();
      sub.position.y = curY + spec.h / 2;
      sub.rotation.y = spec.rot;

      const coverMat = trackMat(
        new THREE.MeshStandardMaterial({ color: spec.color, roughness: 0.7, metalness: 0.08 })
      );
      const cover = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(spec.w, spec.h, spec.d)),
        coverMat
      );
      cover.castShadow = true;
      cover.receiveShadow = true;
      sub.add(cover);

      const pages = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(spec.w - 0.015, spec.h - 0.012, spec.d - 0.02)),
        pageMat
      );
      pages.position.x = 0.009;
      sub.add(pages);
      booksGroup.add(sub);
      curY += spec.h;
    }
    scene.add(booksGroup);

    // Brass Desk Lamp (5 parts)
    const lampGroup = new THREE.Group();
    lampGroup.position.set(1.06, 0.892, -0.36);
    const lampBase = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.11, 0.13, 0.028, 24)),
      steelMat
    );
    lampBase.position.y = 0.014;
    lampBase.castShadow = true;
    lampGroup.add(lampBase);

    const armGeo = trackGeo(new THREE.CylinderGeometry(0.014, 0.014, 0.38, 12));
    const lowerArm = new THREE.Mesh(armGeo, bronzeMat);
    lowerArm.position.set(0, 0.2, 0.04);
    lowerArm.rotation.x = 0.22;
    lowerArm.castShadow = true;
    lampGroup.add(lowerArm);

    const upperArm = new THREE.Mesh(armGeo, bronzeMat);
    upperArm.position.set(-0.08, 0.45, 0.14);
    upperArm.rotation.z = 0.42;
    upperArm.rotation.x = -0.35;
    upperArm.castShadow = true;
    lampGroup.add(upperArm);

    const shadePts = [
      new THREE.Vector2(0.02, 0.12),
      new THREE.Vector2(0.05, 0.11),
      new THREE.Vector2(0.13, 0.0),
      new THREE.Vector2(0.12, 0.0),
    ];
    const shadeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.35,
        metalness: 0.65,
        side: THREE.DoubleSide,
      })
    );
    const shade = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(shadePts, 24)), shadeMat);
    shade.position.set(-0.16, 0.5, 0.22);
    shade.rotation.z = 0.35;
    shade.castShadow = true;
    lampGroup.add(shade);

    const bulbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.4,
        roughness: 0.2,
      })
    );
    const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.032, 16, 16)), bulbMat);
    bulb.position.set(-0.16, 0.51, 0.22);
    lampGroup.add(bulb);
    scene.add(lampGroup);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const onResize = () => {
      if (!container) return;
      const nw = container.clientWidth || 800;
      const nh = container.clientHeight || 500;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    let lastTime = performance.now();
    const startTime = lastTime;
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const elapsed = (now - startTime) / 1000;

      // Smoothly update lighting mood
      const targetMood = MOOD_CONFIG[stateRef.current.mood];
      (scene.background as THREE.Color).lerp(new THREE.Color(targetMood.bg), 1 - Math.exp(-4 * dt));
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.copy(scene.background as THREE.Color);
        scene.fog.density = THREE.MathUtils.damp(scene.fog.density, targetMood.fogDensity, 4, dt);
      }
      keyLight.color.lerp(new THREE.Color(targetMood.keyColor), 1 - Math.exp(-4 * dt));
      keyLight.intensity = THREE.MathUtils.damp(keyLight.intensity, targetMood.keyInt, 4, dt);
      hemiLight.color.lerp(new THREE.Color(targetMood.hemiSky), 1 - Math.exp(-4 * dt));
      hemiLight.groundColor.lerp(new THREE.Color(targetMood.hemiGround), 1 - Math.exp(-4 * dt));
      lampPointLight.intensity = THREE.MathUtils.damp(lampPointLight.intensity, targetMood.lampInt, 4, dt);
      bulbMat.emissiveIntensity = stateRef.current.mood === 'night' ? 2.2 : 0.8;

      // Animate Orrery smoothly
      const speedMult = stateRef.current.timerRunning ? 2.4 : 0.65;
      outerRing.rotation.y += dt * 0.42 * speedMult;
      midRing.rotation.z += dt * 0.58 * speedMult;
      innerRing.rotation.x += dt * 0.72 * speedMult;
      coreCrystal.rotation.y -= dt * 0.8 * speedMult;
      coreCrystal.position.y = 0.42 + Math.sin(elapsed * 1.8) * 0.012;

      // Damped camera preset transitions
      if (stateRef.current.transitioningCamera) {
        const preset = CAMERA_TARGETS[stateRef.current.cameraPreset];
        _camTargetPos.set(...preset.pos);
        _camTargetLook.set(...preset.target);
        const alpha = 1 - Math.exp(-5 * dt);
        camera.position.lerp(_camTargetPos, alpha);
        controls.target.lerp(_camTargetLook, alpha);
        if (
          camera.position.distanceTo(_camTargetPos) < 0.02 &&
          controls.target.distanceTo(_camTargetLook) < 0.02
        ) {
          stateRef.current.transitioningCamera = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, []);

  const minsStr = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secsStr = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 ${
        compact ? 'h-[360px]' : 'h-[calc(100vh-8.5rem)] min-h-[540px]'
      }`}
    >
      {/* Dedicated WebGL Mount Container */}
      <div ref={mountRef} className="w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-900 p-6 text-center">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Visor 3D no disponible en este navegador
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tu temporizador de concentración sigue activo sin aceleración WebGL.
          </p>
        </div>
      )}

      {/* Minimal Top-Left Timer Readout (No backdrop-filter over WebGL) */}
      <div className="absolute top-4 left-4 z-10 rounded-xl border border-slate-200/90 dark:border-slate-700/90 bg-white/95 dark:bg-slate-900/95 px-4 py-2.5 shadow-sm">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Sala de concentración 3D
        </div>
        <div className="mt-0.5 flex items-baseline gap-2.5">
          <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">
            {minsStr}:{secsStr}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {timerRunning ? 'En curso' : 'En pausa'}
          </span>
        </div>
      </div>

      {/* Collapsible Unified Bottom Dock */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-[min(860px,94%)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockOpen((v) => !v)}
          className="mb-1.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          <span>{dockOpen ? 'Ocultar controles' : 'Mostrar controles'}</span>
        </button>

        {dockOpen && (
          <div className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-4 py-3 shadow-lg flex flex-wrap items-center justify-between gap-3">
            {/* Focus Controls */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTimerRunning((r) => !r)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
              >
                {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{timerRunning ? 'Pausar' : 'Iniciar'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setSecondsLeft(durationMins * 60);
                }}
                aria-label="Reiniciar temporizador"
                className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
                {[25, 45].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setTimerRunning(false);
                      setDurationMins(m);
                      setSecondsLeft(m * 60);
                    }}
                    className={`px-2 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                      durationMins === m
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>

            {/* Camera Presets */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
              {(
                [
                  ['general', 'General'],
                  ['orrery', 'Astrolabio'],
                  ['books', 'Escritorio'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCameraPreset(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    cameraPreset === key
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Lighting Moods */}
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
              {(
                [
                  ['morning', 'Mañana'],
                  ['sunset', 'Atardecer'],
                  ['night', 'Noche'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMood(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                    mood === key
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="hidden sm:flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>+{Math.round(durationMins * 0.8)} XP al terminar</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
