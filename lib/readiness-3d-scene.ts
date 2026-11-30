import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { AttestationState, ExternalToolCheck, ReadinessStatus } from './readiness-engine';

export type CameraPresetId = 'overview' | 'core' | 'blueprint';

export interface ReadinessSceneController {
  updateStatus: (overallStatus: ReadinessStatus, tools: ExternalToolCheck[]) => void;
  setExplodeFactor: (value: number) => void;
  setCameraPreset: (preset: CameraPresetId) => void;
  focusTool: (toolId: ExternalToolCheck['id'] | null) => void;
  setDarkTheme: (dark: boolean) => void;
  resize: () => void;
  dispose: () => void;
}

const STATUS_HEX: Record<ReadinessStatus, number> = {
  ready: 0x10b981,
  warning: 0xf59e0b,
  missing: 0xef4444,
  unsupported: 0x64748b,
};

const ATTESTATION_HEX: Record<AttestationState, number> = {
  functionally_verified: 0x10b981,
  found: 0xf59e0b,
  configured: 0x3b82f6,
  missing: 0x94a3b8,
  failed: 0xef4444,
  not_applicable: 0x64748b,
};

const TOOL_ORDER: ExternalToolCheck['id'][] = [
  'nodejs',
  'ghidra',
  'jdk',
  'hopper',
  'supervisor',
  'mcp_stdio',
  'gemini_api',
];

// Pre-allocated scratch helpers (zero per-frame GC)
const _camGoalPos = new THREE.Vector3(6.8, 5.4, 7.6);
const _lookGoalPos = new THREE.Vector3(0, 0.85, 0);
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _vec3 = new THREE.Vector3();
const _scaleVec = new THREE.Vector3(1, 1, 1);
const _mouse = new THREE.Vector2();

function detectSoftwareGl(): boolean {
  if (typeof document === 'undefined') return true;
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) || '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function createDeckTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e8edf4';
    ctx.fillRect(0, 0, size, size);

    // Subtle brushed architectural micro-grid
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.14)';
    ctx.lineWidth = 1;
    const step = 32;
    for (let i = 0; i <= size; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(size, i);
      ctx.stroke();
    }

    // Concentric diagnostic calibration rings
    const cx = size / 2;
    const cy = size / 2;
    const radii = [125, 220, 325, 420];
    radii.forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle =
        idx === 2 ? 'rgba(37, 99, 235, 0.28)' : 'rgba(71, 85, 105, 0.22)';
      ctx.lineWidth = idx === 2 ? 2.5 : 1.5;
      ctx.stroke();
    });

    // Radial alignment ticks every 15 deg
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const inner = deg % 60 === 0 ? 125 : 312;
      const outer = deg % 60 === 0 ? 420 : 338;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner);
      ctx.lineTo(cx + Math.cos(rad) * outer, cy + Math.sin(rad) * outer);
      ctx.strokeStyle =
        deg % 60 === 0 ? 'rgba(37, 99, 235, 0.22)' : 'rgba(100, 116, 139, 0.22)';
      ctx.lineWidth = deg % 60 === 0 ? 2 : 1;
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.08,
      size / 2,
      size / 2,
      size * 0.5
    );
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.42)');
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.16)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createOctagonShape(radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 + Math.PI / 8;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function createRoundedSquareShape(half: number, corner: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-half + corner, -half);
  s.lineTo(half - corner, -half);
  s.quadraticCurveTo(half, -half, half, -half + corner);
  s.lineTo(half, half - corner);
  s.quadraticCurveTo(half, half, half - corner, half);
  s.lineTo(-half + corner, half);
  s.quadraticCurveTo(-half, half, -half, half - corner);
  s.lineTo(-half, -half + corner);
  s.quadraticCurveTo(-half, -half, -half + corner, -half);
  return s;
}

export function createReadinessTopologyScene(
  container: HTMLElement,
  options: {
    onSelectTool: (toolId: ExternalToolCheck['id'] | null) => void;
  }
): ReadinessSceneController {
  const isSoftwareGl = detectSoftwareGl();

  const width = Math.max(container.clientWidth, 320);
  const height = Math.max(container.clientHeight, 320);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef2f7);
  scene.fog = new THREE.Fog(0xeef2f7, 15, 34);

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 80);
  camera.position.set(7.4, 5.8, 8.2);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: isSoftwareGl,
  });
  renderer.setSize(width, height);
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  // Studio environment reflections via PMREM + RoomEnvironment (every device)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envTarget.texture;
  roomEnv.dispose();
  pmrem.dispose();

  // Balanced 3-point studio lighting (warm key + cool Hemisphere fill + crisp rim)
  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x94a3b8, 0.9);
  hemiLight.position.set(0, 12, 0);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.0);
  keyLight.position.set(6.5, 10.5, 6.0);
  keyLight.castShadow = !isSoftwareGl;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 1;
  keyLight.shadow.camera.far = 28;
  const sd = 7.5;
  keyLight.shadow.camera.left = -sd;
  keyLight.shadow.camera.right = sd;
  keyLight.shadow.camera.top = sd;
  keyLight.shadow.camera.bottom = -sd;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.75);
  rimLight.position.set(-7, 5, -6);
  scene.add(rimLight);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 1.05, 0);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.07;
  controls.minDistance = 3.2;
  controls.maxDistance = 16.5;
  controls.maxPolarAngle = Math.PI / 2 - 0.06;
  controls.update();

  // Shared PBR Materials with deliberate roughness/metalness contrast (>= 0.25 delta)
  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const disposableTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTextures.push(t);
    return t;
  };

  const brushedTitaniumMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x334155,
      metalness: 0.88,
      roughness: 0.24,
      clearcoat: 0.25,
      clearcoatRoughness: 0.3,
    })
  );

  const anodizedAluminumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.82,
      roughness: 0.26,
    })
  );

  const matteCeramicMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.04,
      roughness: 0.78,
    })
  );

  const darkCompositeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.12,
      roughness: 0.74,
    })
  );

  const accentSteelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.92,
      roughness: 0.18,
    })
  );

  const coreStatusMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: STATUS_HEX.warning,
      emissive: STATUS_HEX.warning,
      emissiveIntensity: 0.55,
      metalness: 0.25,
      roughness: 0.3,
    })
  );

  const opticalDomeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      metalness: 0,
      roughness: 0.08,
      transmission: isSoftwareGl ? 0 : 0.88,
      transparent: true,
      opacity: isSoftwareGl ? 0.34 : 0.96,
      ior: 1.52,
      thickness: 0.6,
      clearcoat: 1.0,
      depthWrite: false,
    })
  );

  // Engineering Floor Deck + Contact Shadow Texture
  const deckTex = trackTex(createDeckTexture(renderer.capabilities.getMaxAnisotropy()));
  const deckMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: deckTex,
      roughness: 0.86,
      metalness: 0.05,
    })
  );
  const deckMesh = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(15, 64)), deckMat);
  deckMesh.rotation.x = -Math.PI / 2;
  deckMesh.position.y = 0;
  deckMesh.receiveShadow = true;
  scene.add(deckMesh);

  const contactTex = trackTex(createContactShadowTexture());
  const contactMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const addContactShadow = (x: number, z: number, radius: number) => {
    const plane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(radius * 2, radius * 2)), contactMat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(x, 0.015, z);
    scene.add(plane);
  };

  // =========================================================================
  // HERO SUBJECT: Composite 10-Part REA MCP Core Hub (pivoted at y = 0)
  // =========================================================================
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, 0, 0);
  scene.add(coreGroup);
  addContactShadow(0, 0, 2.35);

  // Part 1: Octagonal anodized base plinth (ExtrudeGeometry with bevel)
  const baseGeo = trackGeo(
    new THREE.ExtrudeGeometry(createOctagonShape(1.52), {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 3,
    })
  );
  baseGeo.rotateX(-Math.PI / 2);
  const baseMesh = new THREE.Mesh(baseGeo, brushedTitaniumMat);
  baseMesh.position.y = 0.05;
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  coreGroup.add(baseMesh);

  // Part 2: Matte ceramic lathe-turned insulator collar
  const collarPoints = [
    new THREE.Vector2(1.22, 0.0),
    new THREE.Vector2(1.26, 0.12),
    new THREE.Vector2(1.12, 0.24),
    new THREE.Vector2(1.06, 0.42),
    new THREE.Vector2(1.15, 0.5),
    new THREE.Vector2(0.95, 0.56),
  ];
  const collarGeo = trackGeo(new THREE.LatheGeometry(collarPoints, 36));
  const collarMesh = new THREE.Mesh(collarGeo, matteCeramicMat);
  collarMesh.position.y = 0.29;
  collarMesh.castShadow = true;
  collarMesh.receiveShadow = true;
  coreGroup.add(collarMesh);

  // Part 3: Recessed Core Status Halo Ring
  const haloMesh = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.09, 0.055, 16, 48)),
    coreStatusMat
  );
  haloMesh.rotation.x = Math.PI / 2;
  haloMesh.position.y = 0.78;
  coreGroup.add(haloMesh);

  // Part 4: Instanced Precision Fastener Ring (24 hex bolts)
  const upAxis = new THREE.Vector3(0, 1, 0);
  const boltGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.07, 6));
  const boltInst = new THREE.InstancedMesh(boltGeo, accentSteelMat, 24);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    _vec3.set(Math.cos(a) * 1.34, 0.34, Math.sin(a) * 1.34);
    _quat.setFromAxisAngle(upAxis, -a);
    _mat4.compose(_vec3, _quat, _scaleVec);
    boltInst.setMatrixAt(i, _mat4);
  }
  boltInst.instanceMatrix.needsUpdate = true;
  boltInst.computeBoundingSphere();
  coreGroup.add(boltInst);

  // Part 5: Movable Upper Cooling Fin Assembly (elevates on Exploded View)
  const finAssembly = new THREE.Group();
  finAssembly.position.y = 0.85;
  coreGroup.add(finAssembly);

  const coreTowerMesh = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.84, 0.94, 0.72, 24)),
    darkCompositeMat
  );
  coreTowerMesh.position.y = 0.36;
  coreTowerMesh.castShadow = true;
  finAssembly.add(coreTowerMesh);

  // 16 instanced radial brushed aluminum cooling fins
  const finGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.56, 0.26));
  const finInst = new THREE.InstancedMesh(finGeo, anodizedAluminumMat, 16);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    _vec3.set(Math.cos(a) * 0.92, 0.38, Math.sin(a) * 0.92);
    _quat.setFromAxisAngle(upAxis, -a + Math.PI / 2);
    _mat4.compose(_vec3, _quat, _scaleVec);
    finInst.setMatrixAt(i, _mat4);
  }
  finInst.instanceMatrix.needsUpdate = true;
  finInst.computeBoundingSphere();
  finAssembly.add(finInst);

  // Part 6: Inner Status Prism Core (inside optical dome, elevates in Exploded View)
  const prismGroup = new THREE.Group();
  prismGroup.position.y = 1.72;
  coreGroup.add(prismGroup);

  const innerPrismMesh = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.38, 0)),
    coreStatusMat
  );
  prismGroup.add(innerPrismMesh);

  const innerRingMesh = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.54, 0.03, 12, 36)),
    accentSteelMat
  );
  innerRingMesh.rotation.x = Math.PI / 2;
  prismGroup.add(innerRingMesh);

  // Part 7: Top Optical Dome & Bezel Crown (elevates highest in Exploded View)
  const domeGroup = new THREE.Group();
  domeGroup.position.y = 1.56;
  coreGroup.add(domeGroup);

  const bezelPoints = [
    new THREE.Vector2(0.82, 0),
    new THREE.Vector2(0.92, 0.06),
    new THREE.Vector2(0.88, 0.16),
    new THREE.Vector2(0.76, 0.18),
  ];
  const bezelMesh = new THREE.Mesh(
    trackGeo(new THREE.LatheGeometry(bezelPoints, 36)),
    anodizedAluminumMat
  );
  bezelMesh.castShadow = true;
  domeGroup.add(bezelMesh);

  const domeMesh = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(0.75, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.52)),
    opticalDomeMat
  );
  domeMesh.position.y = 0.14;
  domeMesh.renderOrder = 3;
  domeGroup.add(domeMesh);

  // =========================================================================
  // 6 SATELLITE TOOL STATIONS (Composite 4-part Groups + Curved Fiber Conduits)
  // =========================================================================
  interface StationRecord {
    id: ExternalToolCheck['id'];
    group: THREE.Group;
    capGroup: THREE.Group;
    worldPos: THREE.Vector3;
    beaconMat: THREE.MeshStandardMaterial;
    conduitMat: THREE.MeshStandardMaterial;
    selectionRing: THREE.Mesh;
    hitProxy: THREE.Mesh;
  }

  const stations = new Map<ExternalToolCheck['id'], StationRecord>();
  const clickableProxies: THREE.Object3D[] = [];
  const orbitRadius = 3.55;

  const pedestalProfile = [
    new THREE.Vector2(0.58, 0.0),
    new THREE.Vector2(0.54, 0.1),
    new THREE.Vector2(0.45, 0.18),
    new THREE.Vector2(0.42, 0.28),
  ];
  const sharedPedestalGeo = trackGeo(new THREE.LatheGeometry(pedestalProfile, 24));
  const sharedHousingGeo = trackGeo(
    new THREE.ExtrudeGeometry(createRoundedSquareShape(0.36, 0.08), {
      depth: 0.44,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
    })
  );
  sharedHousingGeo.rotateX(-Math.PI / 2);
  const sharedCollarGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.32, 0.08, 20));
  const sharedBeaconGeo = trackGeo(new THREE.CylinderGeometry(0.22, 0.25, 0.16, 20));
  const sharedRingGeo = trackGeo(new THREE.RingGeometry(0.64, 0.74, 32));
  sharedRingGeo.rotateX(-Math.PI / 2);
  const sharedHitGeo = trackGeo(new THREE.CylinderGeometry(0.68, 0.68, 1.3, 12));
  const invisibleHitMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));
  const selectionRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x1d4ed8,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  TOOL_ORDER.forEach((toolId, idx) => {
    const angle = (idx / TOOL_ORDER.length) * Math.PI * 2 - Math.PI / 6;
    const x = Math.cos(angle) * orbitRadius;
    const z = Math.sin(angle) * orbitRadius;

    addContactShadow(x, z, 0.92);

    const group = new THREE.Group();
    group.position.set(x, 0, z);
    scene.add(group);

    // Part 1: Lathe pedestal base (metallic)
    const pedestal = new THREE.Mesh(sharedPedestalGeo, brushedTitaniumMat);
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    group.add(pedestal);

    // Part 2: Matte beveled composite housing
    const housing = new THREE.Mesh(sharedHousingGeo, matteCeramicMat);
    housing.position.y = 0.3;
    housing.rotation.y = -angle;
    housing.castShadow = true;
    housing.receiveShadow = true;
    group.add(housing);

    // Part 3 & 4: Movable cap assembly (metallic trim collar + status beacon)
    const capGroup = new THREE.Group();
    capGroup.position.y = 0.78;
    group.add(capGroup);

    const trimCollar = new THREE.Mesh(sharedCollarGeo, anodizedAluminumMat);
    trimCollar.castShadow = true;
    capGroup.add(trimCollar);

    const beaconMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: STATUS_HEX.warning,
        emissive: STATUS_HEX.warning,
        emissiveIntensity: 0.45,
        metalness: 0.2,
        roughness: 0.28,
      })
    );
    const beacon = new THREE.Mesh(sharedBeaconGeo, beaconMat);
    beacon.position.y = 0.12;
    capGroup.add(beacon);

    // Floor selection ring (visible when selected)
    const selectionRing = new THREE.Mesh(sharedRingGeo, selectionRingMat);
    selectionRing.position.y = 0.025;
    selectionRing.visible = false;
    group.add(selectionRing);

    // Curved TubeGeometry conduit back to central REA hub
    const dirX = Math.cos(angle);
    const dirZ = Math.sin(angle);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(dirX * 1.42, 0.24, dirZ * 1.42),
      new THREE.Vector3(dirX * 2.1, 0.09, dirZ * 2.1),
      new THREE.Vector3(dirX * 2.75, 0.09, dirZ * 2.75),
      new THREE.Vector3(dirX * (orbitRadius - 0.52), 0.22, dirZ * (orbitRadius - 0.52)),
    ]);
    const conduitGeo = trackGeo(new THREE.TubeGeometry(curve, 24, 0.045, 10, false));
    const conduitMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: STATUS_HEX.warning,
        emissive: STATUS_HEX.warning,
        emissiveIntensity: 0.22,
        metalness: 0.55,
        roughness: 0.32,
      })
    );
    const conduitMesh = new THREE.Mesh(conduitGeo, conduitMat);
    conduitMesh.castShadow = !isSoftwareGl;
    scene.add(conduitMesh);

    // Simplified invisible collision proxy for fast raycasting
    const hitProxy = new THREE.Mesh(sharedHitGeo, invisibleHitMat);
    hitProxy.position.y = 0.65;
    hitProxy.userData.toolId = toolId;
    group.add(hitProxy);
    clickableProxies.push(hitProxy);

    stations.set(toolId, {
      id: toolId,
      group,
      capGroup,
      worldPos: new THREE.Vector3(x, 0.75, z),
      beaconMat,
      conduitMat,
      selectionRing,
      hitProxy,
    });
  });

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // =========================================================================
  // ON-DEMAND RENDERING + DAMPED TRANSITIONS + SOFTWARE WEBGL PACING
  // =========================================================================
  let disposed = false;
  let frameId = 0;
  let renderBusy = false;
  let renderDirty = false;
  let inRenderUpdate = false;
  let lastTime = performance.now();

  let targetExplode = 0;
  let currentExplode = 0;
  let cameraTransitionActive = false;
  let selectedToolId: ExternalToolCheck['id'] | null = null;

  const afterDraw = (cb: () => void) => {
    if (disposed) return;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    } else {
      frameId = window.setTimeout(cb, 80);
    }
  };

  const applyExplodeOffsets = (e: number) => {
    finAssembly.position.y = 0.85 + e * 0.38;
    prismGroup.position.y = 1.72 + e * 0.76;
    prismGroup.rotation.y = e * Math.PI * 0.85;
    domeGroup.position.y = 1.56 + e * 1.15;
    stations.forEach((st) => {
      st.capGroup.position.y = 0.78 + e * 0.38;
    });
  };

  const requestRender = () => {
    if (disposed) return;
    if (renderBusy) {
      renderDirty = true;
      return;
    }
    renderBusy = true;
    frameId = window.requestAnimationFrame((now) => {
      if (disposed) return;
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      renderDirty = false;

      let keepAnimating = false;

      // Damped exploded view
      if (Math.abs(targetExplode - currentExplode) > 0.001) {
        currentExplode = isSoftwareGl
          ? targetExplode
          : THREE.MathUtils.damp(currentExplode, targetExplode, 7, dt);
        applyExplodeOffsets(currentExplode);
        if (Math.abs(targetExplode - currentExplode) > 0.002) {
          keepAnimating = true;
        } else {
          currentExplode = targetExplode;
          applyExplodeOffsets(currentExplode);
        }
      }

      // Damped camera transitions (cancelled on user drag)
      if (cameraTransitionActive) {
        if (isSoftwareGl) {
          camera.position.copy(_camGoalPos);
          controls.target.copy(_lookGoalPos);
          cameraTransitionActive = false;
        } else {
          const factor = 1 - Math.exp(-6.5 * dt);
          camera.position.lerp(_camGoalPos, factor);
          controls.target.lerp(_lookGoalPos, factor);
          if (
            camera.position.distanceToSquared(_camGoalPos) < 0.0008 &&
            controls.target.distanceToSquared(_lookGoalPos) < 0.0008
          ) {
            camera.position.copy(_camGoalPos);
            controls.target.copy(_lookGoalPos);
            cameraTransitionActive = false;
          } else {
            keepAnimating = true;
          }
        }
      }

      inRenderUpdate = true;
      controls.update();
      inRenderUpdate = false;
      renderer.render(scene, camera);

      const done = () => {
        if (disposed) return;
        renderBusy = false;
        if (renderDirty || keepAnimating) {
          requestRender();
        }
      };

      if (isSoftwareGl) afterDraw(done);
      else done();
    });
  };

  // Cancel scripted camera move whenever the user grabs OrbitControls
  const onControlStart = () => {
    cameraTransitionActive = false;
  };
  const onControlChange = () => {
    if (!inRenderUpdate) requestRender();
  };
  controls.addEventListener('start', onControlStart);
  controls.addEventListener('change', onControlChange);

  // Raycast clicking on tool stations
  const raycaster = new THREE.Raycaster();
  let pointerDownX = 0;
  let pointerDownY = 0;

  const onPointerDown = (e: PointerEvent) => {
    pointerDownX = e.clientX;
    pointerDownY = e.clientY;
  };

  const onPointerUp = (e: PointerEvent) => {
    const dist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
    if (dist > 6) return; // Ignore orbit drags
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(_mouse, camera);
    const hits = raycaster.intersectObjects(clickableProxies, false);
    if (hits.length > 0) {
      const hitId = hits[0].object.userData.toolId as ExternalToolCheck['id'];
      options.onSelectTool(hitId);
    }
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    disposed = true;
    window.cancelAnimationFrame(frameId);
    window.clearTimeout(frameId);
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);

  const resize = () => {
    if (disposed) return;
    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 260);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    requestRender();
  };

  const resizeObserver =
    typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  resizeObserver?.observe(container);

  const setCameraPreset = (preset: CameraPresetId) => {
    if (preset === 'overview') {
      _camGoalPos.set(7.4, 5.8, 8.2);
      _lookGoalPos.set(0, 1.05, 0);
    } else if (preset === 'core') {
      _camGoalPos.set(3.5, 3.1, 3.8);
      _lookGoalPos.set(0, 1.45, 0);
    } else {
      _camGoalPos.set(0.01, 11.2, 2.6);
      _lookGoalPos.set(0, 0.25, 0);
    }
    cameraTransitionActive = true;
    requestRender();
  };

  const focusTool = (toolId: ExternalToolCheck['id'] | null) => {
    selectedToolId = toolId;
    stations.forEach((st, id) => {
      st.selectionRing.visible = id === selectedToolId;
    });
    if (toolId) {
      const st = stations.get(toolId);
      if (st) {
        const dir = _vec3.copy(st.worldPos).setY(0).normalize();
        _camGoalPos.set(
          st.worldPos.x + dir.x * 3.8 + 1.15,
          3.6,
          st.worldPos.z + dir.z * 3.8 + 1.15
        );
        _lookGoalPos.set(st.worldPos.x * 0.55, 0.95, st.worldPos.z * 0.55);
        cameraTransitionActive = true;
      }
    }
    requestRender();
  };

  const updateStatus = (overallStatus: ReadinessStatus, tools: ExternalToolCheck[]) => {
    const coreColor = STATUS_HEX[overallStatus] ?? STATUS_HEX.warning;
    coreStatusMat.color.setHex(coreColor);
    coreStatusMat.emissive.setHex(coreColor);

    for (const tool of tools) {
      const st = stations.get(tool.id);
      if (!st) continue;
      const hex =
        ATTESTATION_HEX[tool.attestationState] ?? STATUS_HEX[tool.status] ?? STATUS_HEX.warning;
      st.beaconMat.color.setHex(hex);
      st.beaconMat.emissive.setHex(hex);
      st.conduitMat.color.setHex(hex);
      st.conduitMat.emissive.setHex(hex);
    }
    requestRender();
  };

  const setExplodeFactor = (value: number) => {
    targetExplode = THREE.MathUtils.clamp(value, 0, 1);
    requestRender();
  };

  const setDarkTheme = (dark: boolean) => {
    const bgHex = dark ? 0x0b1220 : 0xeef2f7;
    if (scene.background instanceof THREE.Color) {
      scene.background.setHex(bgHex);
    } else {
      scene.background = new THREE.Color(bgHex);
    }
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.setHex(bgHex);
    }
    requestRender();
  };

  // Trigger initial draw
  requestRender();

  const dispose = () => {
    disposed = true;
    window.cancelAnimationFrame(frameId);
    window.clearTimeout(frameId);
    resizeObserver?.disconnect();
    controls.removeEventListener('start', onControlStart);
    controls.removeEventListener('change', onControlChange);
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('pointerup', onPointerUp);
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
    controls.dispose();
    disposableGeometries.forEach((g) => g.dispose());
    disposableMaterials.forEach((m) => m.dispose());
    disposableTextures.forEach((t) => t.dispose());
    envTarget.dispose();
    renderer.dispose();
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  };

  return {
    updateStatus,
    setExplodeFactor,
    setCameraPreset,
    focusTool,
    setDarkTheme,
    resize,
    dispose,
  };
}
