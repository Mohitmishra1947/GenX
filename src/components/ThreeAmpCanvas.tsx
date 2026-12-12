import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { NEON_THEMES } from '../themes/neon';
import type { AudioMetrics, NeonThemeId, ShaderTextureMode } from '../types/amp';

interface ThreeAmpCanvasProps {
  mode: ShaderTextureMode;
  neonTheme: NeonThemeId;
  power: boolean;
  tubeDrive: number;
  getMetrics: () => AudioMetrics;
}

function createBrushedMetalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#848484';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y++) {
    const shade = 92 + Math.floor(Math.random() * 88);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, 512, 1);
  }
  for (let i = 0; i < 8500; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = Math.random() > 0.5 ? 245 : 24;
    ctx.fillStyle = `rgba(${v},${v},${v},0.2)`;
    ctx.fillRect(x, y, 2 + Math.random() * 20, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

function createStoneTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#5a5d64';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = 1 + Math.random() * 5;
    const shade = 44 + Math.floor(Math.random() * 145);
    ctx.fillStyle = `rgba(${shade},${shade},${shade},0.34)`;
    ctx.fillRect(x, y, s, s * (0.6 + Math.random()));
  }

  ctx.strokeStyle = 'rgba(18, 20, 24, 0.55)';
  ctx.lineWidth = 2;
  for (let row = 0; row < 8; row++) {
    const y = row * 64;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
    const offset = (row % 2) * 48;
    for (let col = 0; col < 6; col++) {
      const x = (col * 96 + offset) % 512;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 64);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

/**
 * Generates a procedural monochrome softbox studio environment map
 * so metallic chrome, glass, and stone surfaces show realistic specular reflections.
 */
function createStudioEnvironment(
  renderer: THREE.WebGLRenderer,
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0b0c0f);

  const softboxGeo = new THREE.PlaneGeometry(14, 6);
  const topBox = new THREE.Mesh(
    softboxGeo,
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }),
  );
  topBox.position.set(0, 9, 0);
  topBox.rotation.x = Math.PI / 2;

  const leftStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 14),
    new THREE.MeshBasicMaterial({ color: 0xd0d6e0, side: THREE.DoubleSide }),
  );
  leftStrip.position.set(-10, 1, 2);
  leftStrip.rotation.y = Math.PI / 2;

  const rightStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 14),
    new THREE.MeshBasicMaterial({ color: 0x9aa2b0, side: THREE.DoubleSide }),
  );
  rightStrip.position.set(10, 2, -2);
  rightStrip.rotation.y = -Math.PI / 2;

  const backGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 8),
    new THREE.MeshBasicMaterial({ color: 0x5c6270, side: THREE.DoubleSide }),
  );
  backGlow.position.set(0, 3, -12);

  envScene.add(topBox, leftStrip, rightStrip, backGlow);
  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return envRT;
}

export function ThreeAmpCanvas({
  mode,
  neonTheme,
  power,
  tubeDrive,
  getMetrics,
}: ThreeAmpCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const modeRef = useRef<ShaderTextureMode>(mode);
  const neonHexRef = useRef<number>(NEON_THEMES[neonTheme].threeHex);
  const powerRef = useRef<boolean>(power);
  const driveRef = useRef<number>(tubeDrive);
  const metricsFnRef = useRef(getMetrics);

  useEffect(() => {
    modeRef.current = mode;
    neonHexRef.current = NEON_THEMES[neonTheme].threeHex;
    powerRef.current = power;
    driveRef.current = tubeDrive;
    metricsFnRef.current = getMetrics;
  }, [mode, neonTheme, power, tubeDrive, getMetrics]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x07080a, 0.027);

    const camera = new THREE.PerspectiveCamera(
      48,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      150,
    );

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;
    container.appendChild(renderer.domElement);

    const envRT = createStudioEnvironment(renderer);
    scene.environment = envRT.texture;

    // Studio Lighting Rig
    const ambient = new THREE.AmbientLight(0xd8dde6, 0.45);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.8);
    keyLight.position.set(7, 11, 8);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xe4e8f0, 2.2);
    rimLight.position.set(-9, 3, -7);
    scene.add(rimLight);

    const underLight = new THREE.DirectionalLight(0x8c94a3, 1.0);
    underLight.position.set(0, -8, 4);
    scene.add(underLight);

    const pulseLight = new THREE.PointLight(0xffffff, 2.5, 32);
    pulseLight.position.set(0, 1.8, 5);
    scene.add(pulseLight);

    const metalBump = createBrushedMetalTexture();
    const stoneBump = createStoneTexture();

    const liquidChromeMaterial = new THREE.MeshStandardMaterial({
      color: 0xeff2f7,
      metalness: 0.97,
      roughness: 0.08,
      envMapIntensity: 1.65,
    });

    const chromeMaterial = new THREE.MeshStandardMaterial({
      color: 0xdbe0e8,
      metalness: 0.92,
      roughness: 0.16,
      bumpMap: metalBump,
      bumpScale: 0.05,
      envMapIntensity: 1.4,
    });

    const obsidianMaterial = new THREE.MeshStandardMaterial({
      color: 0x1b1d24,
      metalness: 0.82,
      roughness: 0.26,
      bumpMap: metalBump,
      bumpScale: 0.06,
      envMapIntensity: 1.1,
    });

    const matteCharcoal = new THREE.MeshStandardMaterial({
      color: 0x101115,
      metalness: 0.42,
      roughness: 0.56,
      bumpMap: metalBump,
      bumpScale: 0.04,
    });

    const stoneMaterial = new THREE.MeshStandardMaterial({
      color: 0x7b808b,
      metalness: 0.12,
      roughness: 0.85,
      map: stoneBump,
      bumpMap: stoneBump,
      bumpScale: 0.16,
      envMapIntensity: 0.55,
    });

    const darkRockMaterial = new THREE.MeshStandardMaterial({
      color: 0x2b2e36,
      metalness: 0.1,
      roughness: 0.92,
      map: stoneBump,
      bumpMap: stoneBump,
      bumpScale: 0.2,
      envMapIntensity: 0.4,
    });

    const wireMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.22,
    });

    const glassMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xf4f7fc,
      metalness: 0.08,
      roughness: 0.05,
      transmission: 0.72,
      transparent: true,
      opacity: 0.62,
      envMapIntensity: 1.8,
    });

    // 3D Studio Floor Grid + Stage Ring (for futuristic hardware modes)
    const floorGrid = new THREE.GridHelper(44, 44, 0x6b7280, 0x22252d);
    floorGrid.position.y = -3.1;
    (floorGrid.material as THREE.Material).transparent = true;
    (floorGrid.material as THREE.Material).opacity = 0.38;
    scene.add(floorGrid);

    const stageRing = new THREE.Mesh(
      new THREE.RingGeometry(4.5, 4.58, 96),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.26,
      }),
    );
    stageRing.rotation.x = -Math.PI / 2;
    stageRing.position.y = -3.08;
    scene.add(stageRing);

    const pillarsGroup = new THREE.Group();
    const pillarMeshes: THREE.Mesh[] = [];
    const pillarGeo = new THREE.BoxGeometry(0.42, 1, 0.42);
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const radius = 6.3;
      const m = new THREE.Mesh(
        pillarGeo,
        i % 2 === 0 ? obsidianMaterial : chromeMaterial,
      );
      m.position.set(
        Math.cos(angle) * radius,
        -2.4,
        Math.sin(angle) * radius - 1.0,
      );
      pillarMeshes.push(m);
      pillarsGroup.add(m);
    }
    scene.add(pillarsGroup);

    const satellitesGroup = new THREE.Group();
    satellitesGroup.position.y = 0.55;
    const satellitePods: THREE.Group[] = [];
    const satGeo = new THREE.OctahedronGeometry(0.26, 0);
    const satRingGeo = new THREE.TorusGeometry(0.44, 0.022, 12, 48);
    for (let i = 0; i < 4; i++) {
      const pod = new THREE.Group();
      const core = new THREE.Mesh(satGeo, liquidChromeMaterial);
      const halo = new THREE.Mesh(satRingGeo, wireMaterial);
      pod.add(core, halo);
      satellitePods.push(pod);
      satellitesGroup.add(pod);
    }
    scene.add(satellitesGroup);

    // ------------------------------------------------------------------
    // 1) POLISHED STONE VAULT / GOTHIC RUIN HALL ('cathedral')
    // ------------------------------------------------------------------
    const cathedralGroup = new THREE.Group();
    const vaultFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(14, 14.5, 0.4, 36),
      darkRockMaterial,
    );
    vaultFloor.position.y = -3.3;
    cathedralGroup.add(vaultFloor);

    // Tiered stone slab rings around altar
    const daisOuter = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 3.5, 0.22, 24),
      darkRockMaterial,
    );
    daisOuter.position.set(0, -3.02, -0.4);
    const daisInner = new THREE.Mesh(
      new THREE.CylinderGeometry(2.2, 2.4, 0.24, 24),
      stoneMaterial,
    );
    daisInner.position.set(0, -2.84, -0.4);
    cathedralGroup.add(daisOuter, daisInner);

    // Central carved stone altar + floating glowing harmonic halo
    const altarBase = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.34, 1.75),
      stoneMaterial,
    );
    altarBase.position.set(0, -2.6, -0.4);
    const altarBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.18, 1.35, 1.18),
      stoneMaterial,
    );
    altarBody.position.set(0, -1.78, -0.4);
    const altarCap = new THREE.Mesh(
      new THREE.BoxGeometry(1.62, 0.22, 1.62),
      stoneMaterial,
    );
    altarCap.position.set(0, -1.04, -0.4);
    const altarHalo = new THREE.Mesh(
      new THREE.TorusGeometry(0.95, 0.035, 14, 64),
      liquidChromeMaterial,
    );
    altarHalo.position.set(0, -0.15, -0.4);
    cathedralGroup.add(altarBase, altarBody, altarCap, altarHalo);

    // Dual-layer volumetric overhead god-ray shaft
    const godRayMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const godRayOuter = new THREE.Mesh(
      new THREE.ConeGeometry(4.5, 13, 36, 1, true),
      godRayMat,
    );
    godRayOuter.position.set(0.35, 2.9, -0.4);
    godRayOuter.rotation.z = -0.14;

    const godRayInnerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.18,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const godRayInner = new THREE.Mesh(
      new THREE.ConeGeometry(2.1, 12.5, 32, 1, true),
      godRayInnerMat,
    );
    godRayInner.position.set(0.35, 2.9, -0.4);
    godRayInner.rotation.z = -0.14;
    cathedralGroup.add(godRayOuter, godRayInner);

    // Fluted Stone Columns with double plinths & capitals
    const colPositions: Array<[number, number]> = [
      [-3.9, -2.8],
      [-3.5, 0.8],
      [-4.2, 4.2],
      [3.9, -2.8],
      [3.5, 0.8],
      [4.2, 4.2],
      [-1.75, -4.6],
      [1.75, -4.6],
    ];
    colPositions.forEach(([cx, cz]) => {
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(1.12, 0.42, 1.12),
        stoneMaterial,
      );
      plinth.position.set(cx, -2.9, cz);
      const subPlinth = new THREE.Mesh(
        new THREE.CylinderGeometry(0.48, 0.56, 0.28, 16),
        stoneMaterial,
      );
      subPlinth.position.set(cx, -2.56, cz);
      // Fluted 16-sided shaft
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(0.34, 0.42, 6.6, 16),
        stoneMaterial,
      );
      shaft.position.set(cx, 0.78, cz);
      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.39, 0.065, 10, 20),
        stoneMaterial,
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.set(cx, 3.98, cz);
      const capital = new THREE.Mesh(
        new THREE.BoxGeometry(1.18, 0.38, 1.18),
        stoneMaterial,
      );
      capital.position.set(cx, 4.28, cz);
      cathedralGroup.add(plinth, subPlinth, shaft, collar, capital);
    });

    // Vaulted ribbed arches across rear & sides
    [-1.75, 0, 1.75].forEach((ax) => {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(1.75, 0.24, 12, 32, Math.PI),
        stoneMaterial,
      );
      arch.position.set(ax, 4.18, -4.6);
      cathedralGroup.add(arch);
    });
    [-3.7, 3.7].forEach((sx) => {
      const sideArch = new THREE.Mesh(
        new THREE.TorusGeometry(1.8, 0.22, 12, 28, Math.PI),
        stoneMaterial,
      );
      sideArch.rotation.y = Math.PI / 2;
      sideArch.position.set(sx, 4.18, -1.0);
      cathedralGroup.add(sideArch);
    });

    // Stepped stone stairways
    for (let s = 0; s < 6; s++) {
      const step = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, 0.34, 0.85),
        darkRockMaterial,
      );
      step.position.set(0, -2.95 + s * 0.34, -5.6 - s * 0.68);
      cathedralGroup.add(step);
    }

    // Displaced jagged cavern boulders
    const boulderGeo = new THREE.DodecahedronGeometry(0.9, 1);
    const bPos = boulderGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const n = 0.76 + Math.sin(i * 3.1) * 0.28;
      bPos.setXYZ(
        i,
        bPos.getX(i) * n,
        bPos.getY(i) * (0.65 + (i % 3) * 0.14),
        bPos.getZ(i) * n,
      );
    }
    boulderGeo.computeVertexNormals();
    const boulderLayouts: Array<[number, number, number, number]> = [
      [-5.6, -2.7, 1.4, 1.65],
      [-2.3, -2.85, 2.3, 0.9],
      [2.8, -2.75, 1.9, 1.15],
      [5.4, -2.55, -0.8, 1.85],
      [-5.8, -2.5, -3.5, 1.55],
      [5.9, -2.6, -3.8, 1.5],
    ];
    boulderLayouts.forEach(([bx, by, bz, scale], idx) => {
      const rock = new THREE.Mesh(boulderGeo, darkRockMaterial);
      rock.position.set(bx, by, bz);
      rock.scale.setScalar(scale);
      rock.rotation.set(idx * 0.7, idx * 1.1, 0);
      cathedralGroup.add(rock);
    });
    scene.add(cathedralGroup);

    // ------------------------------------------------------------------
    // 2) POLISHED CAVERN RELIC SANCTUARY ('relic')
    // ------------------------------------------------------------------
    const relicGroup = new THREE.Group();
    const relicFloor = new THREE.Mesh(
      new THREE.CylinderGeometry(12.5, 13, 0.4, 32),
      darkRockMaterial,
    );
    relicFloor.position.y = -3.3;
    const relicPedestalBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.85, 0.45, 8),
      darkRockMaterial,
    );
    relicPedestalBase.position.set(0, -2.9, 0);
    const relicPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.35, 1.45, 8),
      stoneMaterial,
    );
    relicPedestal.position.set(0, -2.0, 0);
    const relicTrimRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.06, 0.055, 12, 48),
      chromeMaterial,
    );
    relicTrimRing.rotation.x = Math.PI / 2;
    relicTrimRing.position.set(0, -1.28, 0);

    // Multi-layered floating acoustic crystal + glass shell + 3 gimbal rings
    const relicCrystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 0),
      liquidChromeMaterial,
    );
    relicCrystal.position.set(0, 0.45, 0);
    const relicGlassShell = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.36, 0),
      glassMaterial,
    );
    relicGlassShell.position.set(0, 0.45, 0);
    const relicCrystalWire = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.68, 0),
      wireMaterial,
    );
    relicCrystalWire.position.set(0, 0.45, 0);

    const relicGimbalA = new THREE.Mesh(
      new THREE.TorusGeometry(2.15, 0.045, 16, 80),
      liquidChromeMaterial,
    );
    relicGimbalA.position.set(0, 0.45, 0);
    const relicGimbalB = new THREE.Mesh(
      new THREE.TorusGeometry(2.48, 0.032, 16, 80),
      chromeMaterial,
    );
    relicGimbalB.position.set(0, 0.45, 0);
    const relicGimbalC = new THREE.Mesh(
      new THREE.TorusGeometry(2.8, 0.024, 14, 80),
      wireMaterial,
    );
    relicGimbalC.position.set(0, 0.45, 0);

    const relicBeamMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const relicBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 2.9, 12.5, 32, 1, true),
      relicBeamMat,
    );
    relicBeam.position.set(0, 2.5, 0);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const dist = 5.4 + (i % 2) * 1.35;
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(0.62 + (i % 3) * 0.24, 4.0 + (i % 4) * 1.3, 6),
        i % 2 === 0 ? stoneMaterial : darkRockMaterial,
      );
      spire.position.set(Math.cos(a) * dist, -1.2, Math.sin(a) * dist);
      relicGroup.add(spire);
    }

    relicGroup.add(
      relicFloor,
      relicPedestalBase,
      relicPedestal,
      relicTrimRing,
      relicCrystal,
      relicGlassShell,
      relicCrystalWire,
      relicGimbalA,
      relicGimbalB,
      relicGimbalC,
      relicBeam,
    );
    scene.add(relicGroup);

    // ------------------------------------------------------------------
    // 3) POLISHED 3D AUDIOPHILE VACUUM-TUBE AMP RIG ('amprig')
    // ------------------------------------------------------------------
    const ampRigGroup = new THREE.Group();
    ampRigGroup.position.y = 0.35;

    const cabinet = new THREE.Mesh(
      new THREE.BoxGeometry(4.9, 2.38, 1.95),
      obsidianMaterial,
    );
    const frontPlate = new THREE.Mesh(
      new THREE.BoxGeometry(4.62, 2.12, 0.14),
      chromeMaterial,
    );
    frontPlate.position.z = 0.96;
    const baffle = new THREE.Mesh(
      new THREE.BoxGeometry(4.32, 1.84, 0.08),
      matteCharcoal,
    );
    baffle.position.z = 1.03;

    // Corner machined titanium bumper pillars
    [
      [-2.38, 1.12, 0.92],
      [2.38, 1.12, 0.92],
      [-2.38, -1.12, 0.92],
      [2.38, -1.12, 0.92],
    ].forEach(([px, py, pz]) => {
      const bolt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 0.2, 16),
        liquidChromeMaterial,
      );
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(px, py, pz);
      ampRigGroup.add(bolt);
    });

    // Side heat-sink cooling fins (7 fins per side)
    [-2.52, 2.52].forEach((sx) => {
      for (let f = 0; f < 7; f++) {
        const fin = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 1.85, 0.08),
          chromeMaterial,
        );
        fin.position.set(sx, 0, -0.66 + f * 0.22);
        ampRigGroup.add(fin);
      }
    });

    // Etched brushed nameplate badge above VU meter
    const nameplate = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.16, 0.06),
      liquidChromeMaterial,
    );
    nameplate.position.set(0, 0.8, 1.07);

    ampRigGroup.add(cabinet, frontPlate, baffle, nameplate);

    // Twin multi-part 3D Speaker Woofers with outer grilles & ribbed cones
    const createWoofer = (xPos: number) => {
      const g = new THREE.Group();
      g.position.set(xPos, 0.06, 1.08);
      const outerBezel = new THREE.Mesh(
        new THREE.TorusGeometry(0.72, 0.065, 18, 56),
        liquidChromeMaterial,
      );
      const innerSurround = new THREE.Mesh(
        new THREE.TorusGeometry(0.58, 0.055, 16, 48),
        obsidianMaterial,
      );
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(0.58, 0.28, 40, 2, true),
        obsidianMaterial,
      );
      cone.rotation.x = Math.PI / 2;
      cone.position.z = -0.07;
      const dustCap = new THREE.Mesh(
        new THREE.SphereGeometry(0.19, 24, 16),
        liquidChromeMaterial,
      );
      dustCap.scale.z = 0.45;
      dustCap.position.z = 0.02;
      const grilleWire = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.012, 8, 40),
        wireMaterial,
      );
      grilleWire.position.z = 0.06;
      g.add(outerBezel, innerSurround, cone, dustCap, grilleWire);
      return { group: g, cone, dustCap };
    };
    const leftWoofer = createWoofer(-1.35);
    const rightWoofer = createWoofer(1.35);
    ampRigGroup.add(leftWoofer.group, rightWoofer.group);

    // Front Knurled Rotary Knobs with pointer ticks
    const ampKnobs: THREE.Group[] = [];
    const knobBodyGeo = new THREE.CylinderGeometry(0.13, 0.15, 0.18, 28);
    knobBodyGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const kGroup = new THREE.Group();
      const body = new THREE.Mesh(knobBodyGeo, liquidChromeMaterial);
      const tick = new THREE.Mesh(
        new THREE.BoxGeometry(0.022, 0.08, 0.04),
        matteCharcoal,
      );
      tick.position.set(0, 0.07, 0.09);
      kGroup.add(body, tick);
      kGroup.position.set(-0.48 + i * 0.32, -0.58, 1.12);
      ampKnobs.push(kGroup);
      ampRigGroup.add(kGroup);
    }

    // Center 10-segment VU Meter behind glass window
    const vuGlass = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.28, 0.04),
      glassMaterial,
    );
    vuGlass.position.set(0, 0.48, 1.11);
    ampRigGroup.add(vuGlass);

    const vuMatList: THREE.MeshBasicMaterial[] = [];
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x3b404b });
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.16, 0.04), mat);
      bar.position.set(-0.45 + i * 0.1, 0.48, 1.07);
      vuMatList.push(mat);
      ampRigGroup.add(bar);
    }

    // Twin multi-part glass vacuum tubes (collar + anode plate + glass dome + filament)
    const tubeFilaments: THREE.MeshBasicMaterial[] = [];
    [-0.95, 0.95].forEach((tx) => {
      const socket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.34, 0.38, 0.22, 28),
        liquidChromeMaterial,
      );
      socket.position.set(tx, 1.28, -0.15);

      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.27, 0.03, 12, 32),
        chromeMaterial,
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.set(tx, 1.4, -0.15);

      const anode = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.14, 0.45, 6),
        obsidianMaterial,
      );
      anode.position.set(tx, 1.68, -0.15);

      const glass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.25, 0.84, 28),
        glassMaterial,
      );
      glass.position.set(tx, 1.76, -0.15);

      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(0.25, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
        glassMaterial,
      );
      dome.position.set(tx, 2.18, -0.15);

      const filMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const filament = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.54, 14),
        filMat,
      );
      filament.position.set(tx, 1.72, -0.15);
      tubeFilaments.push(filMat);

      ampRigGroup.add(socket, collar, anode, glass, dome, filament);
    });

    [-2.58, 2.58].forEach((hx) => {
      const handle = new THREE.Mesh(
        new THREE.TorusGeometry(0.46, 0.052, 14, 28, Math.PI),
        liquidChromeMaterial,
      );
      handle.rotation.z = hx < 0 ? Math.PI / 2 : -Math.PI / 2;
      handle.position.set(hx, 0, 0.15);
      ampRigGroup.add(handle);
    });

    scene.add(ampRigGroup);

    // ------------------------------------------------------------------
    // 4) POLISHED LIQUID-CHROME FERROFLUID ('ferrofluid')
    // ------------------------------------------------------------------
    const stageCenterY = 0.55;
    const ferroGroup = new THREE.Group();
    ferroGroup.position.y = stageCenterY;
    const ferroGeo = new THREE.IcosahedronGeometry(2.25, 6);
    const ferroBasePos = new Float32Array(ferroGeo.attributes.position.array);
    const ferroMesh = new THREE.Mesh(ferroGeo, liquidChromeMaterial);
    const ferroShell = new THREE.Mesh(
      new THREE.IcosahedronGeometry(2.9, 2),
      wireMaterial,
    );
    const orbitRingA = new THREE.Mesh(
      new THREE.TorusGeometry(3.58, 0.036, 18, 128),
      liquidChromeMaterial,
    );
    const orbitRingB = new THREE.Mesh(
      new THREE.TorusGeometry(4.15, 0.024, 16, 128),
      chromeMaterial,
    );
    orbitRingB.rotation.x = Math.PI / 2.3;
    ferroGroup.add(ferroMesh, ferroShell, orbitRingA, orbitRingB);
    scene.add(ferroGroup);

    // ------------------------------------------------------------------
    // 5) HIGH-RES MONOLITH TOPOGRAPHIC TERRAIN ('monolith')
    // ------------------------------------------------------------------
    const terrainGroup = new THREE.Group();
    const terrainGeo = new THREE.PlaneGeometry(24, 16, 92, 64);
    terrainGeo.rotateX(-Math.PI / 2.25);
    const terrainBasePos = new Float32Array(
      terrainGeo.attributes.position.array,
    );
    const terrainSolid = new THREE.Mesh(terrainGeo, obsidianMaterial);
    const terrainWireMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.34,
    });
    const terrainWire = new THREE.Mesh(terrainGeo, terrainWireMat);
    terrainWire.position.y = 0.025;
    terrainGroup.position.y = -0.35;
    terrainGroup.add(terrainSolid, terrainWire);
    scene.add(terrainGroup);

    // ------------------------------------------------------------------
    // 6) POLISHED CHROME INFINITY RINGS ('rings')
    // ------------------------------------------------------------------
    const ringsGroup = new THREE.Group();
    ringsGroup.position.y = stageCenterY;
    const ringMeshes: THREE.Mesh[] = [];
    for (let i = 0; i < 26; i++) {
      const r = 0.62 + i * 0.18;
      const g = new THREE.TorusGeometry(r, 0.04, 18, 96);
      const m = new THREE.Mesh(
        g,
        i % 2 === 0 ? liquidChromeMaterial : obsidianMaterial,
      );
      m.position.z = (i - 13) * 0.32;
      ringMeshes.push(m);
      ringsGroup.add(m);
    }
    const ringsCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 24, 24),
      liquidChromeMaterial,
    );
    ringsCore.position.z = -3.8;
    ringsGroup.add(ringsCore);
    scene.add(ringsGroup);

    // ------------------------------------------------------------------
    // 7) HIGH-DENSITY ACOUSTIC LATTICE MATRIX ('lattice')
    // ------------------------------------------------------------------
    const latticeGroup = new THREE.Group();
    const gridCount = 14;
    const totalBoxes = gridCount * gridCount;
    const boxGeo = new THREE.BoxGeometry(0.4, 1, 0.4);
    const latticeInstanced = new THREE.InstancedMesh(
      boxGeo,
      liquidChromeMaterial,
      totalBoxes,
    );
    const dummy = new THREE.Object3D();
    latticeGroup.position.set(0, -1.65, -0.5);
    latticeGroup.rotation.x = 0.28;
    latticeGroup.add(latticeInstanced);
    scene.add(latticeGroup);

    // Floating Atmospheric Dust Motes
    const particleCount = 1800;
    const pGeo = new THREE.BufferGeometry();
    const pPos = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPos[i * 3] = (Math.random() - 0.5) * 32;
      pPos[i * 3 + 1] = (Math.random() - 0.5) * 19;
      pPos[i * 3 + 2] = (Math.random() - 0.5) * 24 - 2;
    }
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.055,
      transparent: true,
      opacity: 0.55,
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    // Interactive 3D Orbit + Scroll Zoom
    let targetAzimuth = 0.22;
    let targetElevation = 0.22;
    let currentAzimuth = 0.22;
    let currentElevation = 0.22;
    let targetDistance = 9.6;
    let currentDistance = 9.6;

    let isOrbitDragging = false;
    let lastX = 0;
    let lastY = 0;
    let hoverOffsetX = 0;
    let hoverOffsetY = 0;

    const isInteractiveElement = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      return Boolean(
        target.closest(
          'button, input, select, textarea, a, iframe, [role="slider"], [role="button"], [role="dialog"], .amp-chassis, .dock-nav',
        ),
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      if (isInteractiveElement(e.target)) return;
      isOrbitDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isOrbitDragging) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        targetAzimuth -= dx * 0.0065;
        targetElevation = Math.max(
          -0.45,
          Math.min(1.05, targetElevation + dy * 0.005),
        );
      } else {
        hoverOffsetX =
          (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 0.45;
        hoverOffsetY =
          (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 0.25;
      }
    };

    const onPointerUp = () => {
      isOrbitDragging = false;
    };

    const onWheel = (e: WheelEvent) => {
      if (isInteractiveElement(e.target)) return;
      if (e.ctrlKey) return;
      targetDistance = Math.max(
        6.0,
        Math.min(15.0, targetDistance + e.deltaY * 0.004),
      );
    };

    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('wheel', onWheel, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const metrics = metricsFnRef.current();
      const activeMode = modeRef.current;
      const isPowered = powerRef.current;
      const driveFactor = 1 + (driveRef.current / 100) * 0.9;

      const bass = isPowered ? metrics.bassEnergy : 0;
      const mid = isPowered ? metrics.midEnergy : 0;
      const high = isPowered ? metrics.highEnergy : 0;
      const rms = isPowered ? metrics.rms : 0;

      const isStoneScene =
        activeMode === 'cathedral' || activeMode === 'relic';
      cathedralGroup.visible = activeMode === 'cathedral';
      relicGroup.visible = activeMode === 'relic';
      ampRigGroup.visible = activeMode === 'amprig';
      ferroGroup.visible = activeMode === 'ferrofluid';
      terrainGroup.visible = activeMode === 'monolith';
      ringsGroup.visible = activeMode === 'rings';
      latticeGroup.visible = activeMode === 'lattice';
      floorGrid.visible = !isStoneScene;
      stageRing.visible = !isStoneScene;
      pillarsGroup.visible = !isStoneScene;
      satellitesGroup.visible = !isStoneScene;

      const idleOrbit = isOrbitDragging ? 0 : Math.sin(t * 0.18) * 0.08;
      currentAzimuth +=
        (targetAzimuth + hoverOffsetX + idleOrbit - currentAzimuth) * 0.06;
      currentElevation +=
        (targetElevation - hoverOffsetY + Math.cos(t * 0.22) * 0.03 - currentElevation) * 0.06;
      currentDistance += (targetDistance - bass * 1.1 - currentDistance) * 0.08;

      camera.position.x =
        Math.sin(currentAzimuth) * Math.cos(currentElevation) * currentDistance;
      camera.position.y = Math.sin(currentElevation) * currentDistance + 0.5;
      camera.position.z =
        Math.cos(currentAzimuth) * Math.cos(currentElevation) * currentDistance;
      camera.lookAt(0, -0.15, 0);

      const accentHex = neonHexRef.current;
      const accentColor = new THREE.Color(accentHex);

      pulseLight.position.x = Math.sin(t * 0.65) * 4.2;
      pulseLight.position.y = 1.6 + Math.cos(t * 0.85) * 1.1;
      pulseLight.color.setHex(accentHex);
      pulseLight.intensity = 2.0 + rms * 8.2;
      rimLight.color.lerp(accentColor, 0.1);
      wireMaterial.color.setHex(accentHex);
      terrainWireMat.color.setHex(accentHex);
      (stageRing.material as THREE.MeshBasicMaterial).color.setHex(accentHex);
      (floorGrid.material as THREE.Material).opacity = 0.32 + bass * 0.35;
      pMat.color.setHex(accentHex);

      pillarMeshes.forEach((pillar, idx) => {
        const bin = Math.min(metrics.spectrum.length - 1, idx * 8 + 2);
        const val = isPowered ? metrics.spectrum[bin] / 255 : 0.12;
        const h = 0.7 + val * 3.4 + Math.sin(t * 1.4 + idx) * 0.25;
        pillar.scale.y = h;
        pillar.position.y = -3.1 + h / 2;
      });

      satellitePods.forEach((pod, idx) => {
        const a = t * 0.45 + (idx * Math.PI) / 2;
        const r = 4.6 + mid * 0.6;
        pod.position.set(
          Math.cos(a) * r,
          Math.sin(t * 1.1 + idx * 1.4) * 0.9,
          Math.sin(a) * r,
        );
        pod.rotation.y = t * 1.2 + idx;
        pod.rotation.x = t * 0.7;
        pod.scale.setScalar(1 + high * 0.65);
      });

      if (activeMode === 'amprig') {
        ampRigGroup.rotation.y = Math.sin(t * 0.35) * 0.24;
        ampRigGroup.position.y = 0.35 + Math.sin(t * 1.1) * 0.08;

        const coneExcursion = bass * 0.26 * driveFactor;
        leftWoofer.cone.position.z = -0.07 + coneExcursion;
        leftWoofer.dustCap.position.z = 0.02 + coneExcursion;
        rightWoofer.cone.position.z = -0.07 + coneExcursion;
        rightWoofer.dustCap.position.z = 0.02 + coneExcursion;

        ampKnobs.forEach((k, idx) => {
          k.rotation.z =
            (driveRef.current / 100) * 2.4 + Math.sin(t * 0.8 + idx) * 0.12;
        });

        const level = isPowered ? Math.min(1, rms * 2.6 + bass * 0.4) : 0.08;
        vuMatList.forEach((mat, idx) => {
          const threshold = idx / vuMatList.length;
          const lit = level > threshold;
          mat.color.setHex(lit ? accentHex : 0x2d313a);
        });

        const glowShade = Math.min(
          1,
          0.5 + (driveRef.current / 100) * 0.4 + rms * 0.7,
        );
        tubeFilaments.forEach((fMat) => {
          fMat.color.copy(accentColor).multiplyScalar(glowShade);
        });
      } else if (activeMode === 'ferrofluid') {
        const pos = ferroGeo.attributes.position as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        const spec = metrics.spectrum;
        for (let i = 0; i < arr.length; i += 3) {
          const bx = ferroBasePos[i];
          const by = ferroBasePos[i + 1];
          const bz = ferroBasePos[i + 2];
          const len = Math.sqrt(bx * bx + by * by + bz * bz) || 1;
          const nx = bx / len;
          const ny = by / len;
          const nz = bz / len;

          const bin = Math.floor(
            (Math.abs(nx * 0.5 + ny * 0.35 + nz * 0.15) * 90) % spec.length,
          );
          const specVal = isPowered ? spec[bin] / 255 : 0;
          const wave =
            Math.sin(nx * 4.4 + t * 2.1) *
              Math.cos(ny * 4.1 - t * 1.6) *
              (0.14 + bass * 0.58 * driveFactor) +
            Math.sin(nz * 7.2 - t * 2.6) * 0.06;
          const disp = 1 + wave + specVal * 0.42 * driveFactor;

          arr[i] = bx * disp;
          arr[i + 1] = by * disp;
          arr[i + 2] = bz * disp;
        }
        pos.needsUpdate = true;
        ferroGeo.computeVertexNormals();

        ferroGroup.rotation.y = t * 0.25;
        ferroGroup.rotation.x = Math.sin(t * 0.2) * 0.18;
        ferroShell.rotation.y = -t * 0.35;
        ferroShell.scale.setScalar(1 + mid * 0.3 + bass * 0.18);
        orbitRingA.rotation.z = t * 0.38;
        orbitRingA.rotation.x = 0.78 + high * 0.55;
        orbitRingB.rotation.y = -t * 0.44;
      } else if (activeMode === 'monolith') {
        const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        const spec = metrics.spectrum;
        for (let i = 0; i < arr.length; i += 3) {
          const bx = terrainBasePos[i];
          const by = terrainBasePos[i + 1];
          const bz = terrainBasePos[i + 2];
          const dist = Math.sqrt(bx * bx + bz * bz);
          const bin = Math.min(spec.length - 1, Math.floor(dist * 6));
          const amp = isPowered ? (spec[bin] / 255) * 2.6 * driveFactor : 0;
          const ripple =
            Math.sin(bx * 0.68 + t * 2.0) *
              Math.cos(bz * 0.62 - t * 1.4) *
              0.38 +
            Math.sin(dist * 1.2 - t * 1.8) * 0.18;
          arr[i + 1] = by + ripple + amp;
        }
        pos.needsUpdate = true;
        terrainGeo.computeVertexNormals();
        terrainGroup.rotation.y = Math.sin(t * 0.16) * 0.22;
      } else if (activeMode === 'rings') {
        const spec = metrics.spectrum;
        ringMeshes.forEach((mesh, idx) => {
          const binVal = isPowered ? spec[idx * 4] / 255 : 0;
          const s = 1 + binVal * 0.48 * driveFactor;
          mesh.scale.set(s, s, 1);
          mesh.rotation.x =
            Math.sin(t * 0.65 + idx * 0.18) * (0.28 + mid * 0.65);
          mesh.rotation.y =
            Math.cos(t * 0.55 + idx * 0.15) * (0.28 + high * 0.55);
        });
        ringsCore.scale.setScalar(1 + bass * 0.8);
        ringsGroup.rotation.z = t * 0.12;
      } else if (activeMode === 'lattice') {
        const spec = metrics.spectrum;
        let idx = 0;
        for (let x = 0; x < gridCount; x++) {
          for (let z = 0; z < gridCount; z++) {
            const dist = Math.hypot(
              x - gridCount / 2 + 0.5,
              z - gridCount / 2 + 0.5,
            );
            const bin = Math.floor(((x + z * gridCount) / totalBoxes) * 180);
            const val = isPowered ? spec[bin] / 255 : 0.08;
            const idleWave = 0.28 + Math.sin(dist * 0.85 - t * 2.1) * 0.15;
            const height = idleWave + val * 4.8 * driveFactor;
            dummy.position.set(
              (x - gridCount / 2 + 0.5) * 0.58,
              height / 2,
              (z - gridCount / 2 + 0.5) * 0.58,
            );
            dummy.scale.set(1, height, 1);
            dummy.updateMatrix();
            latticeInstanced.setMatrixAt(idx++, dummy.matrix);
          }
        }
        latticeInstanced.instanceMatrix.needsUpdate = true;
        latticeGroup.rotation.y = t * 0.2;
      } else if (activeMode === 'cathedral') {
        godRayMat.color.setHex(accentHex);
        godRayMat.opacity = 0.09 + rms * 0.24 + bass * 0.1;
        godRayInnerMat.color.setHex(accentHex);
        godRayInnerMat.opacity = 0.14 + rms * 0.28;
        godRayOuter.scale.set(1 + bass * 0.18, 1, 1 + bass * 0.18);
        godRayInner.scale.set(1 + mid * 0.16, 1, 1 + mid * 0.16);

        altarHalo.position.y = -0.15 + Math.sin(t * 1.4) * 0.14;
        altarHalo.rotation.x = Math.PI / 3 + Math.sin(t * 0.6) * 0.25;
        altarHalo.rotation.y = t * 0.55;
        altarHalo.scale.setScalar(1 + bass * 0.22);

        cathedralGroup.rotation.y = Math.sin(t * 0.12) * 0.08;
      } else if (activeMode === 'relic') {
        relicBeamMat.color.setHex(accentHex);
        relicBeamMat.opacity = 0.09 + rms * 0.24;
        const floatY = 0.45 + Math.sin(t * 1.6) * 0.22;
        relicCrystal.position.y = floatY;
        relicCrystal.rotation.y = t * 0.72;
        relicCrystal.scale.setScalar(1 + bass * 0.36 * driveFactor);

        relicGlassShell.position.y = floatY;
        relicGlassShell.rotation.y = -t * 0.42;
        relicGlassShell.rotation.x = t * 0.25;
        relicGlassShell.scale.setScalar(1 + mid * 0.28);

        relicCrystalWire.position.y = floatY;
        relicCrystalWire.rotation.y = -t * 0.55;
        relicCrystalWire.scale.setScalar(1 + high * 0.34);

        relicGimbalA.position.y = floatY;
        relicGimbalA.rotation.x = Math.PI / 2.6 + Math.sin(t * 0.7) * 0.3;
        relicGimbalA.rotation.y = t * 0.55;

        relicGimbalB.position.y = floatY;
        relicGimbalB.rotation.y = -t * 0.68;
        relicGimbalB.rotation.z = Math.cos(t * 0.5) * 0.4;

        relicGimbalC.position.y = floatY;
        relicGimbalC.rotation.x = t * 0.4;
        relicGimbalC.rotation.z = t * 0.5;
      }

      stageRing.scale.setScalar(1 + bass * 0.18);
      particles.rotation.y = t * (0.07 + rms * 0.25);
      particles.rotation.x = Math.sin(t * 0.15) * 0.08;
      pMat.opacity = 0.4 + high * 0.58;
      pMat.size = 0.05 + bass * 0.04;

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      envRT.dispose();
      metalBump.dispose();
      stoneBump.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 0,
        pointerEvents: 'none',
        opacity: power ? 1 : 0.42,
        transition: 'opacity 0.5s ease',
      }}
    />
  );
}
