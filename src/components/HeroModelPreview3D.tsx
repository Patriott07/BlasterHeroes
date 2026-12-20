import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { CharacterConfig, CharacterId } from '../../shared/types';
import { createCharacterRig } from '../game/characterModels';

interface HeroModelPreview3DProps {
  characterId: CharacterId;
  charConfig: CharacterConfig | undefined;
  className?: string;
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(0,0,0,0.72)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  return new THREE.CanvasTexture(c);
}

export function HeroModelPreview3D({
  characterId,
  charConfig,
  className = 'h-60 w-full',
}: HeroModelPreview3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rigGroupRef = useRef<THREE.Group | null>(null);
  const rotYRef = useRef(0.55);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });
  const ringMatRef = useRef<THREE.MeshBasicMaterial | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // Initialize Three.js studio stage once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default' });
    } catch {
      setWebglFailed(true);
      return;
    }

    const w = Math.max(200, container.clientWidth);
    const h = Math.max(180, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.setSize(w, h);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 40);
    camera.position.set(0, 2.05, 4.35);
    camera.lookAt(0, 0.72, 0);

    // Studio key + warm/cool rim lighting (editorial dark stage, no neon wash)
    scene.add(new THREE.AmbientLight(0xd4d4d8, 0.85));
    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
    keyLight.position.set(3.2, 5.2, 3.6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 1.15);
    rimLight.position.set(-3.4, 2.6, -3.2);
    scene.add(rimLight);
    const bottomBounce = new THREE.HemisphereLight(0xe4e4e7, 0x18181b, 0.55);
    scene.add(bottomBounce);

    // Minimalist basalt turntable plinth
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.32, 0.22, 40),
      new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.65, metalness: 0.3 }),
    );
    pedestal.position.y = -0.11;
    scene.add(pedestal);

    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(charConfig?.color ?? '#f59e0b'),
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    ringMatRef.current = ringMat;
    const ringGeo = new THREE.RingGeometry(1.12, 1.2, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const trimRing = new THREE.Mesh(ringGeo, ringMat);
    trimRing.position.y = 0.005;
    scene.add(trimRing);

    const rigHolder = new THREE.Group();
    scene.add(rigHolder);
    rigGroupRef.current = rigHolder;

    const handleResize = () => {
      if (!container) return;
      const nw = Math.max(180, container.clientWidth);
      const nh = Math.max(160, container.clientHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    let raf = 0;
    let last = performance.now();
    const animate = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!dragRef.current.active) {
        rotYRef.current += dt * 0.68;
      }
      if (rigGroupRef.current) {
        rigGroupRef.current.rotation.y = rotYRef.current;
        rigGroupRef.current.position.y = Math.sin(now * 0.0026) * 0.035;
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      rigHolder.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material?.dispose();
        }
      });
      pedestal.geometry.dispose();
      (pedestal.material as THREE.Material).dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
      rigGroupRef.current = null;
      ringMatRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap hero rig cleanly whenever selected hero changes
  useEffect(() => {
    const holder = rigGroupRef.current;
    if (!holder) return;

    while (holder.children.length > 0) {
      const child = holder.children[0];
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
          else m.material?.dispose();
        }
      });
      holder.remove(child);
    }

    const shadowTex = makeContactShadowTexture();
    const rig = createCharacterRig(characterId, charConfig, 'A', false, shadowTex);
    rig.ringMesh.visible = false;
    rig.root.scale.setScalar(1.08);
    holder.add(rig.root);

    if (ringMatRef.current) {
      ringMatRef.current.color.set(charConfig?.color ?? '#f59e0b');
    }

    return () => {
      shadowTex.dispose();
    };
  }, [characterId, charConfig]);

  if (webglFailed) {
    return (
      <div
        className={`flex items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 ${className}`}
      >
        <div
          className="flex h-24 w-24 items-center justify-center rounded-2xl font-display text-3xl font-extrabold text-zinc-950 shadow-xl"
          style={{ backgroundColor: charConfig?.color ?? '#f59e0b' }}
        >
          {(charConfig?.name ?? characterId).slice(0, 2).toUpperCase()}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative select-none overflow-hidden rounded-xl border border-zinc-800/90 bg-gradient-to-b from-zinc-900/90 via-zinc-950 to-zinc-950 ${className}`}
      onPointerDown={(e) => {
        dragRef.current = { active: true, lastX: e.clientX };
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = e.clientX - dragRef.current.lastX;
        dragRef.current.lastX = e.clientX;
        rotYRef.current += dx * 0.012;
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
      }}
    >
      <div ref={containerRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
      <div className="pointer-events-none absolute right-3 bottom-2 text-[10px] font-medium text-zinc-500">
        Seret untuk putar 360°
      </div>
    </div>
  );
}
