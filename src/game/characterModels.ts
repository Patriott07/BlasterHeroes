import * as THREE from 'three';
import type { CharacterConfig, CharacterId, HeroRole, TeamId } from '../../shared/types';

export interface CharacterVisualRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  weaponPivot: THREE.Group;
  ringMesh: THREE.Mesh;
  shieldMesh: THREE.Mesh;
  ultReadyHalo: THREE.Mesh;
  castAuraMesh: THREE.Mesh;
  chargeCoreMesh: THREE.Mesh;
  muzzleFlashMesh: THREE.Mesh;
  materialsToFade: THREE.MeshStandardMaterial[];
}

function getTeamColorHex(team: TeamId, isSelf: boolean): number {
  if (isSelf) return 0x22c55e;
  if (team === 'A') return 0x38bdf8;
  if (team === 'B') return 0xf43f5e;
  return 0xf59e0b;
}

function makeHexShape(rx: number, rz: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * rz;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

export function createCharacterRig(
  character: CharacterId,
  charCfg: CharacterConfig | undefined,
  team: TeamId,
  isSelf: boolean,
  shadowTex: THREE.CanvasTexture,
): CharacterVisualRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const weaponPivot = new THREE.Group();
  root.add(bodyGroup);
  bodyGroup.add(weaponPivot);

  const materialsToFade: THREE.MeshStandardMaterial[] = [];
  const registerMat = (mat: THREE.MeshStandardMaterial) => {
    materialsToFade.push(mat);
    return mat;
  };

  const role: HeroRole = charCfg?.role ?? 'tank';
  const heroColor = new THREE.Color(charCfg?.color ?? '#f59e0b');
  const accentColor = new THREE.Color(charCfg?.accentColor ?? '#fbbf24');
  const teamColor = getTeamColorHex(team, isSelf);

  // Grounded contact shadow at y = 0.02
  const shadowGeo = new THREE.PlaneGeometry(1.75, 1.75);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMesh = new THREE.Mesh(
    shadowGeo,
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.65 }),
  );
  shadowMesh.position.y = 0.02;
  root.add(shadowMesh);

  // Team ring at y = 0.035
  const ringRadius =
    role === 'tank'
      ? 0.68
      : role === 'artillery' || role === 'controller' || role === 'support'
        ? 0.58
        : 0.54;
  const ringGeo = new THREE.RingGeometry(ringRadius, ringRadius + 0.16, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMesh = new THREE.Mesh(
    ringGeo,
    new THREE.MeshBasicMaterial({ color: teamColor, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }),
  );
  ringMesh.position.y = 0.035;
  root.add(ringMesh);

  // Ultimate Ready segmented halo at y = 0.055
  const ultHaloGeo = new THREE.RingGeometry(ringRadius + 0.22, ringRadius + 0.34, 16, 1, 0, Math.PI * 1.45);
  ultHaloGeo.rotateX(-Math.PI / 2);
  const ultReadyHalo = new THREE.Mesh(
    ultHaloGeo,
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  );
  ultReadyHalo.position.y = 0.055;
  ultReadyHalo.visible = false;
  root.add(ultReadyHalo);

  // Cast / Active Ultimate aura pillar around hero
  const castAuraGeo = new THREE.CylinderGeometry(ringRadius + 0.24, ringRadius + 0.35, 1.45, 20, 1, true);
  const castAuraMesh = new THREE.Mesh(
    castAuraGeo,
    new THREE.MeshBasicMaterial({
      color: heroColor,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  castAuraMesh.position.y = 0.72;
  castAuraMesh.visible = false;
  root.add(castAuraMesh);

  // Weapon charge core & muzzle flash on weaponPivot
  const chargeCoreMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.18, 1),
    new THREE.MeshBasicMaterial({ color: accentColor, transparent: true, opacity: 0.92 }),
  );
  chargeCoreMesh.position.set(1.05, 0.78, 0);
  chargeCoreMesh.visible = false;
  weaponPivot.add(chargeCoreMesh);

  const muzzleFlashMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 }),
  );
  muzzleFlashMesh.position.set(0.96, 0.78, 0);
  muzzleFlashMesh.visible = false;
  weaponPivot.add(muzzleFlashMesh);

  // Front directional shield arc (visible during Bastion Shield Up)
  const shieldGeo = new THREE.CylinderGeometry(1.15, 1.15, 1.35, 20, 1, true, -Math.PI * 0.35, Math.PI * 0.7);
  shieldGeo.rotateY(Math.PI / 2);
  const shieldMesh = new THREE.Mesh(
    shieldGeo,
    new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      emissive: 0x3b82f6,
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  shieldMesh.position.y = 0.75;
  shieldMesh.visible = false;
  bodyGroup.add(shieldMesh);

  const darkArmorMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.2 }),
  );
  const steelMat = registerMat(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.85 }),
  );
  const heroMat = registerMat(
    new THREE.MeshStandardMaterial({ color: heroColor, roughness: 0.45, metalness: 0.32 }),
  );
  const accentMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.55,
    }),
  );

  // Base torso silhouette by role
  if (role === 'tank') {
    const hexGeo = new THREE.ExtrudeGeometry(makeHexShape(0.54, 0.54), {
      depth: 0.62,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    hexGeo.rotateX(Math.PI / 2);
    hexGeo.computeVertexNormals();
    const hull = new THREE.Mesh(hexGeo, heroMat);
    hull.position.y = 0.84;
    hull.castShadow = true;
    bodyGroup.add(hull);

    // Shoulder pads
    const padGeo = new THREE.BoxGeometry(0.3, 0.44, 0.5);
    for (const side of [-1, 1]) {
      const pad = new THREE.Mesh(padGeo, darkArmorMat);
      pad.position.set(0, 0.78, side * 0.54);
      pad.castShadow = true;
      bodyGroup.add(pad);
    }

    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.33, 16, 12), steelMat);
    helm.position.set(0, 1.12, 0);
    helm.castShadow = true;
    bodyGroup.add(helm);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.38), accentMat);
    visor.position.set(0.28, 1.12, 0);
    bodyGroup.add(visor);
  } else if (role === 'marksman' || role === 'assassin' || role === 'damage_dealer') {
    const points = [
      new THREE.Vector2(0.01, 0),
      new THREE.Vector2(0.3, 0.08),
      new THREE.Vector2(0.25, 0.64),
      new THREE.Vector2(0.34, 0.9),
      new THREE.Vector2(0.01, 1.0),
    ];
    const torso = new THREE.Mesh(new THREE.LatheGeometry(points, 16), darkArmorMat);
    torso.position.y = 0.06;
    torso.castShadow = true;
    bodyGroup.add(torso);

    const cloak = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.52), heroMat);
    cloak.position.set(-0.14, 0.78, 0);
    cloak.castShadow = true;
    bodyGroup.add(cloak);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 14, 12), heroMat);
    head.position.set(0, 1.1, 0);
    head.castShadow = true;
    bodyGroup.add(head);

    const goggle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.28), accentMat);
    goggle.position.set(0.2, 1.12, 0);
    bodyGroup.add(goggle);
  } else {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 0.76, 14), heroMat);
    body.position.y = 0.44;
    body.castShadow = true;
    bodyGroup.add(body);

    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.08, 16), darkArmorMat);
    brim.position.y = 0.96;
    brim.castShadow = true;
    bodyGroup.add(brim);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.29, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), accentMat);
    dome.position.y = 0.98;
    dome.castShadow = true;
    bodyGroup.add(dome);
  }

  // Unique per-hero weapons & silhouette details
  switch (character) {
    case 'garo': {
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, 0.74, 12), steelMat);
      barrel.rotation.z = -Math.PI / 2;
      barrel.position.set(0.6, 0.78, 0);
      weaponPivot.add(barrel);
      break;
    }
    case 'bastion': {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.65, 0.85), accentMat);
      plate.position.set(0.55, 0.76, -0.2);
      weaponPivot.add(plate);
      for (const oz of [-0.14, 0, 0.14]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.68, 8), steelMat);
        b.rotation.z = -Math.PI / 2;
        b.position.set(0.62, 0.78, oz + 0.18);
        weaponPivot.add(b);
      }
      break;
    }
    case 'rex': {
      for (const side of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.36, 6), accentMat);
        horn.position.set(0.05, 1.32, side * 0.28);
        horn.rotation.x = side * 0.4;
        bodyGroup.add(horn);
      }
      const haft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.95, 8), steelMat);
      haft.rotation.z = -Math.PI / 2;
      haft.position.set(0.55, 0.78, 0.26);
      weaponPivot.add(haft);
      const axe = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.54), accentMat);
      axe.position.set(0.92, 0.78, 0.26);
      weaponPivot.add(axe);
      break;
    }
    case 'magna': {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.07, 8, 24), accentMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.82;
      bodyGroup.add(ring);
      const launcher = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 12), accentMat);
      launcher.position.set(0.64, 0.8, 0);
      weaponPivot.add(launcher);
      break;
    }
    case 'ember': {
      for (const cz of [-0.18, 0.18]) {
        const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.5, 10), accentMat);
        tank.position.set(-0.46, 0.76, cz);
        bodyGroup.add(tank);
      }
      const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.09, 0.72, 10), steelMat);
      noz.rotation.z = -Math.PI / 2;
      noz.position.set(0.62, 0.78, 0);
      weaponPivot.add(noz);
      break;
    }
    case 'kestrel': {
      const hood = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.42, 10), heroMat);
      hood.position.set(-0.04, 1.24, 0);
      bodyGroup.add(hood);
      const rifle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.2, 10), steelMat);
      rifle.rotation.z = -Math.PI / 2;
      rifle.position.set(0.84, 0.78, 0);
      weaponPivot.add(rifle);
      break;
    }
    case 'vex': {
      const hatBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 14), darkArmorMat);
      hatBrim.position.y = 1.22;
      bodyGroup.add(hatBrim);
      for (const pz of [-0.24, 0.24]) {
        const pistol = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.1, 0.1), steelMat);
        pistol.position.set(0.5, 0.78, pz);
        weaponPivot.add(pistol);
      }
      break;
    }
    case 'tala': {
      const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.55, 8), accentMat);
      quiver.position.set(-0.32, 0.85, 0.12);
      quiver.rotation.z = 0.35;
      bodyGroup.add(quiver);
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 8, 18, Math.PI), accentMat);
      bow.rotation.x = Math.PI / 2;
      bow.rotation.z = -Math.PI / 2;
      bow.position.set(0.32, 0.8, 0);
      weaponPivot.add(bow);
      break;
    }
    case 'nyx': {
      for (const dz of [-0.24, 0.24]) {
        const blade = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.58, 4), accentMat);
        blade.rotation.z = -Math.PI / 2;
        blade.position.set(0.52, 0.76, dz);
        weaponPivot.add(blade);
      }
      break;
    }
    case 'orion': {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.46, 0.42), accentMat);
      pack.position.set(-0.36, 0.78, 0);
      bodyGroup.add(pack);
      for (const rz of [-0.08, 0.08]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.07, 0.06), steelMat);
        rail.position.set(0.75, 0.78, rz);
        weaponPivot.add(rail);
      }
      break;
    }
    case 'boomer': {
      for (const cz of [-0.16, 0.16]) {
        const can = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.42, 10), darkArmorMat);
        can.position.set(-0.34, 0.64, cz);
        bodyGroup.add(can);
      }
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.62, 12), steelMat);
      tube.rotation.z = -Math.PI / 3;
      tube.position.set(0.45, 0.8, 0.2);
      weaponPivot.add(tube);
      break;
    }
    case 'mira': {
      const flask = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 12), accentMat);
      flask.position.set(-0.36, 0.68, 0);
      bodyGroup.add(flask);
      const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.75, 10), steelMat);
      wand.rotation.z = -Math.PI / 2;
      wand.position.set(0.55, 0.76, 0.16);
      weaponPivot.add(wand);
      break;
    }
    case 'tesla': {
      const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.55, 10), accentMat);
      coil.position.set(-0.35, 0.74, 0);
      bodyGroup.add(coil);
      const prong = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.28), steelMat);
      prong.position.set(0.48, 0.76, 0);
      weaponPivot.add(prong);
      break;
    }
    case 'fuse': {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.46, 12), darkArmorMat);
      drum.rotation.x = Math.PI / 2;
      drum.position.set(-0.38, 0.7, 0);
      bodyGroup.add(drum);
      const mortar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.75, 12), steelMat);
      mortar.rotation.z = -Math.PI / 3;
      mortar.position.set(0.48, 0.84, 0);
      weaponPivot.add(mortar);
      break;
    }
    case 'gale': {
      for (const fz of [-0.26, 0.26]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.18), accentMat);
        fin.position.set(-0.32, 0.78, fz);
        bodyGroup.add(fin);
      }
      const rang = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.06, 6, 14, Math.PI * 0.9), accentMat);
      rang.rotation.x = Math.PI / 2;
      rang.position.set(0.48, 0.78, 0.22);
      weaponPivot.add(rang);
      break;
    }
    case 'titan': {
      const crest = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.12), accentMat);
      crest.position.set(0, 1.38, 0);
      bodyGroup.add(crest);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.05, 8), steelMat);
      handle.rotation.z = -Math.PI / 2;
      handle.position.set(0.62, 0.82, 0.25);
      weaponPivot.add(handle);
      const headHammer = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.56), accentMat);
      headHammer.position.set(1.02, 0.82, 0.25);
      weaponPivot.add(headHammer);
      break;
    }
    case 'blaze': {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, 0.46), accentMat);
      pack.position.set(-0.38, 0.76, 0);
      bodyGroup.add(pack);
      const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.18, 0.22), steelMat);
      gunBody.position.set(0.6, 0.78, 0);
      weaponPivot.add(gunBody);
      const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.2, 8), accentMat);
      muzzle.rotation.z = -Math.PI / 2;
      muzzle.position.set(0.96, 0.78, 0);
      weaponPivot.add(muzzle);
      break;
    }
    case 'kronos': {
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.04, 8, 18), accentMat);
      halo.position.set(-0.34, 1.05, 0);
      halo.rotation.y = Math.PI / 2;
      bodyGroup.add(halo);
      const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.13, 0.13), steelMat);
      rifle.position.set(0.68, 0.78, 0);
      weaponPivot.add(rifle);
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), accentMat);
      core.position.set(0.55, 0.88, 0);
      weaponPivot.add(core);
      break;
    }
    case 'viper': {
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, 0.22, 8), accentMat);
      collar.position.set(0, 1.0, 0);
      bodyGroup.add(collar);
      for (const sz of [-0.26, 0.26]) {
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.1), accentMat);
        blade.position.set(0.56, 0.76, sz);
        blade.rotation.y = sz > 0 ? -0.18 : 0.18;
        weaponPivot.add(blade);
      }
      break;
    }
    case 'ghost': {
      const cowl = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.48, 8), darkArmorMat);
      cowl.position.set(-0.08, 1.26, 0);
      bodyGroup.add(cowl);
      for (const sz of [-0.2, 0, 0.2]) {
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), accentMat);
        star.scale.set(1.2, 0.35, 1.2);
        star.position.set(0.56, 0.78, sz);
        weaponPivot.add(star);
      }
      break;
    }
    case 'solaris': {
      const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.56, 0.26), accentMat);
      wingL.position.set(-0.34, 0.96, -0.24);
      wingL.rotation.x = -0.35;
      bodyGroup.add(wingL);
      const wingR = wingL.clone();
      wingR.position.z = 0.24;
      wingR.rotation.x = 0.35;
      bodyGroup.add(wingR);
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.055, 8, 20, Math.PI), accentMat);
      arc.rotation.x = Math.PI / 2;
      arc.rotation.z = -Math.PI / 2;
      arc.position.set(0.36, 0.8, 0);
      weaponPivot.add(arc);
      break;
    }
    case 'quake': {
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.14, 10), accentMat);
      belt.position.set(0, 0.52, 0);
      bodyGroup.add(belt);
      const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.78, 12), steelMat);
      cannon.rotation.z = -Math.PI / 3.2;
      cannon.position.set(0.5, 0.85, 0);
      weaponPivot.add(cannon);
      break;
    }
    case 'frost': {
      for (const sz of [-0.2, 0.2]) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.46, 5), accentMat);
        spike.position.set(-0.28, 1.05, sz);
        spike.rotation.z = 0.3;
        bodyGroup.add(spike);
      }
      const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.96, 8), steelMat);
      staff.rotation.z = -Math.PI / 2;
      staff.position.set(0.6, 0.78, 0.18);
      weaponPivot.add(staff);
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), accentMat);
      crystal.position.set(1.06, 0.78, 0.18);
      weaponPivot.add(crystal);
      break;
    }
    case 'lumen': {
      const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 8, 20), accentMat);
      haloRing.rotation.x = Math.PI / 2;
      haloRing.position.set(0, 1.42, 0);
      bodyGroup.add(haloRing);
      const orbStaff = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 12), accentMat);
      orbStaff.position.set(0.76, 0.86, 0);
      weaponPivot.add(orbStaff);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.7, 8), steelMat);
      shaft.rotation.z = -Math.PI / 2;
      shaft.position.set(0.45, 0.82, 0);
      weaponPivot.add(shaft);
      break;
    }
    case 'bard': {
      const cape = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, 0.54), accentMat);
      cape.position.set(-0.34, 0.68, 0);
      cape.rotation.z = 0.25;
      bodyGroup.add(cape);
      const hornBody = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.68, 12), accentMat);
      hornBody.rotation.z = Math.PI / 2;
      hornBody.position.set(0.58, 0.78, 0.12);
      weaponPivot.add(hornBody);
      break;
    }
  }

  return {
    root,
    bodyGroup,
    weaponPivot,
    ringMesh,
    shieldMesh,
    ultReadyHalo,
    castAuraMesh,
    chargeCoreMesh,
    muzzleFlashMesh,
    materialsToFade,
  };
}
