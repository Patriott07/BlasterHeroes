import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, X } from 'lucide-react';
import type { AbilityConfig, CharacterConfig } from '../../shared/types';

interface SkillPreviewModalProps {
  hero: CharacterConfig;
  slot: 'attack' | 'skill' | 'ultimate';
  ability: AbilityConfig;
  onClose: () => void;
}

function getAbilityTimeline(ability: AbilityConfig) {
  const windup = Math.max(0.45, Math.min(1.1, ability.cast_time || 0.45));
  let active = 1.65;
  if (ability.pattern === 'lob') active = Math.max(1.85, (ability.flight_time ?? 0.75) + 1.1);
  else if (ability.pattern === 'sticky') active = Math.max(2.6, (ability.delay_detonate ?? 1.5) + 1.0);
  else if (ability.pattern === 'carpet') active = 2.4;
  else if (ability.pattern === 'charge') active = 2.1;
  else if (ability.pattern === 'boomerang') active = 2.0;
  else if (ability.type === 'beam' || ability.type === 'area' || ability.type === 'buff' || ability.type === 'shield' || ability.type === 'summon') {
    active = Math.max(2.0, Math.min(3.0, ability.duration || 2.0));
  }
  const reset = 0.85;
  return { windup, active, reset, total: windup + active + reset };
}

function getPhaseCaption(ability: AbilityConfig, t: number, tl: ReturnType<typeof getAbilityTimeline>): { label: string; detail: string } {
  if (t < tl.windup) {
    if (ability.pattern === 'charge') return { label: '1. Charge Senjata', detail: 'Tahan tombol attack untuk mengisi daya, jangkauan & damage meningkat.' };
    if (ability.type === 'area' || ability.pattern === 'carpet') return { label: '1. Telegraph Area', detail: 'Indikator tanah muncul agar musuh & kawan melihat zona dampak.' };
    if (ability.type === 'shield' || ability.type === 'buff') return { label: '1. Aktivasi Aura', detail: 'Perisai atau buff langsung menyala di sekitar hero.' };
    return { label: '1. Persiapan & Bidik', detail: 'Arahkan bidikan ke target atau area yang ingin ditekan.' };
  }
  if (t < tl.windup + tl.active) {
    if (ability.pattern === 'lob') return { label: '2. Melambung Lewat Tembok', detail: 'Proyektil melompati rintangan dan meledak tepat di titik target.' };
    if (ability.pattern === 'sticky') return { label: '2. Bom Menempel & Hitung Mundur', detail: 'Bom menempel pada musuh lalu meledak besar setelah fuse habis.' };
    if (ability.pattern === 'boomerang') return { label: '2. Pergi & Kembali', detail: 'Menembus tembok, meluncur maju lalu berbalik mengenai target dua kali.' };
    if (ability.pattern === 'blink') return { label: '2. Teleport Tembus Tembok', detail: 'Hero langsung berpindah ke titik tujuan melewati rintangan.' };
    if (ability.pattern === 'carpet') return { label: '2. Ledakan Beruntun', detail: `${ability.count ?? 5} ledakan berurutan menyapu sepanjang jalur bidik.` };
    if (ability.pattern === 'recoil_jump') return { label: '2. Tembak & Lompat Mundur', detail: 'Hero menghindar ke belakang sambil menembakkan proyektil ke depan.' };
    if (ability.type === 'shield') return { label: '2. Blokir Proyektil', detail: 'Peluru musuh dari arah depan ditahan oleh perisai arah.' };
    if (ability.type === 'summon') {
      if (ability.summon_kind === 'dome') return { label: '2. Kubah Pelindung Aktif', detail: 'Semua peluru musuh dari luar tertahan dinding kubah.' };
      if (ability.summon_kind === 'ice_wall') return { label: '2. Dinding Es Menutup Jalur', detail: 'Memblokir pergerakan & tembakan musuh sementara.' };
      if (ability.summon_kind === 'mine') return { label: '2. Ranjau Siaga', detail: 'Ranjau aktif dan meledak saat musuh melangkah di dekatnya.' };
      return { label: '2. Turret Menembak Otomatis', detail: 'Menembaki musuh terdekat di sekitar arena.' };
    }
    if (ability.type === 'beam') return { label: '2. Laser Berkelanjutan', detail: 'Menghasilkan damage berkala (tick) pada semua musuh dalam garis.' };
    if (ability.type === 'melee_arc') return { label: '2. Sapuan Busur Dekat', detail: ability.status?.kind === 'pull' ? 'Menarik semua musuh dalam kerucut ke arah hero.' : 'Mengenai seluruh musuh di dalam jangkauan busur.' };
    if (ability.type === 'buff') return { label: '2. Efek Buff Aktif', detail: ability.description };
    return { label: '2. Proyektil Meluncur', detail: ability.pierce_walls ? 'Menembus tembok & musuh di sepanjang lintasan.' : 'Menghantam musuh pertama yang terkena proyektil.' };
  }
  return { label: '3. Dampak & Reset Siklus', detail: 'Animasi mengulang otomatis — gunakan Slow-Mo atau geser timeline.' };
}

export function SkillPreviewModal({ hero, slot, ability, onClose }: SkillPreviewModalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(true);
  const [slowMo, setSlowMo] = useState(false);
  const [scrubPct, setScrubPct] = useState(0);
  const [phaseText, setPhaseText] = useState({ label: '1. Persiapan', detail: ability.description });

  const tlRef = useRef(getAbilityTimeline(ability));
  const timeRef = useRef(0);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const slowMoRef = useRef(slowMo);
  slowMoRef.current = slowMo;

  useEffect(() => {
    tlRef.current = getAbilityTimeline(ability);
    timeRef.current = 0;
  }, [ability]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();
    let uiTick = 0;

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const tl = tlRef.current;

      if (playingRef.current) {
        timeRef.current += dt * (slowMoRef.current ? 0.45 : 1.0);
        if (timeRef.current > tl.total) timeRef.current = 0;
      }
      const t = timeRef.current;

      if (now - uiTick > 80) {
        uiTick = now;
        setScrubPct(Math.min(100, (t / tl.total) * 100));
        setPhaseText(getPhaseCaption(ability, t, tl));
      }

      const w = canvas.width;
      const h = canvas.height;
      const scale = 22;
      const baseHeroX = w * 0.24;
      const baseHeroY = h * 0.54;
      const baseTargetX = w * 0.72;
      const baseTargetY = h * 0.54;
      const col = ability.telegraph_color || hero.color || '#f59e0b';

      // Clean dark tactical floor grid
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(255,255,255,0.055)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += scale * 2) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += scale * 2) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const afterCast = Math.max(0, t - tl.windup);
      const actNorm = Math.min(1, afterCast / Math.max(0.01, tl.active));
      const inActive = t >= tl.windup && t < tl.windup + tl.active;
      const rangePx = Math.max(scale * 2.4, Math.min(w * 0.58, (ability.range || 6) * scale));
      const radPx = Math.max(24, Math.min(92, (ability.radius || 2.2) * scale));

      let heroX = baseHeroX;
      let heroY = baseHeroY;
      let targetX = baseTargetX;
      let targetY = baseTargetY;
      let dmgPop = 0;
      let healPop = 0;
      let statusPop = '';
      let targetFlash = false;

      // Sample wall for pierce / lob / bounce / blink demos
      const showWall =
        ability.pierce_walls ||
        ability.pattern === 'lob' ||
        ability.pattern === 'boomerang' ||
        ability.pattern === 'blink' ||
        (ability.bounces ?? 0) > 0;
      const wallX = w * 0.48;
      if (showWall) {
        ctx.fillStyle = '#27272a';
        ctx.fillRect(wallX - 13, h * 0.22, 26, h * 0.56);
        ctx.strokeStyle = '#52525b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(wallX - 13, h * 0.22, 26, h * 0.56);
        ctx.fillStyle = '#71717a';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('TEMBOK', wallX, h * 0.2);
      }

      // 1. Telegraph Indicators during windup & active
      if (ability.pattern === 'carpet') {
        const count = Math.max(3, ability.count ?? 5);
        for (let i = 0; i < count; i++) {
          const sx = baseHeroX + 68 + i * ((w * 0.54) / Math.max(1, count - 1));
          const triggerT = (i / count) * 0.62;
          ctx.beginPath();
          ctx.arc(sx, baseHeroY, Math.min(46, radPx * 0.85), 0, Math.PI * 2);
          if (inActive && actNorm >= triggerT && actNorm < triggerT + 0.34) {
            ctx.fillStyle = `${col}88`;
            ctx.fill();
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 3;
            ctx.stroke();
            if (Math.abs(sx - baseTargetX) < 60) {
              dmgPop = ability.damage;
              targetFlash = true;
            }
          } else {
            ctx.fillStyle = `${col}18`;
            ctx.fill();
            ctx.strokeStyle = `${col}aa`;
            ctx.setLineDash([5, 4]);
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      } else if (ability.type === 'area') {
        const ax = ability.follow_owner ? baseHeroX : baseTargetX;
        const ay = ability.follow_owner ? baseHeroY : baseTargetY;
        const pulse = inActive ? 0.88 + Math.sin(afterCast * 10) * 0.1 : 1;
        ctx.beginPath();
        ctx.arc(ax, ay, radPx * pulse, 0, Math.PI * 2);
        ctx.fillStyle = inActive ? `${col}3f` : `${col}1a`;
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = inActive ? 3 : 2;
        if (!inActive) ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);

        if (t < tl.windup) {
          ctx.beginPath();
          ctx.arc(ax, ay, radPx * (t / tl.windup), 0, Math.PI * 2);
          ctx.fillStyle = `${col}44`;
          ctx.fill();
        } else if (inActive) {
          dmgPop = ability.damage;
          healPop = ability.heal;
          statusPop = ability.status?.kind?.toUpperCase() || (ability.heal > 0 ? 'HEAL ZONE' : 'AREA DAMAGE');
          targetFlash = ability.damage > 0 && Math.floor(afterCast * 4) % 2 === 0;
        }
      } else if (ability.type === 'melee_arc') {
        const coneRad = ((ability.cone_deg || 95) * Math.PI) / 180;
        const arcLen = Math.min(w * 0.52, Math.max(85, rangePx));
        ctx.beginPath();
        ctx.moveTo(baseHeroX, baseHeroY);
        ctx.arc(baseHeroX, baseHeroY, arcLen, -coneRad * 0.5, coneRad * 0.5);
        ctx.closePath();
        ctx.fillStyle = inActive ? `${col}55` : `${col}1c`;
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.stroke();

        if (inActive) {
          const swingP = Math.min(1, actNorm * 1.8);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(baseHeroX, baseHeroY, arcLen * 0.88, -coneRad * 0.5, -coneRad * 0.5 + coneRad * swingP);
          ctx.stroke();
          dmgPop = ability.damage;
          statusPop = ability.status?.kind?.toUpperCase() || '';
          if (ability.status?.kind === 'pull') {
            targetX = baseTargetX - Math.min(140, swingP * 140);
          } else if (ability.status?.kind === 'knockback') {
            targetX = baseTargetX + Math.min(72, swingP * 72);
          }
          targetFlash = swingP > 0.35;
        }
      } else if (ability.type === 'beam') {
        const beamH = Math.max(14, Math.min(34, radPx * 0.55));
        ctx.fillStyle = inActive ? `${col}bb` : `${col}22`;
        ctx.fillRect(baseHeroX, baseHeroY - beamH / 2, rangePx, beamH);
        ctx.strokeStyle = inActive ? '#ffffff' : col;
        ctx.lineWidth = inActive ? 2 : 1.5;
        ctx.strokeRect(baseHeroX, baseHeroY - beamH / 2, rangePx, beamH);
        if (inActive) {
          dmgPop = ability.damage;
          statusPop = 'CONTINUOUS BEAM DPS';
          targetFlash = Math.floor(afterCast * 6) % 2 === 0;
        }
      } else if (ability.type === 'dash') {
        const dir = ability.pattern === 'recoil_jump' ? -1 : 1;
        const dashDist = Math.min(baseTargetX - baseHeroX - 36, Math.max(100, rangePx * 0.72));
        // Guide arrow
        ctx.strokeStyle = `${col}66`;
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(baseHeroX, baseHeroY);
        ctx.lineTo(baseHeroX + dir * dashDist, baseHeroY);
        ctx.stroke();
        ctx.setLineDash([]);

        if (inActive) {
          const p = Math.min(1, actNorm * 1.6);
          if (ability.pattern === 'blink') {
            // Ghost at start + portal rings
            ctx.strokeStyle = `${col}88`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(baseHeroX, baseHeroY, 22, 0, Math.PI * 2);
            ctx.stroke();
            heroX = baseHeroX + dashDist;
            ctx.beginPath();
            ctx.arc(heroX, heroY, 28 + Math.sin(afterCast * 10) * 4, 0, Math.PI * 2);
            ctx.stroke();
            statusPop = 'TELEPORT / PIERCE WALL';
          } else {
            heroX = baseHeroX + dir * dashDist * p;
            ctx.strokeStyle = `${col}88`;
            ctx.lineWidth = 14;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(baseHeroX, baseHeroY);
            ctx.lineTo(heroX, heroY);
            ctx.stroke();
            if (ability.pattern === 'recoil_jump') {
              // Forward shot during recoil
              const bx = baseHeroX + p * (baseTargetX - baseHeroX);
              ctx.fillStyle = col;
              ctx.beginPath();
              ctx.arc(bx, baseHeroY, 7, 0, Math.PI * 2);
              ctx.fill();
              if (p > 0.85) {
                dmgPop = ability.damage;
                targetFlash = true;
              }
              statusPop = 'RECOIL JUMP + SHOT';
            } else if (ability.damage > 0 && p > 0.72) {
              dmgPop = ability.damage;
              targetFlash = true;
              targetX = baseTargetX + (ability.status?.kind === 'knockback' ? 38 : 0);
              statusPop = ability.status?.kind?.toUpperCase() || 'DASH HIT';
            } else if (ability.status?.kind === 'invuln') {
              statusPop = 'INVULNERABLE ROLL';
            }
          }
        }
      } else if (ability.type === 'projectile') {
        if (ability.pattern === 'lob') {
          const flySec = Math.max(0.65, ability.flight_time ?? 0.75);
          // Target landing zone telegraph
          ctx.strokeStyle = col;
          ctx.setLineDash([5, 4]);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(baseTargetX, baseTargetY, radPx, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);

          if (inActive) {
            if (afterCast < flySec) {
              const p = afterCast / flySec;
              const px = baseHeroX + (baseTargetX - baseHeroX) * p;
              const py = baseHeroY - Math.sin(p * Math.PI) * 110;
              ctx.fillStyle = 'rgba(0,0,0,0.45)';
              ctx.beginPath();
              ctx.ellipse(px, baseHeroY, 10, 5, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = col;
              ctx.beginPath();
              ctx.arc(px, py, 9, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.beginPath();
              ctx.arc(baseTargetX, baseTargetY, radPx, 0, Math.PI * 2);
              ctx.fillStyle = `${col}66`;
              ctx.fill();
              ctx.strokeStyle = '#fef08a';
              ctx.lineWidth = 3;
              ctx.stroke();
              dmgPop = ability.damage;
              targetFlash = true;
              statusPop = ability.duration > 0 ? 'LEDakan + POOL DoT' : 'MELEDAK LEWAT TEMBOK';
            }
          }
        } else if (ability.pattern === 'sticky') {
          const travel = 0.45;
          const fuse = Math.max(1.2, ability.delay_detonate ?? 1.5);
          if (inActive) {
            if (afterCast < travel) {
              const p = afterCast / travel;
              const px = baseHeroX + (baseTargetX - baseHeroX) * p;
              ctx.fillStyle = col;
              ctx.beginPath();
              ctx.arc(px, baseHeroY, 8, 0, Math.PI * 2);
              ctx.fill();
            } else if (afterCast < travel + fuse) {
              const fP = (afterCast - travel) / fuse;
              ctx.strokeStyle = '#fb7185';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(baseTargetX, baseTargetY, 26, -Math.PI / 2, -Math.PI / 2 + fP * Math.PI * 2);
              ctx.stroke();
              ctx.fillStyle = col;
              ctx.beginPath();
              ctx.arc(baseTargetX + 12, baseTargetY - 12, 7, 0, Math.PI * 2);
              ctx.fill();
              statusPop = `DETONASI ${(fuse - (afterCast - travel)).toFixed(1)}s`;
            } else {
              ctx.beginPath();
              ctx.arc(baseTargetX, baseTargetY, radPx, 0, Math.PI * 2);
              ctx.fillStyle = `${col}77`;
              ctx.fill();
              ctx.strokeStyle = '#fef08a';
              ctx.lineWidth = 3;
              ctx.stroke();
              dmgPop = ability.damage;
              targetFlash = true;
              statusPop = 'BOOM!';
            }
          }
        } else if (ability.pattern === 'boomerang') {
          if (inActive) {
            const p = actNorm < 0.5 ? actNorm * 2 : 2 - actNorm * 2;
            const bx = baseHeroX + (baseTargetX - baseHeroX + 26) * p;
            ctx.strokeStyle = col;
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(bx, baseHeroY, 15, afterCast * 16, afterCast * 16 + Math.PI * 1.3);
            ctx.stroke();
            if (p > 0.72) {
              dmgPop = ability.damage;
              targetFlash = true;
            }
            statusPop = actNorm < 0.5 ? 'PERGI (HIT 1)' : 'KEMBALI (HIT 2)';
          }
        } else if (ability.pattern === 'charge') {
          if (t < tl.windup) {
            const cp = t / tl.windup;
            ctx.fillStyle = '#18181b';
            ctx.fillRect(baseHeroX - 28, baseHeroY + 34, 56, 7);
            ctx.fillStyle = col;
            ctx.fillRect(baseHeroX - 28, baseHeroY + 34, 56 * cp, 7);
            ctx.beginPath();
            ctx.arc(baseHeroX + 26, baseHeroY, 5 + cp * 9, 0, Math.PI * 2);
            ctx.fillStyle = col;
            ctx.fill();
          } else if (inActive) {
            const p = Math.min(1, actNorm * 2.0);
            const bx = baseHeroX + (baseTargetX - baseHeroX + 10) * p;
            ctx.strokeStyle = `${col}88`;
            ctx.lineWidth = 8;
            ctx.beginPath();
            ctx.moveTo(baseHeroX + 20, baseHeroY);
            ctx.lineTo(bx, baseHeroY);
            ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.beginPath();
            ctx.arc(bx, baseHeroY, 9, 0, Math.PI * 2);
            ctx.fill();
            if (p > 0.75) {
              dmgPop = Math.round(ability.damage * (ability.charge_damage_mult ?? 2));
              targetFlash = true;
              statusPop = 'FULL CHARGE RAIL!';
            }
          }
        } else {
          // Linear / spread / burst / ricochet / piercing
          const count = Math.max(1, ability.count ?? 1);
          const spreadRad = ((ability.spread_deg ?? 0) * Math.PI) / 180;
          if (inActive) {
            for (let i = 0; i < count; i++) {
              const delay = ability.pattern === 'burst' ? i * 0.14 : 0;
              const lp = (afterCast - delay) / 0.72;
              if (lp <= 0 || lp > 1.35) continue;
              const ang =
                ability.pattern === 'burst' || count === 1
                  ? 0
                  : -spreadRad * 0.5 + (spreadRad * i) / Math.max(1, count - 1);
              const px = baseHeroX + Math.cos(ang) * Math.min(1.15, lp) * (baseTargetX - baseHeroX);
              const py = baseHeroY + Math.sin(ang) * Math.min(1.15, lp) * (baseTargetX - baseHeroX);
              ctx.fillStyle = col;
              ctx.beginPath();
              ctx.arc(px, py, 6.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.strokeStyle = '#ffffff';
              ctx.lineWidth = 1;
              ctx.stroke();
              if (lp >= 0.9 && Math.abs(ang) < 0.35) {
                dmgPop = ability.damage;
                targetFlash = true;
                statusPop = ability.status?.kind?.toUpperCase() || (ability.pierce_walls ? 'PIERCE WALL' : '');
              }
            }
            if ((ability.bounces ?? 0) > 0) {
              ctx.strokeStyle = `${col}99`;
              ctx.setLineDash([4, 4]);
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(wallX - 13, baseHeroY - 30);
              ctx.lineTo(wallX - 120, baseHeroY - 96);
              ctx.stroke();
              ctx.setLineDash([]);
              statusPop = 'RICOCHET BOUNCE';
            }
          }
        }
      } else if (ability.type === 'shield') {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(baseHeroX, baseHeroY, 38, -1.05, 1.05);
        ctx.stroke();
        if (inActive) {
          const sp = (afterCast % 1.0);
          const bx = sp < 0.5 ? baseTargetX - (baseTargetX - (baseHeroX + 40)) * (sp * 2) : baseHeroX + 40 + (sp - 0.5) * 180;
          ctx.fillStyle = sp < 0.5 ? '#f43f5e' : '#38bdf8';
          ctx.beginPath();
          ctx.arc(bx, baseHeroY, 6, 0, Math.PI * 2);
          ctx.fill();
          statusPop = ability.reflect_damage_ratio ? 'BLOK + PANTUL 20%' : 'PROYEKTIL DIBLOKIR';
        }
      } else if (ability.type === 'summon') {
        const sx = ability.summon_kind === 'dome' ? baseHeroX : w * 0.5;
        if (ability.summon_kind === 'dome') {
          ctx.beginPath();
          ctx.arc(sx, baseHeroY, Math.min(82, radPx), 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(56,189,248,0.16)';
          ctx.fill();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 3;
          ctx.stroke();
          statusPop = 'KUBAH PELINDUNG';
        } else if (ability.summon_kind === 'ice_wall') {
          ctx.fillStyle = '#67e8f9';
          ctx.fillRect(sx - 10, baseHeroY - 52, 20, 104);
          ctx.strokeStyle = '#cffafe';
          ctx.lineWidth = 2;
          ctx.strokeRect(sx - 10, baseHeroY - 52, 20, 104);
          statusPop = 'DINDING ES PEMBLOKIR';
        } else if (ability.summon_kind === 'mine') {
          ctx.fillStyle = '#f43f5e';
          ctx.beginPath();
          ctx.arc(sx, baseHeroY, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = col;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sx, baseHeroY, 20 + Math.sin(t * 9) * 8, 0, Math.PI * 2);
          ctx.stroke();
          if (inActive && actNorm > 0.55) {
            ctx.beginPath();
            ctx.arc(sx, baseHeroY, 54, 0, Math.PI * 2);
            ctx.fillStyle = `${col}55`;
            ctx.fill();
            dmgPop = ability.damage;
            statusPop = 'RANJAU MELEDAK';
          } else statusPop = 'RANJAU SIAGA';
        } else {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(sx - 15, baseHeroY - 15, 30, 30);
          ctx.strokeStyle = '#fff';
          ctx.strokeRect(sx - 15, baseHeroY - 15, 30, 30);
          if (inActive) {
            const bt = (afterCast * 2.2) % 1;
            ctx.fillStyle = '#fbbf24';
            ctx.beginPath();
            ctx.arc(sx + 18 + bt * (baseTargetX - sx - 18), baseHeroY, 5, 0, Math.PI * 2);
            ctx.fill();
            dmgPop = ability.damage;
            targetFlash = bt > 0.85;
            statusPop = 'TURRET MENEMBAK';
          }
        }
      } else if (ability.type === 'buff') {
        if (inActive) {
          ctx.strokeStyle = col;
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(baseHeroX, baseHeroY, 32 + Math.sin(t * 10) * 6, 0, Math.PI * 2);
          ctx.stroke();
          if (ability.status?.kind === 'scope') {
            ctx.strokeStyle = `${col}88`;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.arc(baseHeroX, baseHeroY, 130, -0.35, 0.35);
            ctx.stroke();
            ctx.setLineDash([]);
          }
          if (ability.lifesteal_ratio) healPop = Math.round(28 * ability.lifesteal_ratio);
          if (ability.heal > 0) healPop = ability.heal;
          statusPop = ability.status?.kind?.toUpperCase() || 'BUFF AKTIF';
        }
      }

      // Draw Target Dummy
      ctx.fillStyle = targetFlash ? '#fef08a' : '#e11d48';
      ctx.beginPath();
      ctx.arc(targetX, targetY, 19, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fecdd3';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#e4e4e7';
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TARGET', targetX, targetY - 26);

      // Draw Hero
      ctx.fillStyle = hero.color;
      ctx.beginPath();
      ctx.arc(heroX, heroY, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#f4f4f5';
      ctx.fillText(hero.name.toUpperCase(), heroX, heroY - 29);

      // Floating numbers
      if (dmgPop > 0) {
        ctx.font = 'bold 16px monospace';
        ctx.fillStyle = '#fbbf24';
        ctx.fillText(`-${dmgPop}${ability.count && ability.count > 1 ? ` x${ability.count}` : ''}`, targetX, targetY - 46 - (afterCast % 0.6) * 16);
      }
      if (healPop > 0) {
        ctx.font = 'bold 15px monospace';
        ctx.fillStyle = '#34d399';
        ctx.fillText(`+${healPop} HP`, heroX, heroY - 46 - (afterCast % 0.6) * 12);
      }
      if (statusPop) {
        ctx.font = 'bold 11px monospace';
        ctx.fillStyle = '#e4e4e7';
        ctx.fillText(statusPop, w * 0.5, 28);
      }

      // Bottom canvas timeline bar
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(16, h - 14, w - 32, 4);
      ctx.fillStyle = col;
      ctx.fillRect(16, h - 14, (w - 32) * (t / tl.total), 4);

      raf = requestAnimationFrame(drawFrame);
    };

    raf = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(raf);
  }, [hero, ability]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/88 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span className="font-semibold" style={{ color: hero.color }}>{hero.name}</span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{slot}</span>
              <span aria-hidden="true">·</span>
              <span>{ability.type}{ability.pattern ? ` / ${ability.pattern}` : ''}</span>
            </div>
            <h2 className="mt-0.5 font-display text-2xl font-bold text-zinc-100">{ability.name}</h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-900 hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Live Step Caption */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-amber-300">{phaseText.label}</span>
          <span className="text-zinc-400">{phaseText.detail}</span>
        </div>

        <canvas
          ref={canvasRef}
          width={640}
          height={295}
          className="mt-2 w-full rounded-lg border border-zinc-800 bg-zinc-950"
        />

        {/* Interactive Scrubber */}
        <input
          type="range"
          min={0}
          max={100}
          step={0.5}
          value={scrubPct}
          onChange={(e) => {
            const pct = Number(e.target.value);
            setScrubPct(pct);
            timeRef.current = (pct / 100) * tlRef.current.total;
          }}
          className="mt-2 w-full accent-amber-500"
          aria-label="Timeline preview skill"
        />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPlaying((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-amber-400"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              onClick={() => {
                timeRef.current = 0;
                setScrubPct(0);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Ulang
            </button>
            <button
              onClick={() => setSlowMo((v) => !v)}
              className={`rounded-lg border px-3 py-1.5 font-mono-tabular text-xs font-semibold ${
                slowMo
                  ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800'
              }`}
            >
              0.45× Lambat
            </button>
          </div>
          <div className="flex flex-wrap gap-3 font-mono-tabular text-xs text-zinc-300">
            <span>Dmg <b className="text-amber-300">{ability.damage}{ability.count && ability.count > 1 ? `×${ability.count}` : ''}</b></span>
            {ability.heal > 0 && <span>Heal <b className="text-emerald-400">{ability.heal}</b></span>}
            <span>Range <b>{ability.range}</b></span>
            {ability.radius > 0 && <span>Radius <b>{ability.radius}</b></span>}
            {ability.cooldown > 0 && <span>CD <b>{ability.cooldown}s</b></span>}
            {ability.ult_cost > 0 && <span>Ult <b className="text-sky-300">{ability.ult_cost}</b></span>}
          </div>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-zinc-400">{ability.description}</p>
      </div>
    </div>
  );
}
