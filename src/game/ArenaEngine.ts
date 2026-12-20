import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  ActiveEmoteSnapshot,
  CombatEventNotice,
  GameConfigsPayload,
  MapConfig,
  PlayerInput,
  PlayerSnapshot,
  ProjectileSnapshot,
  RoomStateSnapshot,
  WallState,
} from '../../shared/types';
import { createCharacterRig, type CharacterVisualRig } from './characterModels';
import {
  createArenaFloorTexture,
  createContactShadowTexture,
  createWallTexture,
} from './materials';
import { soundEngine } from './sound';
import { voiceOver } from './voiceOver';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface FloatingDamageLabel {
  id: string;
  text: string;
  color: string;
  screenX: number;
  screenY: number;
  alpha: number;
}

export interface OverheadHudActor {
  id: string;
  name: string;
  team: string;
  isSelf: boolean;
  hp: number;
  maxHp: number;
  statuses: string[];
  ultReady: boolean;
  castingSlot: 'attack' | 'skill' | 'ultimate' | null;
  castingProgress: number;
  activeEmote: ActiveEmoteSnapshot | null;
  killStreak: number;
  screenX: number;
  screenY: number;
}

export interface HudProjectionUpdate {
  actors: OverheadHudActor[];
  floatingLabels: FloatingDamageLabel[];
  fps?: number;
}

interface ActorRenderState {
  rig: CharacterVisualRig;
  snap: PlayerSnapshot;
  displayX: number;
  displayZ: number;
  displayAngle: number;
  lastSnapTime: number;
  stridePhase: number;
  recoil: number;
  muzzleTimer: number;
  castPulseTimer: number;
  castPulseColor: string;
  dashTrailAccum: number;
}

interface ProjectileRenderState {
  mesh: THREE.Object3D;
  snap: ProjectileSnapshot;
  displayX: number;
  displayY: number;
  displayZ: number;
  progress: number;
}

interface ExpandingRingFx {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
}

interface ConeSlashFx {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
}

interface FloatingWorldNotice {
  id: string;
  text: string;
  color: string;
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
}

interface ParticleSpark {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const _vec3 = new THREE.Vector3();
const _mouse = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _hitPoint = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

export class ArenaEngine {
  private container: HTMLElement;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;

  private mapGroup = new THREE.Group();
  private actorsGroup = new THREE.Group();
  private projectilesGroup = new THREE.Group();
  private worldAbilitiesGroup = new THREE.Group();
  private fxGroup = new THREE.Group();

  private wallMeshes = new Map<string, THREE.Mesh>();
  private actorRigs = new Map<string, ActorRenderState>();
  private projectileStates = new Map<string, ProjectileRenderState>();
  private grenadeRings = new Map<string, THREE.Mesh>();
  private zoneMeshes = new Map<string, THREE.Group>();
  private summonMeshes = new Map<string, THREE.Group>();
  private beamMeshes = new Map<string, THREE.Mesh>();
  private telegraphMeshes = new Map<string, THREE.Group>();
  private expandingRings: ExpandingRingFx[] = [];
  private coneSlashes: ConeSlashFx[] = [];
  private particles: ParticleSpark[] = [];
  private floatingNotices: FloatingWorldNotice[] = [];

  private aimLine: THREE.Line;
  private aimReticle: THREE.Mesh;
  private objectiveRing: THREE.Mesh | null = null;
  private objectiveFill: THREE.Mesh | null = null;

  private floorTex: THREE.CanvasTexture;
  private solidWallTex: THREE.CanvasTexture;
  private crateWallTex: THREE.CanvasTexture;
  private shadowTex: THREE.CanvasTexture;

  private currentMapId = '';
  private selfId = '';
  private configs: GameConfigsPayload | null = null;
  private latestSnapshot: RoomStateSnapshot | null = null;
  private seenEvents = new Set<string>();
  private seenProjSounds = new Set<string>();

  private keys = new Set<string>();
  private pointerDownLeft = false;
  private skillQueued = false;
  private ultQueued = false;
  private spellQueued = false;
  private aimWorldX = 0;
  private aimWorldZ = 0;
  private hasPointerMoved = false;
  private inputSeq = 0;
  private touchMove = { x: 0, z: 0 };
  private touchAim = { x: 0, z: 0, active: false, fire: false };

  private onSendInput: (input: PlayerInput) => void;
  private onHudProjection: (update: HudProjectionUpdate) => void;
  private onCombatNotice?: (notice: CombatEventNotice) => void;
  private onContextLostChange?: (lost: boolean) => void;

  private clock = new THREE.Clock();
  private elapsedSec = 0;
  private frameId = 0;
  private inputTimer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;

  // Performance, delta caching, voice-over state & spectator director
  private sparkMaterialCache = new Map<number, THREE.MeshBasicMaterial>();
  private projectileMaterialCache = new Map<string, THREE.MeshBasicMaterial>();
  private cachedWalls: WallState[] = [];
  private activeIdScratch = new Set<string>();
  private viewW = 1280;
  private viewH = 720;
  private envTex: THREE.Texture | null = null;
  private lastSentMoveX = 0;
  private lastSentMoveZ = 0;
  private lastSentFire = false;
  private lastInputSentAt = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private graphicsQuality: GraphicsQuality = 'low';
  private prevSelfUltReady = false;
  private prevSelfAlive = true;
  private prevPhase: RoomStateSnapshot['phase'] | null = null;
  private isSpectatorMode = false;
  private spectatorFollowId: string | null = null;
  private autoDirector = true;
  private autoDirectorTimer = 0;
  private freeCamX = 0;
  private freeCamZ = 0;
  private cameraZoomY = 42;

  // Shared projectile & FX geometries
  private pelletGeo = new THREE.SphereGeometry(0.16, 10, 10);
  private boltGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.65, 8);
  private railGeo = new THREE.CylinderGeometry(0.15, 0.15, 1.4, 10);
  private arrowGeo = new THREE.ConeGeometry(0.11, 0.72, 6);
  private orbGeo = new THREE.IcosahedronGeometry(0.34, 1);
  private boomerangGeo = new THREE.TorusGeometry(0.38, 0.07, 6, 14, Math.PI * 1.15);
  private grenadeGeo = new THREE.DodecahedronGeometry(0.24, 0);
  private sparkGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
  private pulseRingGeo = new THREE.RingGeometry(0.75, 1.0, 32);

  constructor(opts: {
    container: HTMLElement;
    onSendInput: (input: PlayerInput) => void;
    onHudProjection: (update: HudProjectionUpdate) => void;
    onCombatNotice?: (notice: CombatEventNotice) => void;
    onContextLostChange?: (lost: boolean) => void;
  }) {
    this.container = opts.container;
    this.onSendInput = opts.onSendInput;
    this.onHudProjection = opts.onHudProjection;
    this.onCombatNotice = opts.onCombatNotice;
    this.onContextLostChange = opts.onContextLostChange;

    this.boltGeo.rotateZ(Math.PI / 2);
    this.railGeo.rotateZ(Math.PI / 2);
    this.arrowGeo.rotateZ(-Math.PI / 2);
    this.boomerangGeo.rotateX(Math.PI / 2);
    this.pulseRingGeo.rotateX(-Math.PI / 2);

    this.isSoftwareGl = detectSoftwareGl();
    const isTouchOrSmall =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 900);
    this.graphicsQuality = this.isSoftwareGl || isTouchOrSmall ? 'low' : 'medium';

    this.viewW = this.container.clientWidth || window.innerWidth;
    this.viewH = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !isTouchOrSmall,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.graphicsQuality === 'low' ? 1 : Math.min(window.devicePixelRatio, 1.25),
    );
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.renderer.setSize(this.viewW, this.viewH);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090b10);
    this.scene.fog = new THREE.FogExp2(0x090b10, 0.009);

    const aspect = this.viewW / Math.max(1, this.viewH);
    this.camera = new THREE.PerspectiveCamera(28, aspect, 1, 160);
    this.camera.up.set(0, 0, -1);
    this.camera.position.set(0, 42, 0);
    this.camera.lookAt(0, 0, 0);

    const hemi = new THREE.HemisphereLight(0x93c5fd, 0x1e293b, 0.72);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e0, 1.6);
    keyLight.position.set(16, 36, 12);
    keyLight.castShadow = false;
    keyLight.shadow.mapSize.set(512, 512);
    keyLight.shadow.camera.left = -22;
    keyLight.shadow.camera.right = 22;
    keyLight.shadow.camera.top = 22;
    keyLight.shadow.camera.bottom = -22;
    keyLight.shadow.camera.near = 5;
    keyLight.shadow.camera.far = 75;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.55);
    rimLight.position.set(-18, 22, -16);
    this.scene.add(rimLight);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.floorTex = createArenaFloorTexture(maxAniso);
    this.solidWallTex = createWallTexture(false, maxAniso);
    this.crateWallTex = createWallTexture(true, maxAniso);
    this.shadowTex = createContactShadowTexture();

    this.scene.add(this.mapGroup);
    this.scene.add(this.actorsGroup);
    this.scene.add(this.projectilesGroup);
    this.scene.add(this.worldAbilitiesGroup);
    this.scene.add(this.fxGroup);

    const aimGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.08, 0),
      new THREE.Vector3(0, 0.08, 0),
    ]);
    this.aimLine = new THREE.Line(
      aimGeo,
      new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.5 }),
    );
    this.aimLine.visible = false;
    this.scene.add(this.aimLine);

    const retGeo = new THREE.RingGeometry(0.45, 0.58, 28);
    retGeo.rotateX(-Math.PI / 2);
    this.aimReticle = new THREE.Mesh(
      retGeo,
      new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.72, side: THREE.DoubleSide }),
    );
    this.aimReticle.position.y = 0.06;
    this.aimReticle.visible = false;
    this.scene.add(this.aimReticle);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.startLoops();
  }

  public setIdentityAndConfigs(selfId: string, configs: GameConfigsPayload): void {
    this.selfId = selfId;
    this.configs = configs;
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    if (this.isSoftwareGl || quality === 'low') {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.scene.environment = null;
    } else if (quality === 'medium') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
      this.renderer.shadowMap.enabled = false;
      this.scene.environment = null;
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.shadowMap.enabled = true;
      if (!this.envTex) {
        const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
        this.envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
        pmremGenerator.dispose();
      }
      this.scene.environment = this.envTex;
    }
    this.viewW = this.container.clientWidth || window.innerWidth;
    this.viewH = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(this.viewW, this.viewH);
  }

  public getGraphicsQuality(): GraphicsQuality {
    return this.graphicsQuality;
  }

  public getFps(): number {
    return this.currentFps;
  }

  public setSpectatorMode(isSpec: boolean): void {
    this.isSpectatorMode = isSpec;
    if (!isSpec) {
      this.spectatorFollowId = null;
    }
  }

  public setSpectatorFollow(actorId: string | null): void {
    this.spectatorFollowId = actorId;
    if (actorId) {
      this.autoDirector = false;
    }
  }

  public setAutoDirector(enabled: boolean): void {
    this.autoDirector = enabled;
    this.autoDirectorTimer = 0;
  }

  public getSpectatorFollowId(): string | null {
    return this.spectatorFollowId;
  }

  public applyRoomSnapshot(snapshot: RoomStateSnapshot): void {
    const prevPhase = this.prevPhase;
    this.prevPhase = snapshot.phase;
    this.latestSnapshot = snapshot;
    const now = performance.now() / 1000;

    // Match flow voice-over transitions
    if (prevPhase !== snapshot.phase) {
      if (snapshot.phase === 'playing') {
        if (snapshot.roundNumber > 1) {
          voiceOver.announceRoundStart(snapshot.roundNumber);
        } else {
          const modeName = this.configs?.modes[snapshot.mode]?.name;
          voiceOver.announceMatchStart(modeName);
        }
        this.prevSelfUltReady = false;
        this.prevSelfAlive = true;
      } else if (snapshot.phase === 'match_over') {
        const selfSnap = snapshot.actorSnapshots.find((a) => a.id === this.selfId);
        if (!this.isSpectatorMode && selfSnap) {
          const won =
            snapshot.mode === 'chaos'
              ? snapshot.matchWinner === selfSnap.name
              : (snapshot.matchWinner === 'Team A' && selfSnap.team === 'A') ||
                (snapshot.matchWinner === 'Team B' && selfSnap.team === 'B');
          if (won) voiceOver.announceVictory();
          else voiceOver.announceDefeat();
        } else {
          voiceOver.announceVictory();
        }
      }
    }

    if (snapshot.mapId !== this.currentMapId && this.configs) {
      const mapCfg = this.configs.maps[snapshot.mapId];
      if (mapCfg) {
        this.buildArena(mapCfg);
        this.currentMapId = snapshot.mapId;
      }
    }

    if (snapshot.walls) {
      this.cachedWalls = snapshot.walls;
    }

    for (const ws of this.cachedWalls) {
      const mesh = this.wallMeshes.get(ws.id);
      if (!mesh) continue;
      mesh.visible = !ws.destroyed;
      if (ws.destructible && !ws.destroyed && ws.maxHp > 0) {
        const ratio = Math.max(0.35, ws.hp / ws.maxHp);
        mesh.scale.y = 0.45 + 0.55 * ratio;
        mesh.position.y = (ws.h * mesh.scale.y) / 2;
      }
    }

    // Track local player transitions for voice-over cues
    if (!this.isSpectatorMode && snapshot.phase === 'playing') {
      const me = snapshot.actorSnapshots.find((a) => a.id === this.selfId);
      if (me) {
        const ultReady = me.ultCharge >= me.ultCost && me.ultCost > 0;
        if (ultReady && !this.prevSelfUltReady && me.alive) {
          voiceOver.announceUltReady();
        }
        this.prevSelfUltReady = ultReady;

        if (!me.alive && this.prevSelfAlive) {
          voiceOver.announceEliminated();
        } else if (me.alive && !this.prevSelfAlive) {
          voiceOver.announceRespawn();
        }
        this.prevSelfAlive = me.alive;
      }
    }

    if (this.objectiveFill && this.configs) {
      const modeCfg = this.configs.modes[snapshot.mode];
      const maxCap = modeCfg.targetCaptureSec || 20;
      const prog = snapshot.captureProgress[snapshot.attackingTeam] ?? 0;
      const pct = snapshot.mode === 'attack_defend' ? Math.max(0.05, prog / maxCap) : 0.15;
      this.objectiveFill.scale.setScalar(pct);
      const mat = this.objectiveFill.material as THREE.MeshBasicMaterial;
      mat.color.setHex(snapshot.attackingTeam === 'A' ? 0x38bdf8 : 0xf43f5e);
      if (this.objectiveRing) {
        this.objectiveRing.visible = snapshot.mode === 'attack_defend' || snapshot.mode === 'team_match';
      }
      this.objectiveFill.visible = snapshot.mode === 'attack_defend';
    }

    // Sync actors (reuse scratch Set to avoid per-tick allocations)
    const activeIds = this.activeIdScratch;
    activeIds.clear();
    for (const snap of snapshot.actorSnapshots) {
      activeIds.add(snap.id);
      let state = this.actorRigs.get(snap.id);
      if (!state || state.snap.character !== snap.character || state.snap.team !== snap.team) {
        if (state) this.actorsGroup.remove(state.rig.root);
        const rig = createCharacterRig(
          snap.character,
          this.configs?.characters[snap.character],
          snap.team,
          snap.id === this.selfId,
          this.shadowTex,
        );
        this.actorsGroup.add(rig.root);
        state = {
          rig,
          snap,
          displayX: snap.x,
          displayZ: snap.z,
          displayAngle: snap.aimAngle,
          lastSnapTime: now,
          stridePhase: 0,
          recoil: 0,
          muzzleTimer: 0,
          castPulseTimer: 0,
          castPulseColor: this.configs?.characters[snap.character]?.color ?? '#fbbf24',
          dashTrailAccum: 0,
        };
        rig.root.position.set(snap.x, 0, snap.z);
        this.actorRigs.set(snap.id, state);
      } else {
        if (!state.snap.alive && snap.alive) {
          state.displayX = snap.x;
          state.displayZ = snap.z;
          state.displayAngle = snap.aimAngle;
        }
        state.snap = snap;
        state.lastSnapTime = now;
      }
      state.rig.shieldMesh.visible = snap.shieldActive;
    }
    for (const [id, state] of this.actorRigs.entries()) {
      if (!activeIds.has(id)) {
        this.actorsGroup.remove(state.rig.root);
        this.actorRigs.delete(id);
      }
    }

    // Sync projectiles (pooled MeshBasicMaterial — zero shader stalls!)
    activeIds.clear();
    for (const p of snapshot.projectiles) {
      activeIds.add(p.id);
      let st = this.projectileStates.get(p.id);
      if (!st) {
        const matKey = p.color || '#fbbf24';
        let mat = this.projectileMaterialCache.get(matKey);
        if (!mat) {
          mat = new THREE.MeshBasicMaterial({ color: matKey });
          this.projectileMaterialCache.set(matKey, mat);
        }
        let mesh: THREE.Mesh;
        if (p.kind === 'pellet') mesh = new THREE.Mesh(this.pelletGeo, mat);
        else if (p.kind === 'bolt') mesh = new THREE.Mesh(this.boltGeo, mat);
        else if (p.kind === 'rail') mesh = new THREE.Mesh(this.railGeo, mat);
        else if (p.kind === 'arrow') mesh = new THREE.Mesh(this.arrowGeo, mat);
        else if (p.kind === 'orb') mesh = new THREE.Mesh(this.orbGeo, mat);
        else if (p.kind === 'boomerang') mesh = new THREE.Mesh(this.boomerangGeo, mat);
        else mesh = new THREE.Mesh(this.grenadeGeo, mat);
        mesh.position.set(p.x, p.y, p.z);
        this.projectilesGroup.add(mesh);

        st = {
          mesh,
          snap: p,
          displayX: p.x,
          displayY: p.y,
          displayZ: p.z,
          progress: p.progress ?? 0,
        };
        this.projectileStates.set(p.id, st);

        if (!this.seenProjSounds.has(p.id)) {
          this.seenProjSounds.add(p.id);
          if (this.seenProjSounds.size > 200) {
            const first = this.seenProjSounds.values().next().value;
            if (first) this.seenProjSounds.delete(first);
          }
          const sndKind =
            p.kind === 'pellet'
              ? 'pellet'
              : p.kind === 'rail'
                ? 'rail'
                : p.kind === 'grenade' || p.kind === 'flask'
                  ? 'grenade'
                  : 'bolt';
          soundEngine.playShoot(sndKind);
        }

        if ((p.kind === 'grenade' || p.kind === 'flask') && p.targetX !== undefined && p.targetZ !== undefined) {
          const r = p.aoeRadius ?? 2.0;
          const ringGeo = new THREE.RingGeometry(r - 0.16, r, 28);
          ringGeo.rotateX(-Math.PI / 2);
          const ringMat = new THREE.MeshBasicMaterial({
            color: p.color || (p.team === 'B' ? 0xf43f5e : 0xc084fc),
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide,
          });
          const ring = new THREE.Mesh(ringGeo, ringMat);
          ring.position.set(p.targetX, 0.05, p.targetZ);
          this.fxGroup.add(ring);
          this.grenadeRings.set(p.id, ring);
        }
      } else {
        st.snap = p;
        // Gently correct display position instead of hard snapping
        if (Math.hypot(p.x - st.displayX, p.z - st.displayZ) > 1.5) {
          st.displayX = p.x;
          st.displayY = p.y;
          st.displayZ = p.z;
        } else {
          st.displayX += (p.x - st.displayX) * 0.45;
          st.displayY += (p.y - st.displayY) * 0.45;
          st.displayZ += (p.z - st.displayZ) * 0.45;
        }
        if (p.progress !== undefined) st.progress = p.progress;
      }

      if (p.kind === 'bolt' || p.kind === 'rail' || p.kind === 'arrow') {
        st.mesh.rotation.y = -Math.atan2(p.vz, p.vx);
      }
    }

    for (const [id, st] of this.projectileStates.entries()) {
      if (!activeIds.has(id)) {
        this.projectilesGroup.remove(st.mesh);
        this.projectileStates.delete(id);
        const ring = this.grenadeRings.get(id);
        if (ring) {
          ring.geometry.dispose();
          (ring.material as THREE.Material).dispose();
          this.fxGroup.remove(ring);
          this.grenadeRings.delete(id);
        }
      }
    }

    // Sync telegraphs (clear ground indicators for area/delayed abilities + directional arrows)
    const activeTeleIds = new Set<string>();
    for (const t of snapshot.telegraphs) {
      activeTeleIds.add(t.id);
      let grp = this.telegraphMeshes.get(t.id);
      if (!grp) {
        grp = new THREE.Group();
        const col = new THREE.Color(t.color || '#f59e0b');
        if (t.shape === 'circle') {
          const outer = new THREE.Mesh(
            new THREE.RingGeometry(t.radius - 0.16, t.radius, 36).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.92, side: THREE.DoubleSide }),
          );
          const fill = new THREE.Mesh(
            new THREE.CircleGeometry(t.radius, 36).rotateX(-Math.PI / 2),
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
          );
          fill.name = 'fill';
          grp.add(outer, fill);
        } else if (t.shape === 'cone') {
          const coneRad = ((t.coneDeg ?? 70) * Math.PI) / 180;
          const coneGeo = new THREE.CircleGeometry(t.range || 5, 24, -coneRad / 2, coneRad).rotateX(-Math.PI / 2);
          const cone = new THREE.Mesh(
            coneGeo,
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.36, side: THREE.DoubleSide }),
          );
          const rimGeo = new THREE.RingGeometry((t.range || 5) - 0.14, t.range || 5, 24, 1, -coneRad / 2, coneRad).rotateX(-Math.PI / 2);
          const rim = new THREE.Mesh(
            rimGeo,
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
          );
          grp.add(cone, rim);
        } else {
          const len = t.range || 12;
          const w = t.radius > 0.3 ? t.radius : 0.85;
          const lineGeo = new THREE.PlaneGeometry(len, w).rotateX(-Math.PI / 2);
          lineGeo.translate(len / 2, 0, 0);
          const lineMesh = new THREE.Mesh(
            lineGeo,
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.42, side: THREE.DoubleSide }),
          );
          const arrowGeo = new THREE.ConeGeometry(w * 0.85, 0.9, 3).rotateZ(-Math.PI / 2);
          arrowGeo.translate(len + 0.35, 0.01, 0);
          const arrowMesh = new THREE.Mesh(
            arrowGeo,
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.88, side: THREE.DoubleSide }),
          );
          grp.add(lineMesh, arrowMesh);
        }
        grp.position.set(t.x, 0.055, t.z);
        grp.rotation.y = -t.angle;
        this.worldAbilitiesGroup.add(grp);
        this.telegraphMeshes.set(t.id, grp);
      }
      grp.position.set(t.x, 0.055, t.z);
      grp.rotation.y = -t.angle;
      const fillObj = grp.getObjectByName('fill');
      if (fillObj) fillObj.scale.setScalar(Math.max(0.08, t.progress));
    }
    for (const [id, grp] of this.telegraphMeshes.entries()) {
      if (!activeTeleIds.has(id)) {
        this.disposeGroup(grp);
        this.worldAbilitiesGroup.remove(grp);
        this.telegraphMeshes.delete(id);
      }
    }

    // Sync active ground zones
    const activeZoneIds = new Set<string>();
    for (const z of snapshot.zones) {
      activeZoneIds.add(z.id);
      let grp = this.zoneMeshes.get(z.id);
      if (!grp) {
        grp = new THREE.Group();
        const col = new THREE.Color(z.color);
        const disc = new THREE.Mesh(
          new THREE.CircleGeometry(z.radius, 36).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.24, side: THREE.DoubleSide }),
        );
        const rim = new THREE.Mesh(
          new THREE.RingGeometry(z.radius - 0.16, z.radius, 36).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.78, side: THREE.DoubleSide }),
        );
        rim.position.y = 0.01;
        grp.add(disc, rim);
        if (z.kind === 'tornado') {
          const funnel = new THREE.Mesh(
            new THREE.ConeGeometry(z.radius * 0.65, 2.8, 12, 1, true),
            new THREE.MeshBasicMaterial({ color: col, wireframe: true, transparent: true, opacity: 0.55 }),
          );
          funnel.rotation.x = Math.PI;
          funnel.position.y = 1.4;
          grp.add(funnel);
        }
        grp.position.set(z.x, 0.04, z.z);
        grp.userData.targetX = z.x;
        grp.userData.targetZ = z.z;
        grp.userData.kind = z.kind;
        this.worldAbilitiesGroup.add(grp);
        this.zoneMeshes.set(z.id, grp);
      } else {
        grp.userData.targetX = z.x;
        grp.userData.targetZ = z.z;
      }
    }
    for (const [id, grp] of this.zoneMeshes.entries()) {
      if (!activeZoneIds.has(id)) {
        this.disposeGroup(grp);
        this.worldAbilitiesGroup.remove(grp);
        this.zoneMeshes.delete(id);
      }
    }

    // Sync summons
    const activeSumIds = new Set<string>();
    for (const s of snapshot.summons) {
      activeSumIds.add(s.id);
      let grp = this.summonMeshes.get(s.id);
      if (!grp) {
        grp = new THREE.Group();
        if (s.kind === 'dome') {
          const dome = new THREE.Mesh(
            new THREE.SphereGeometry(s.radius, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2),
            new THREE.MeshStandardMaterial({
              color: 0x3b82f6,
              emissive: 0x2563eb,
              emissiveIntensity: 0.6,
              transparent: true,
              opacity: 0.32,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          );
          grp.add(dome);
        } else if (s.kind === 'ice_wall') {
          const block = new THREE.Mesh(
            new THREE.BoxGeometry(s.w ?? 2.8, 1.9, s.d ?? 1.2),
            new THREE.MeshStandardMaterial({
              color: 0x7dd3fc,
              emissive: 0x0284c7,
              emissiveIntensity: 0.35,
              roughness: 0.15,
              transparent: true,
              opacity: 0.85,
            }),
          );
          block.position.y = 0.95;
          grp.add(block);
        } else if (s.kind === 'turret') {
          const base = new THREE.Mesh(
            new THREE.CylinderGeometry(0.4, 0.5, 0.55, 10),
            new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.6 }),
          );
          base.position.y = 0.28;
          const head = new THREE.Mesh(
            new THREE.CylinderGeometry(0.12, 0.14, 0.65, 8).rotateZ(-Math.PI / 2),
            new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.8 }),
          );
          head.position.set(0.32, 0.65, 0);
          head.name = 'head';
          grp.add(base, head);
        } else {
          const pad = new THREE.Mesh(
            new THREE.CylinderGeometry(0.42, 0.48, 0.16, 12),
            new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 }),
          );
          pad.position.y = 0.08;
          const core = new THREE.Mesh(
            new THREE.SphereGeometry(0.16, 8, 8),
            new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
          );
          core.position.y = 0.18;
          grp.add(pad, core);
        }
        this.worldAbilitiesGroup.add(grp);
        this.summonMeshes.set(s.id, grp);
      }
      grp.position.set(s.x, 0, s.z);
      if (s.kind === 'turret') {
        grp.rotation.y = -s.angle;
      }
    }
    for (const [id, grp] of this.summonMeshes.entries()) {
      if (!activeSumIds.has(id)) {
        this.disposeGroup(grp);
        this.worldAbilitiesGroup.remove(grp);
        this.summonMeshes.delete(id);
      }
    }

    // Sync active beams
    const activeBeamIds = new Set<string>();
    for (const b of snapshot.beams) {
      activeBeamIds.add(b.id);
      let mesh = this.beamMeshes.get(b.id);
      if (!mesh) {
        const geo = new THREE.BoxGeometry(b.range, 0.38, b.width);
        geo.translate(b.range / 2, 0.78, 0);
        mesh = new THREE.Mesh(
          geo,
          new THREE.MeshBasicMaterial({ color: b.color || '#38bdf8', transparent: true, opacity: 0.88 }),
        );
        this.worldAbilitiesGroup.add(mesh);
        this.beamMeshes.set(b.id, mesh);
      }
      mesh.position.set(b.x, 0, b.z);
      mesh.rotation.y = -b.angle;
    }
    for (const [id, mesh] of this.beamMeshes.entries()) {
      if (!activeBeamIds.has(id)) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.worldAbilitiesGroup.remove(mesh);
        this.beamMeshes.delete(id);
      }
    }

    // Combat events & visual cues
    for (const ev of snapshot.events) {
      if (this.seenEvents.has(ev.id)) continue;
      this.seenEvents.add(ev.id);
      if (this.seenEvents.size > 300) {
        const first = this.seenEvents.values().next().value;
        if (first) this.seenEvents.delete(first);
      }

      if (ev.kind === 'hit' && ev.value) {
        soundEngine.playHit();
        this.spawnSparks(ev.x, 0.9, ev.z, 0xfbbf24, 6);
        this.floatingNotices.push({
          id: ev.id,
          text: `-${ev.value}`,
          color: ev.color ?? '#fbbf24',
          x: ev.x + (Math.random() - 0.5) * 0.6,
          y: 1.9,
          z: ev.z,
          life: 0.75,
          maxLife: 0.75,
        });
      } else if (ev.kind === 'heal' && ev.value) {
        this.floatingNotices.push({
          id: ev.id,
          text: `+${ev.value}`,
          color: '#22c55e',
          x: ev.x + (Math.random() - 0.5) * 0.4,
          y: 1.9,
          z: ev.z,
          life: 0.75,
          maxLife: 0.75,
        });
      } else if (ev.kind === 'cast' && ev.actorId) {
        const st = this.actorRigs.get(ev.actorId);
        if (st) {
          st.recoil = ev.abilitySlot === 'ultimate' ? 0.35 : 0.22;
          st.muzzleTimer = 0.09;
          if (ev.abilitySlot === 'skill' || ev.abilitySlot === 'ultimate') {
            const isUlt = ev.abilitySlot === 'ultimate';
            st.castPulseTimer = isUlt ? 0.55 : 0.3;
            st.castPulseColor = ev.color ?? '#fbbf24';
            this.spawnExpandingRing(st.displayX, st.displayZ, ev.color ?? '#38bdf8', isUlt ? 3.2 : 2.1, isUlt ? 0.42 : 0.28);
            soundEngine.playSkillOrUlt(isUlt);
            if (ev.text) {
              this.floatingNotices.push({
                id: `${ev.id}_txt`,
                text: isUlt ? `ULT: ${ev.text}` : ev.text,
                color: isUlt ? '#38bdf8' : '#fbbf24',
                x: st.displayX,
                y: 2.35,
                z: st.displayZ,
                life: 0.9,
                maxLife: 0.9,
              });
            }
          }
        }
      } else if (ev.kind === 'slash') {
        const range = ev.range ?? ev.value ?? 3.6;
        const coneDeg = ev.coneDeg ?? 90;
        const angle = ev.angle ?? 0;
        this.spawnConeSlash(ev.x, ev.z, angle, range, coneDeg, ev.color ?? '#f59e0b');
        this.spawnSparks(
          ev.x + Math.cos(angle) * (range * 0.6),
          0.8,
          ev.z + Math.sin(angle) * (range * 0.6),
          new THREE.Color(ev.color ?? '#f59e0b').getHex(),
          7,
        );
      } else if (ev.kind === 'explosion') {
        soundEngine.playExplosion();
        this.spawnSparks(ev.x, 0.4, ev.z, 0xc084fc, 14);
        this.spawnExpandingRing(ev.x, ev.z, ev.color ?? '#c084fc', ev.value ?? 2.4, 0.32);
      } else if (ev.kind === 'kill') {
        soundEngine.playKill();
        this.spawnSparks(ev.x, 0.8, ev.z, 0xef4444, 16);
        this.onCombatNotice?.(ev);
      } else if (ev.kind === 'announcement') {
        const major = ev.tier === 'triple' || ev.tier === 'maniac' || ev.tier === 'savage' || ev.tier === 'first_blood';
        soundEngine.playAnnounce(major);
        if (ev.title) voiceOver.announceCallout(ev.title);
        this.onCombatNotice?.(ev);
      } else if (ev.kind === 'modifier') {
        if (ev.text && ev.text !== 'none') voiceOver.announceModifier(ev.text);
        this.onCombatNotice?.(ev);
      } else if (ev.kind === 'emote') {
        soundEngine.playEmote();
        const actor = ev.actorId ? snapshot.actorSnapshots.find((a) => a.id === ev.actorId) : undefined;
        if (actor?.activeEmote?.emoteId) {
          voiceOver.announceEmote(actor.activeEmote.emoteId);
        }
      } else if (ev.kind === 'dash') {
        this.spawnSparks(ev.x, 0.8, ev.z, 0xf59e0b, 8);
      }
    }
  }

  private spawnExpandingRing(x: number, z: number, color: string, maxScale: number, maxLife: number): void {
    const mesh = new THREE.Mesh(
      this.pulseRingGeo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color),
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    mesh.position.set(x, 0.06, z);
    mesh.scale.setScalar(0.35);
    this.fxGroup.add(mesh);
    this.expandingRings.push({ mesh, life: maxLife, maxLife, maxScale });
  }

  private spawnConeSlash(x: number, z: number, angle: number, range: number, coneDeg: number, color: string): void {
    const coneRad = (coneDeg * Math.PI) / 180;
    const geo = new THREE.CircleGeometry(range, 20, -coneRad / 2, coneRad);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(color),
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    mesh.position.set(x, 0.14, z);
    mesh.rotation.y = -angle;
    mesh.scale.setScalar(0.65);
    this.fxGroup.add(mesh);
    this.coneSlashes.push({ mesh, life: 0.24, maxLife: 0.24 });
  }

  private disposeGroup(grp: THREE.Group): void {
    grp.traverse((c) => {
      if (c instanceof THREE.Mesh) {
        c.geometry.dispose();
        if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
        else c.material.dispose();
      }
    });
  }

  public setTouchControls(
    moveX: number,
    moveZ: number,
    aimX: number,
    aimZ: number,
    active: boolean,
    fire: boolean,
  ): void {
    this.touchMove = { x: moveX, z: moveZ };
    this.touchAim = { x: aimX, z: aimZ, active, fire };
  }

  public triggerTouchSkill(): void {
    this.skillQueued = true;
  }

  public triggerTouchUlt(): void {
    this.ultQueued = true;
  }

  public triggerTouchSpell(): void {
    this.spellQueued = true;
  }

  private buildArena(map: MapConfig): void {
    while (this.mapGroup.children.length > 0) {
      this.mapGroup.remove(this.mapGroup.children[0]);
    }
    this.wallMeshes.clear();

    const outerFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x0b0e14, roughness: 0.95, metalness: 0.05 }),
    );
    outerFloor.rotation.x = -Math.PI / 2;
    outerFloor.position.y = -0.04;
    outerFloor.receiveShadow = true;
    this.mapGroup.add(outerFloor);

    const arenaFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(map.width, map.depth),
      new THREE.MeshStandardMaterial({ map: this.floorTex, roughness: 0.82, metalness: 0.12 }),
    );
    arenaFloor.rotation.x = -Math.PI / 2;
    arenaFloor.position.y = 0;
    arenaFloor.receiveShadow = true;
    this.mapGroup.add(arenaFloor);

    const borderMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.45 });
    const hw = map.width / 2;
    const hd = map.depth / 2;
    const borders: Array<[number, number, number, number]> = [
      [0, -hd - 0.5, map.width + 2, 1],
      [0, hd + 0.5, map.width + 2, 1],
      [-hw - 0.5, 0, 1, map.depth],
      [hw + 0.5, 0, 1, map.depth],
    ];
    for (const [bx, bz, bw, bd] of borders) {
      const bMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, 1.4, bd), borderMat);
      bMesh.position.set(bx, 0.7, bz);
      bMesh.castShadow = true;
      bMesh.receiveShadow = true;
      this.mapGroup.add(bMesh);
    }

    const spawnPadGeo = new THREE.RingGeometry(1.1, 1.35, 24);
    spawnPadGeo.rotateX(-Math.PI / 2);
    const padMatA = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
    const padMatB = new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.35, side: THREE.DoubleSide });
    map.spawns.teamA.forEach((s) => {
      const m = new THREE.Mesh(spawnPadGeo, padMatA);
      m.position.set(s.x, 0.025, s.z);
      this.mapGroup.add(m);
    });
    map.spawns.teamB.forEach((s) => {
      const m = new THREE.Mesh(spawnPadGeo, padMatB);
      m.position.set(s.x, 0.025, s.z);
      this.mapGroup.add(m);
    });

    const objRingGeo = new THREE.RingGeometry(map.objective.radius - 0.18, map.objective.radius, 48);
    objRingGeo.rotateX(-Math.PI / 2);
    this.objectiveRing = new THREE.Mesh(
      objRingGeo,
      new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    this.objectiveRing.position.set(map.objective.x, 0.03, map.objective.z);
    this.mapGroup.add(this.objectiveRing);

    const objFillGeo = new THREE.CircleGeometry(map.objective.radius - 0.2, 48);
    objFillGeo.rotateX(-Math.PI / 2);
    this.objectiveFill = new THREE.Mesh(
      objFillGeo,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.22, side: THREE.DoubleSide }),
    );
    this.objectiveFill.position.set(map.objective.x, 0.025, map.objective.z);
    this.objectiveFill.scale.setScalar(0.1);
    this.mapGroup.add(this.objectiveFill);

    const solidWallMat = new THREE.MeshStandardMaterial({ map: this.solidWallTex, roughness: 0.65, metalness: 0.3 });
    const crateWallMat = new THREE.MeshStandardMaterial({ map: this.crateWallTex, roughness: 0.78, metalness: 0.12 });

    for (const w of map.walls) {
      const geo = new THREE.BoxGeometry(w.w, w.h, w.d);
      const mesh = new THREE.Mesh(geo, w.destructible ? crateWallMat.clone() : solidWallMat);
      mesh.position.set(w.x, w.h / 2, w.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.mapGroup.add(mesh);
      this.wallMeshes.set(w.id, mesh);
    }

    const bushMat = new THREE.MeshStandardMaterial({
      color: 0x15803d,
      roughness: 0.9,
      metalness: 0.02,
      transparent: true,
      opacity: 0.76,
    });
    for (const b of map.bushes) {
      const bushGroup = new THREE.Group();
      bushGroup.position.set(b.x, 0, b.z);
      for (let i = 0; i < 5; i++) {
        const ox = ((i % 3) - 1) * (b.w * 0.26);
        const oz = (Math.floor(i / 3) - 0.4) * (b.d * 0.26);
        const r = Math.min(b.w, b.d) * (0.28 + (i % 2) * 0.07);
        const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), bushMat);
        tuft.position.set(ox, r * 0.65, oz);
        tuft.scale.y = 0.7;
        bushGroup.add(tuft);
      }
      this.mapGroup.add(bushGroup);
    }
  }

  private getSparkMaterial(colorHex: number): THREE.MeshBasicMaterial {
    let mat = this.sparkMaterialCache.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: colorHex });
      this.sparkMaterialCache.set(colorHex, mat);
    }
    return mat;
  }

  private spawnSparks(x: number, y: number, z: number, colorHex: number, count: number): void {
    const budget = this.graphicsQuality === 'low' ? Math.max(1, Math.floor(count * 0.4)) : count;
    const maxActive = this.graphicsQuality === 'low' ? 60 : 120;
    const mat = this.getSparkMaterial(colorHex);
    for (let i = 0; i < budget; i++) {
      if (this.particles.length >= maxActive) {
        const oldest = this.particles.shift();
        if (oldest) this.fxGroup.remove(oldest.mesh);
      }
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(x, y, z);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5.0;
      this.fxGroup.add(mesh);
      this.particles.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 2.0 + Math.random() * 3.5,
        vz: Math.sin(ang) * spd,
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
      });
    }
  }

  private getCurrentMoveVector(): { x: number; z: number } {
    let moveX = this.touchMove.x;
    let moveZ = this.touchMove.z;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }
    return { x: moveX, z: moveZ };
  }

  private resolveClientWallSlide(x: number, z: number, radius: number): { x: number; z: number } {
    const map = this.configs?.maps[this.currentMapId];
    if (!map || !this.latestSnapshot) return { x, z };
    const hw = map.width * 0.5 - radius;
    const hd = map.depth * 0.5 - radius;
    let nx = Math.max(-hw, Math.min(hw, x));
    let nz = Math.max(-hd, Math.min(hd, z));

    for (const wall of this.cachedWalls) {
      if (wall.destroyed) continue;
      const minX = wall.x - wall.w * 0.5;
      const maxX = wall.x + wall.w * 0.5;
      const minZ = wall.z - wall.d * 0.5;
      const maxZ = wall.z + wall.d * 0.5;
      const cx = Math.max(minX, Math.min(nx, maxX));
      const cz = Math.max(minZ, Math.min(nz, maxZ));
      const dx = nx - cx;
      const dz = nz - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < radius * radius && dSq > 0.00001) {
        const d = Math.sqrt(dSq);
        const push = radius - d;
        nx += (dx / d) * push;
        nz += (dz / d) * push;
      }
    }
    return { x: nx, z: nz };
  }

  private bindEvents(): void {
    const canvas = this.renderer.domElement;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      this.keys.add(e.code);
      if (e.code === 'KeyQ') {
        this.skillQueued = true;
      } else if (e.code === 'Space') {
        e.preventDefault();
        this.ultQueued = true;
      } else if (e.code === 'KeyF' || e.code === 'ShiftLeft') {
        this.spellQueued = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      _mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      _raycaster.setFromCamera(_mouse, this.camera);
      if (_raycaster.ray.intersectPlane(_groundPlane, _hitPoint)) {
        this.aimWorldX = _hitPoint.x;
        this.aimWorldZ = _hitPoint.z;
        this.hasPointerMoved = true;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 0) {
        this.pointerDownLeft = true;
        onPointerMove(e);
      } else if (e.button === 2) {
        e.preventDefault();
        onPointerMove(e);
        this.skillQueued = true;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (e.button === 0) this.pointerDownLeft = false;
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    const onResize = () => {
      this.viewW = this.container.clientWidth || window.innerWidth;
      this.viewH = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = this.viewW / Math.max(1, this.viewH);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(this.viewW, this.viewH);
    };

    const onWheel = (e: WheelEvent) => {
      if (!this.isSpectatorMode) return;
      e.preventDefault();
      this.cameraZoomY = THREE.MathUtils.clamp(this.cameraZoomY + e.deltaY * 0.03, 18, 62);
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.onContextLostChange?.(true);
    };
    const onContextRestored = () => {
      this.onContextLostChange?.(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', onResize);
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    this.cleanupListeners = () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('contextmenu', onContextMenu);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
    };
  }

  private cleanupListeners: () => void = () => {};

  private startLoops(): void {
    this.inputTimer = setInterval(() => {
      if (!this.latestSnapshot || this.latestSnapshot.phase !== 'playing' || this.isSpectatorMode) return;
      const mv = this.getCurrentMoveVector();

      const selfActor = this.actorRigs.get(this.selfId);
      let aimX = this.aimWorldX;
      let aimZ = this.aimWorldZ;
      if (this.touchAim.active && selfActor) {
        aimX = selfActor.displayX + this.touchAim.x * 6;
        aimZ = selfActor.displayZ + this.touchAim.z * 6;
      } else if (!this.hasPointerMoved && selfActor) {
        aimX = selfActor.displayX + Math.cos(selfActor.displayAngle) * 5;
        aimZ = selfActor.displayZ + Math.sin(selfActor.displayAngle) * 5;
      }

      const fire = this.pointerDownLeft || this.touchAim.fire;
      const nowMs = performance.now();
      const changed =
        this.skillQueued ||
        this.ultQueued ||
        this.spellQueued ||
        fire !== this.lastSentFire ||
        Math.abs(mv.x - this.lastSentMoveX) > 0.04 ||
        Math.abs(mv.z - this.lastSentMoveZ) > 0.04;

      if (!changed && !fire && nowMs - this.lastInputSentAt < 65) {
        return;
      }
      this.lastSentMoveX = mv.x;
      this.lastSentMoveZ = mv.z;
      this.lastSentFire = fire;
      this.lastInputSentAt = nowMs;

      this.onSendInput({
        seq: ++this.inputSeq,
        moveX: mv.x,
        moveZ: mv.z,
        aimX,
        aimZ,
        fire,
        skill: this.skillQueued,
        ult: this.ultQueued,
        spell: this.spellQueued,
      });
      this.skillQueued = false;
      this.ultQueued = false;
      this.spellQueued = false;
    }, 33);

    const afterDraw = (cb: () => void) => {
      // Target smooth cadence without starving FPS to 12fps on software/fallback GPUs
      this.frameId = requestAnimationFrame(cb);
    };

    const tick = () => {
      if (this.disposed) return;
      const dt = Math.min(0.1, this.clock.getDelta());
      this.elapsedSec += dt;
      this.fpsFrames++;
      this.fpsAccum += dt;
      if (this.fpsAccum >= 0.5) {
        this.currentFps = Math.max(1, Math.round(this.fpsFrames / this.fpsAccum));
        this.fpsFrames = 0;
        this.fpsAccum = 0;
      }
      this.updateScene(dt);
      this.renderer.render(this.scene, this.camera);
      if (this.isSoftwareGl) afterDraw(tick);
      else this.frameId = requestAnimationFrame(tick);
    };

    if (this.isSoftwareGl) afterDraw(tick);
    else this.frameId = requestAnimationFrame(tick);
  }

  private updateScene(dt: number): void {
    const now = performance.now() / 1000;
    const selfState = this.actorRigs.get(this.selfId);
    const selfTeam = selfState?.snap.team ?? 'A';
    const selfInBush = selfState?.snap.inBush ?? false;

    const w = this.viewW;
    const h = this.viewH;
    const hudActors: OverheadHudActor[] = [];
    const mv = this.getCurrentMoveVector();

    for (const [id, st] of this.actorRigs.entries()) {
      const snap = st.snap;
      st.rig.root.visible = snap.alive;
      if (!snap.alive) continue;

      const charCfg = this.configs?.characters[snap.character];
      const errDist = Math.hypot(snap.x - st.displayX, snap.z - st.displayZ);

      if (errDist > 3.2) {
        // Blink / teleport / respawn snap cleanly
        st.displayX = snap.x;
        st.displayZ = snap.z;
      } else if (id === this.selfId && this.latestSnapshot?.phase === 'playing') {
        // Instant 0ms local prediction without aggressive rubberbanding backward while moving
        const isStunned = snap.statuses.includes('stun');
        const movingLocally = Math.abs(mv.x) > 0.02 || Math.abs(mv.z) > 0.02;
        if (snap.dashing) {
          st.displayX += snap.vx * dt;
          st.displayZ += snap.vz * dt;
          st.displayX = THREE.MathUtils.damp(st.displayX, snap.x, 14, dt);
          st.displayZ = THREE.MathUtils.damp(st.displayZ, snap.z, 14, dt);
        } else if (!isStunned && charCfg) {
          let speedMult = this.latestSnapshot.activeModifier === 'speed_boost' ? 1.5 : 1.0;
          if (snap.statuses.includes('slow') || snap.statuses.includes('vortex')) speedMult *= 0.65;
          if (snap.statuses.includes('scope')) speedMult *= 0.65;
          if (snap.statuses.includes('unstoppable')) speedMult *= charCfg.ultimate.speed_mult ?? 1.2;
          const predStep = charCfg.moveSpeed * speedMult * dt;
          const slid = this.resolveClientWallSlide(
            st.displayX + mv.x * predStep,
            st.displayZ + mv.z * predStep,
            charCfg.radius,
          );
          st.displayX = slid.x;
          st.displayZ = slid.z;
          // Only reconcile when idle or drift exceeds latency tolerance — feels like offline MLBB!
          if (!movingLocally || errDist > 1.35) {
            const pull = movingLocally ? 4.5 : 10;
            st.displayX = THREE.MathUtils.damp(st.displayX, snap.x, pull, dt);
            st.displayZ = THREE.MathUtils.damp(st.displayZ, snap.z, pull, dt);
          }
        } else {
          st.displayX = THREE.MathUtils.damp(st.displayX, snap.x, 14, dt);
          st.displayZ = THREE.MathUtils.damp(st.displayZ, snap.z, 14, dt);
        }
      } else {
        // Remote actor velocity-extrapolated smooth interpolation
        const extrapSec = Math.min(0.08, Math.max(0, now - st.lastSnapTime));
        const targetX = snap.x + snap.vx * extrapSec;
        const targetZ = snap.z + snap.vz * extrapSec;
        st.displayX = THREE.MathUtils.damp(st.displayX, targetX, 20, dt);
        st.displayZ = THREE.MathUtils.damp(st.displayZ, targetZ, 20, dt);
      }
      st.rig.root.position.set(st.displayX, 0, st.displayZ);

      // Immediate aim rotation for self, smooth damp for remote players
      let targetAngle = snap.aimAngle;
      if (id === this.selfId && this.latestSnapshot?.phase === 'playing') {
        if (this.touchAim.active) {
          targetAngle = Math.atan2(this.touchAim.z, this.touchAim.x);
        } else if (this.hasPointerMoved) {
          targetAngle = Math.atan2(this.aimWorldZ - st.displayZ, this.aimWorldX - st.displayX);
        }
      }
      let diff = targetAngle - st.displayAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      st.displayAngle += diff * (1 - Math.exp(-(id === this.selfId ? 36 : 22) * dt));
      st.rig.bodyGroup.rotation.y = -st.displayAngle;

      // Stride bounce & Dash forward lean
      const speedMag = id === this.selfId
        ? Math.hypot(mv.x, mv.z) * (charCfg?.moveSpeed ?? 4)
        : Math.hypot(snap.vx, snap.vz);
      if (snap.dashing) {
        st.rig.bodyGroup.rotation.z = THREE.MathUtils.damp(st.rig.bodyGroup.rotation.z, -0.24, 18, dt);
        st.rig.bodyGroup.position.y = 0.12;
        st.dashTrailAccum += dt;
        if (st.dashTrailAccum >= 0.045) {
          st.dashTrailAccum = 0;
          this.spawnSparks(st.displayX, 0.55, st.displayZ, new THREE.Color(charCfg?.color ?? '#f59e0b').getHex(), 2);
        }
      } else {
        st.rig.bodyGroup.rotation.z = THREE.MathUtils.damp(st.rig.bodyGroup.rotation.z, 0, 14, dt);
        if (speedMag > 0.25) {
          st.stridePhase += dt * (8 + speedMag * 1.4);
          st.rig.bodyGroup.position.y = Math.abs(Math.sin(st.stridePhase)) * 0.075;
        } else {
          st.rig.bodyGroup.position.y = THREE.MathUtils.damp(st.rig.bodyGroup.position.y, 0, 12, dt);
        }
      }

      // Weapon recoil, windup lift, muzzle flash, charge core & Ultimate Ready aura
      if (st.recoil > 0) st.recoil = Math.max(0, st.recoil - dt * 2.4);
      if (st.muzzleTimer > 0) st.muzzleTimer = Math.max(0, st.muzzleTimer - dt);
      if (st.castPulseTimer > 0) st.castPulseTimer = Math.max(0, st.castPulseTimer - dt);

      st.rig.weaponPivot.position.x = -st.recoil;
      st.rig.weaponPivot.rotation.z =
        snap.castingSlot !== null ? 0.28 * snap.castingProgress : st.recoil * 0.4;
      st.rig.muzzleFlashMesh.visible = st.muzzleTimer > 0;
      if (st.muzzleTimer > 0) {
        st.rig.muzzleFlashMesh.scale.setScalar(0.8 + Math.random() * 0.5);
      }

      // Orion hold-to-charge OR Ultimate windup core
      const chargingOrCastingUlt = snap.chargeRatio > 0 || snap.castingSlot === 'ultimate';
      st.rig.chargeCoreMesh.visible = chargingOrCastingUlt;
      if (chargingOrCastingUlt) {
        const ratio = snap.chargeRatio > 0 ? snap.chargeRatio : snap.castingProgress;
        st.rig.chargeCoreMesh.scale.setScalar(0.6 + ratio * 1.45);
        st.rig.chargeCoreMesh.rotation.y += dt * 10;
      }

      // Ultimate ready halo around feet
      const ultReady = snap.ultCharge >= snap.ultCost && snap.ultCost > 0;
      st.rig.ultReadyHalo.visible = ultReady;
      if (ultReady) {
        st.rig.ultReadyHalo.rotation.y += dt * 2.4;
        const pulse = 1 + Math.sin(this.elapsedSec * 6) * 0.06;
        st.rig.ultReadyHalo.scale.setScalar(pulse);
      }

      // Cast / Active Ultimate aura pillar
      const activeBuffAura =
        snap.castingSlot !== null ||
        st.castPulseTimer > 0 ||
        snap.statuses.includes('unstoppable') ||
        snap.statuses.includes('bullet_storm') ||
        snap.statuses.includes('thorn');
      st.rig.castAuraMesh.visible = activeBuffAura;
      if (activeBuffAura) {
        const auraMat = st.rig.castAuraMesh.material as THREE.MeshBasicMaterial;
        const isUlt = snap.castingSlot === 'ultimate' || snap.statuses.includes('unstoppable') || snap.statuses.includes('bullet_storm');
        auraMat.color.set(isUlt ? '#38bdf8' : st.castPulseColor);
        auraMat.opacity = 0.24 + Math.sin(this.elapsedSec * 14) * 0.12;
        st.rig.castAuraMesh.rotation.y += dt * 3;
      }

      // Bush stealth fade
      const isEnemy = snap.team === 'FFA' ? id !== this.selfId : snap.team !== selfTeam;
      const hiddenByBush = isEnemy && snap.inBush && !selfInBush;
      if (hiddenByBush) {
        st.rig.root.visible = false;
        continue;
      }
      const targetOpacity = snap.inBush ? 0.48 : 1.0;
      for (const mat of st.rig.materialsToFade) {
        mat.transparent = targetOpacity < 0.99;
        mat.opacity = targetOpacity;
      }

      _vec3.set(st.displayX, 1.9, st.displayZ);
      _vec3.project(this.camera);
      if (_vec3.z < 1) {
        hudActors.push({
          id: snap.id,
          name: snap.name,
          team: snap.team,
          isSelf: id === this.selfId,
          hp: snap.hp,
          maxHp: snap.maxHp,
          statuses: snap.statuses,
          ultReady,
          castingSlot: snap.castingSlot,
          castingProgress: snap.castingProgress,
          activeEmote: snap.activeEmote,
          killStreak: snap.killStreak,
          screenX: ((_vec3.x + 1) * 0.5) * w,
          screenY: ((-_vec3.y + 1) * 0.5) * h,
        });
      }
    }

    // Smooth projectile extrapolation at full render FPS
    for (const st of this.projectileStates.values()) {
      const p = st.snap;
      if ((p.kind === 'grenade' || p.kind === 'flask') && p.targetX !== undefined && p.targetZ !== undefined) {
        st.progress = Math.min(1, st.progress + dt / 0.65);
        st.displayX += p.vx * dt;
        st.displayZ += p.vz * dt;
        st.displayY = 0.9 + 4 * 3.8 * st.progress * (1 - st.progress);
        st.mesh.position.set(st.displayX, st.displayY, st.displayZ);
        st.mesh.rotation.y += dt * 8;
      } else {
        st.displayX += p.vx * dt;
        st.displayZ += p.vz * dt;
        st.mesh.position.set(st.displayX, p.y, st.displayZ);
        if (p.kind === 'boomerang') st.mesh.rotation.y += dt * 12;
      }
    }

    // Smooth moving zones (Gale Tornado, Ember Ring of Fire)
    for (const grp of this.zoneMeshes.values()) {
      const tx = grp.userData.targetX as number;
      const tz = grp.userData.targetZ as number;
      grp.position.x = THREE.MathUtils.damp(grp.position.x, tx, 18, dt);
      grp.position.z = THREE.MathUtils.damp(grp.position.z, tz, 18, dt);
      if (grp.userData.kind === 'tornado' || grp.userData.kind === 'gravity') {
        grp.rotation.y += dt * 3.5;
      }
    }

    // Step expanding rings & cone slashes
    for (let i = this.expandingRings.length - 1; i >= 0; i--) {
      const fx = this.expandingRings[i];
      fx.life -= dt;
      if (fx.life <= 0) {
        fx.mesh.geometry.dispose();
        (fx.mesh.material as THREE.Material).dispose();
        this.fxGroup.remove(fx.mesh);
        this.expandingRings.splice(i, 1);
        continue;
      }
      const t = 1 - fx.life / fx.maxLife;
      fx.mesh.scale.setScalar(0.35 + fx.maxScale * t);
      (fx.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
    }

    for (let i = this.coneSlashes.length - 1; i >= 0; i--) {
      const fx = this.coneSlashes[i];
      fx.life -= dt;
      if (fx.life <= 0) {
        fx.mesh.geometry.dispose();
        (fx.mesh.material as THREE.Material).dispose();
        this.fxGroup.remove(fx.mesh);
        this.coneSlashes.splice(i, 1);
        continue;
      }
      const t = 1 - fx.life / fx.maxLife;
      fx.mesh.scale.setScalar(0.65 + 0.4 * t);
      (fx.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.58;
    }

    // Smooth top-down camera follow + Kestrel Scope zoom-out + Spectator Director Camera
    if (this.isSpectatorMode) {
      this.aimLine.visible = false;
      this.aimReticle.visible = false;
      const aliveActors = [...this.actorRigs.values()].filter((a) => a.snap.alive);
      if (this.autoDirector) {
        this.autoDirectorTimer -= dt;
        const current = this.spectatorFollowId ? this.actorRigs.get(this.spectatorFollowId) : null;
        if (this.autoDirectorTimer <= 0 || !current || !current.snap.alive) {
          this.autoDirectorTimer = 3.6;
          if (aliveActors.length > 0) {
            // Pick the actor in the hottest action (closest to an enemy or lowest HP)
            let best = aliveActors[0];
            let bestScore = -Infinity;
            for (const a of aliveActors) {
              let minEnemyDist = 99;
              for (const b of aliveActors) {
                if (b.snap.id === a.snap.id) continue;
                if (a.snap.team !== 'FFA' && b.snap.team === a.snap.team) continue;
                const d = Math.hypot(b.displayX - a.displayX, b.displayZ - a.displayZ);
                if (d < minEnemyDist) minEnemyDist = d;
              }
              const lowHpBonus = (1 - a.snap.hp / Math.max(1, a.snap.maxHp)) * 4;
              const score = Math.max(0, 14 - minEnemyDist) + lowHpBonus + Math.random() * 1.5;
              if (score > bestScore) {
                bestScore = score;
                best = a;
              }
            }
            this.spectatorFollowId = best.snap.id;
          }
        }
      }

      const followed = this.spectatorFollowId ? this.actorRigs.get(this.spectatorFollowId) : null;
      if (followed && followed.snap.alive && !this.keys.has('KeyW') && !this.keys.has('KeyA') && !this.keys.has('KeyS') && !this.keys.has('KeyD')) {
        this.freeCamX = THREE.MathUtils.damp(this.freeCamX, THREE.MathUtils.clamp(followed.displayX * 0.82, -16, 16), 6, dt);
        this.freeCamZ = THREE.MathUtils.damp(this.freeCamZ, THREE.MathUtils.clamp(followed.displayZ * 0.82, -14, 14), 6, dt);
      } else {
        const mv = this.getCurrentMoveVector();
        if (Math.abs(mv.x) > 0.05 || Math.abs(mv.z) > 0.05) {
          this.autoDirector = false;
          this.spectatorFollowId = null;
          this.freeCamX = THREE.MathUtils.clamp(this.freeCamX + mv.x * 16 * dt, -18, 18);
          this.freeCamZ = THREE.MathUtils.clamp(this.freeCamZ + mv.z * 16 * dt, -16, 16);
        }
      }

      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.cameraZoomY, 7, dt);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.freeCamX, 7, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.freeCamZ, 7, dt);
      this.camera.lookAt(this.camera.position.x, 0, this.camera.position.z);
    } else {
      const scoped = selfState?.snap.statuses.includes('scope') ?? false;
      const targetCamY = scoped ? 53 : 42;
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, targetCamY, 6, dt);

      if (selfState && selfState.snap.alive) {
        const targetCamX = THREE.MathUtils.clamp(selfState.displayX * 0.72, -10, 10);
        const targetCamZ = THREE.MathUtils.clamp(selfState.displayZ * 0.72, -10, 10);
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, targetCamX, 10, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, targetCamZ, 10, dt);
        this.camera.lookAt(this.camera.position.x, 0, this.camera.position.z);

        const charCfg = this.configs?.characters[selfState.snap.character];
        let maxRange = charCfg?.attack.range ?? 8;
        if (scoped && charCfg?.skill.range_mult) maxRange *= charCfg.skill.range_mult;
        if (charCfg?.attack.pattern === 'charge' && selfState.snap.chargeRatio > 0) {
          maxRange *= 1 + ((charCfg.attack.charge_range_mult ?? 2) - 1) * selfState.snap.chargeRatio;
        }
        const dx = this.aimWorldX - selfState.displayX;
        const dz = this.aimWorldZ - selfState.displayZ;
        const dist = Math.hypot(dx, dz) || 1;
        const clampedDist = maxRange > 0 ? Math.min(maxRange, dist) : dist;
        const endX = selfState.displayX + (dx / dist) * clampedDist;
        const endZ = selfState.displayZ + (dz / dist) * clampedDist;

        const posAttr = this.aimLine.geometry.getAttribute('position') as THREE.BufferAttribute;
        posAttr.setXYZ(0, selfState.displayX, 0.1, selfState.displayZ);
        posAttr.setXYZ(1, endX, 0.1, endZ);
        posAttr.needsUpdate = true;

        const aimMat = this.aimLine.material as THREE.LineBasicMaterial;
        if (selfState.snap.chargeRatio > 0) {
          aimMat.color.setHex(0x38bdf8);
          aimMat.opacity = 0.55 + selfState.snap.chargeRatio * 0.45;
        } else {
          aimMat.color.setHex(0xfef08a);
          aimMat.opacity = 0.48;
        }

        this.aimLine.visible = this.latestSnapshot?.phase === 'playing';
        this.aimReticle.position.set(endX, 0.06, endZ);
        this.aimReticle.visible = this.latestSnapshot?.phase === 'playing';
      } else {
        this.aimLine.visible = false;
        this.aimReticle.visible = false;
        this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, 0, 4, dt);
        this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, 0, 4, dt);
        this.camera.lookAt(this.camera.position.x, 0, this.camera.position.z);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.fxGroup.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.08, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(p.life / p.maxLife);
    }

    const floatingLabels: FloatingDamageLabel[] = [];
    for (let i = this.floatingNotices.length - 1; i >= 0; i--) {
      const fn = this.floatingNotices[i];
      fn.life -= dt;
      fn.y += 1.4 * dt;
      if (fn.life <= 0) {
        this.floatingNotices.splice(i, 1);
        continue;
      }
      _vec3.set(fn.x, fn.y, fn.z).project(this.camera);
      floatingLabels.push({
        id: fn.id,
        text: fn.text,
        color: fn.color,
        screenX: ((_vec3.x + 1) * 0.5) * w,
        screenY: ((-_vec3.y + 1) * 0.5) * h,
        alpha: Math.min(1, fn.life / (fn.maxLife * 0.45)),
      });
    }

    this.onHudProjection({ actors: hudActors, floatingLabels, fps: this.currentFps });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (this.inputTimer) clearInterval(this.inputTimer);
    this.cleanupListeners();

    this.floorTex.dispose();
    this.solidWallTex.dispose();
    this.crateWallTex.dispose();
    this.shadowTex.dispose();
    this.pelletGeo.dispose();
    this.boltGeo.dispose();
    this.railGeo.dispose();
    this.arrowGeo.dispose();
    this.orbGeo.dispose();
    this.boomerangGeo.dispose();
    this.grenadeGeo.dispose();
    this.sparkGeo.dispose();
    this.pulseRingGeo.dispose();
    for (const mat of this.sparkMaterialCache.values()) {
      mat.dispose();
    }
    this.sparkMaterialCache.clear();
    for (const mat of this.projectileMaterialCache.values()) {
      mat.dispose();
    }
    this.projectileMaterialCache.clear();
    this.envTex?.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
