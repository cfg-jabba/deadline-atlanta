// Skeletal animation for the crew: .dza clips (tools/charsheet/anim.py) played on SKN1 skinned .dzm meshes.
// One Animator per character turns game state into a bone palette for Renderer.pose / instSkin.
//   * locomotion: idle / walk 1.4 / run 6.0 / sprint 9.6 m/s, phase-synced (every cycle starts on the left heel
//     strike) and played at ground speed / keyed stride, so a planted foot moves with the ground: no foot slide.
//   * lower body follows the movement direction, the upper body twists to the aim (spine, chest, neck share it);
//     moving away from the aim runs the cycle backwards (backpedal).
//   * aim / reload: upper-body layer. Recoil (60 ms kick) and the hit flinch (0.25 s) are additive.
//   * dash (scaled to dashT) and death (held) override the whole body. Every switch crossfades over 0.15 s.
// Bone order is rig.py's (both files carry it); frames are local rotations in bind-aligned frames.

const UPPER_BONES = ['chest', 'neck', 'head', 'shoulder.L', 'upper_arm.L', 'forearm.L', 'hand.L', 'shoulder.R', 'upper_arm.R', 'forearm.R', 'hand.R'];
const FADE = 0.15;

export async function loadDZA(url) {
  const buf = await (await fetch(url)).arrayBuffer(), dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x31415A44) throw new Error('bad dza ' + url);
  const nb = dv.getUint32(4, true), nc = dv.getUint32(8, true), clips = {};
  let off = 12;
  for (let c = 0; c < nc; c++) {
    let name = ''; for (let k = 0; k < 16; k++) { const ch = dv.getUint8(off + k); if (ch) name += String.fromCharCode(ch); }
    const dur = dv.getFloat32(off + 16, true), fps = dv.getFloat32(off + 20, true), n = dv.getUint32(off + 24, true), flags = dv.getUint32(off + 28, true);
    const speed = dv.getFloat32(off + 32, true), stride = dv.getFloat32(off + 36, true); off += 40;
    const q = new Float32Array(n * nb * 4), o = new Float32Array(n * 3);
    for (let f = 0; f < n; f++) {
      for (let b = 0; b < nb; b++) {
        let x = dv.getInt16(off, true) / 32767, y = dv.getInt16(off + 2, true) / 32767, z = dv.getInt16(off + 4, true) / 32767, w = dv.getInt16(off + 6, true) / 32767;
        const l = Math.hypot(x, y, z, w) || 1, i = (f * nb + b) * 4; q[i] = x / l; q[i + 1] = y / l; q[i + 2] = z / l; q[i + 3] = w / l; off += 8;
      }
      o[f * 3] = dv.getInt16(off, true) / 1000; o[f * 3 + 1] = dv.getInt16(off + 2, true) / 1000; o[f * 3 + 2] = dv.getInt16(off + 4, true) / 1000; off += 8;
    }
    clips[name] = { name, dur, fps, n, loop: !!(flags & 1), upper: !!(flags & 2), speed, stride, q, o, nb };
  }
  return { nb, clips };
}

// ---------------------------------------------------------------- quaternion helpers (x, y, z, w)
function nlerpInto(out, oi, a, ai, b, bi, t) {      // out = normalize(a + (b - a) t), shortest arc
  const s = a[ai] * b[bi] + a[ai + 1] * b[bi + 1] + a[ai + 2] * b[bi + 2] + a[ai + 3] * b[bi + 3] < 0 ? -1 : 1;
  const x = a[ai] + (s * b[bi] - a[ai]) * t, y = a[ai + 1] + (s * b[bi + 1] - a[ai + 1]) * t, z = a[ai + 2] + (s * b[bi + 2] - a[ai + 2]) * t, w = a[ai + 3] + (s * b[bi + 3] - a[ai + 3]) * t;
  const l = Math.hypot(x, y, z, w) || 1; out[oi] = x / l; out[oi + 1] = y / l; out[oi + 2] = z / l; out[oi + 3] = w / l;
}
function preRot(q, i, ax, ay, az, ang) {            // q = r(axis, ang) * q   (rotation in the parent frame)
  if (!ang) return;
  const h = ang * 0.5, s = Math.sin(h), rx = ax * s, ry = ay * s, rz = az * s, rw = Math.cos(h);
  const x = q[i], y = q[i + 1], z = q[i + 2], w = q[i + 3];
  q[i] = rw * x + rx * w + ry * z - rz * y; q[i + 1] = rw * y - rx * z + ry * w + rz * x;
  q[i + 2] = rw * z + rx * y - ry * x + rz * w; q[i + 3] = rw * w - rx * x - ry * y - rz * z;
}
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };

// ---------------------------------------------------------------- one character's rig + clip set
export class Rig {
  constructor(skin, anim) {
    this.nb = skin.bones.length; this.bones = skin.bones; this.clips = anim.clips;
    this.idx = Object.fromEntries(skin.bones.map((b, i) => [b.name, i]));
    this.upper = new Uint8Array(this.nb); for (const n of UPPER_BONES) if (n in this.idx) this.upper[this.idx[n]] = 1;
    this.head = new Float32Array(this.nb * 3); skin.bones.forEach((b, i) => this.head.set(b.head, i * 3));
    this.parent = Int32Array.from(skin.bones.map((b) => b.parent));
  }
}

// sample a clip at time t (seconds; loops wrap, one-shots clamp) into q (nb*4) and o (3)
function sample(c, t, q, o) {
  let f = t * c.fps, n = c.n, f0, f1, u;
  if (c.loop) { f = ((f % n) + n) % n; f0 = Math.floor(f); f1 = (f0 + 1) % n; u = f - f0; }
  else { f = clamp(f, 0, n - 1); f0 = Math.floor(f); f1 = Math.min(n - 1, f0 + 1); u = f - f0; }
  const nb = c.nb;
  for (let b = 0; b < nb; b++) nlerpInto(q, b * 4, c.q, (f0 * nb + b) * 4, c.q, (f1 * nb + b) * 4, u);
  for (let k = 0; k < 3; k++) o[k] = c.o[f0 * 3 + k] + (c.o[f1 * 3 + k] - c.o[f0 * 3 + k]) * u;
}

export class Animator {
  constructor(rig, mode = 'game') {
    this.rig = rig; const nb = rig.nb;
    this.q = new Float32Array(nb * 4); this.o = new Float32Array(3);
    this.tq = new Float32Array(nb * 4); this.to = new Float32Array(3);       // scratch
    this.uq = new Float32Array(nb * 4); this.uo = new Float32Array(3);
    this.fq = new Float32Array(nb * 4); this.fo = new Float32Array(3);       // frozen pose for crossfades
    this.pal = new Float32Array(nb * 12);
    this.Rg = new Float32Array(nb * 9); this.pg = new Float32Array(nb * 3);
    this.mode = mode; this.phase = 0; this.idleT = Math.random() * 2.4; this.bodyYaw = 0; this.dir = 1;
    this.state = 'loco'; this.stateT = 0; this.fadeT = 0; this.fadeDur = 0;
    this.aimW = 0; this.reloadT = -1; this.reloadDur = 1.2; this.recoilT = 9; this.hitT = 9; this.dashDur = 0.32; this.t = 0;
  }
  _freeze() { this.fq.set(this.q); this.fo.set(this.o); this.fadeT = 0; this.fadeDur = FADE; }
  _set(state, fade = FADE) { if (this.state === state) return; this._freeze(); this.fadeDur = fade; this.state = state; this.stateT = 0; }

  // s: {x, z, aim (yaw), dt, aiming, shot, reloadDur (>0 starts a reload), dashDur (>0 starts a dash), hit, dead, select,
  //     scale (the instance scale the body is drawn at: its stride grows with it, so the feet still keep to the ground)}
  update(s) {
    this.scale = s.scale || 1;
    const dt = Math.min(0.1, Math.max(0, s.dt)), R = this.rig, C = R.clips;
    this.t += dt; this.stateT += dt; this.fadeT += dt;
    // ground velocity from the positions the game moved us to
    let vx = 0, vz = 0;
    if (this.px !== undefined && dt > 0) { vx = (s.x - this.px) / dt; vz = (s.z - this.pz) / dt; if (Math.hypot(vx, vz) > 45) vx = vz = 0; }   // dashes run 30 m/s; more is a teleport
    this.dist = Math.hypot(vx, vz) * dt;          // the ground actually covered this frame: it drives the cycle phase
    this.px = s.x; this.pz = s.z;
    const k = 1 - Math.exp(-dt * 30);         // 33 ms: the game moves at exact speeds, this only rounds off frame noise
    this.vx = (this.vx || 0) + (vx - (this.vx || 0)) * k; this.vz = (this.vz || 0) + (vz - (this.vz || 0)) * k;
    const speed = Math.hypot(this.vx, this.vz);
    // state machine
    if (s.dead) this._set('death', 0.12);
    else if (s.dashDur > 0) { this.dashDur = s.dashDur; this._set('dash', 0.05); this.stateT = 0; }
    else if (this.state === 'dash' && this.stateT >= this.dashDur) this._set('loco');
    else if (this.state === 'death') this._set('loco');
    if (s.select && this.state === 'loco') this._set('select'); else if (!s.select && this.state === 'select') this._set('loco');
    // facing: the lower body turns to the movement; backwards movement keeps facing the aim and backpedals
    const aim = s.aim ?? this.bodyYaw;
    if (this.state === 'loco' && speed > 0.4) {
      const mv = Math.atan2(this.vz, this.vx), rel = Math.abs(angDiff(aim, mv));
      const back = rel > 1.95;
      this.dir = back ? -1 : 1;
      const want = back ? mv + Math.PI : mv;
      this.bodyYaw += angDiff(this.bodyYaw, want) * Math.min(1, dt * 12);
    } else if (this.state === 'dash' && speed > 0.4) { this.dir = 1; this.bodyYaw += angDiff(this.bodyYaw, Math.atan2(this.vz, this.vx)) * Math.min(1, dt * 30); }
    else if (this.state !== 'death') { this.dir = 1; this.bodyYaw += angDiff(this.bodyYaw, aim) * Math.min(1, dt * 6); }
    // ---- base pose
    if (this.state === 'death') sample(C.death, this.stateT, this.q, this.o);
    else if (this.state === 'dash') sample(C.dash, this.stateT * (C.dash.dur / Math.max(0.05, this.dashDur)), this.q, this.o);
    else if (this.state === 'select') { this.idleT += dt; sample(C.select || C.idle, this.idleT, this.q, this.o); }
    else this._loco(speed, dt);
    if (this.fadeT < this.fadeDur) {          // crossfade from the frozen pose
      const u = smooth(this.fadeT / this.fadeDur);
      for (let b = 0; b < R.nb; b++) nlerpInto(this.q, b * 4, this.fq, b * 4, this.q, b * 4, u);
      for (let i = 0; i < 3; i++) this.o[i] = this.fo[i] + (this.o[i] - this.fo[i]) * u;
    }
    // ---- upper body: aim / reload layer (not while dashing or dead)
    const busy = this.state === 'death' || this.state === 'dash';
    if (s.reloadDur > 0) { this.reloadT = 0; this.reloadDur = s.reloadDur; }
    const reloading = this.reloadT >= 0 && this.reloadT < this.reloadDur;
    if (reloading) this.reloadT += dt; else this.reloadT = -1;
    const wantAim = !busy && (s.aiming || reloading) ? 1 : 0;
    this.aimW += clamp(wantAim - this.aimW, -dt / FADE, dt / FADE);
    if (this.aimW > 0.001 && C.aim) {
      sample(C.aim, this.t, this.uq, this.uo);
      if (reloading && C.reload) {
        sample(C.reload, this.reloadT * (C.reload.dur / this.reloadDur), this.tq, this.to);
        const e = smooth(Math.min(this.reloadT, this.reloadDur - this.reloadT) / FADE);
        for (let b = 0; b < R.nb; b++) if (R.upper[b]) nlerpInto(this.uq, b * 4, this.uq, b * 4, this.tq, b * 4, e);
      }
      const w = smooth(this.aimW);
      for (let b = 0; b < R.nb; b++) if (R.upper[b]) nlerpInto(this.q, b * 4, this.q, b * 4, this.uq, b * 4, w);
    }
    // ---- twist the upper body to the aim (spine 30%, chest 45%, neck 25%), engine yaw -> -angle about +Y
    if (!busy) {
      const tw = clamp(angDiff(this.bodyYaw, aim), -2.0, 2.0), I = R.idx;
      if (I.spine !== undefined) preRot(this.q, I.spine * 4, 0, 1, 0, -tw * 0.3);
      if (I.chest !== undefined) preRot(this.q, I.chest * 4, 0, 1, 0, -tw * 0.45);
      if (I.neck !== undefined) preRot(this.q, I.neck * 4, 0, 1, 0, -tw * 0.25);
    }
    // ---- additive: recoil (60 ms kick, 140 ms settle) and the hit flinch (0.25 s). +Z (the rider's right) is the
    // pitch axis: a positive angle tips the top backwards.
    if (s.shot) this.recoilT = 0;
    if (s.hit) this.hitT = 0;
    this.recoilT += dt; this.hitT += dt;
    const I = R.idx;
    if (this.recoilT < 0.2 && !busy) {
      const e = this.recoilT < 0.06 ? smooth(this.recoilT / 0.06) : 1 - smooth((this.recoilT - 0.06) / 0.14);
      preRot(this.q, I.chest * 4, 0, 0, 1, 0.07 * e);
      for (const sd of ['L', 'R']) { const ua = I['upper_arm.' + sd], fa = I['forearm.' + sd]; if (ua !== undefined) preRot(this.q, ua * 4, 0, 0, 1, 0.1 * e); if (fa !== undefined) preRot(this.q, fa * 4, 0, 0, 1, 0.12 * e); }
    }
    if (this.hitT < 0.25 && this.state !== 'death') {
      const e = this.hitT < 0.05 ? smooth(this.hitT / 0.05) : 1 - smooth((this.hitT - 0.05) / 0.2);
      preRot(this.q, I.spine * 4, 0, 0, 1, 0.06 * e); preRot(this.q, I.chest * 4, 0, 0, 1, 0.12 * e); preRot(this.q, I.neck * 4, 0, 0, 1, 0.16 * e);
      preRot(this.q, I.chest * 4, 1, 0, 0, 0.05 * e);
    }
    return this.palette();
  }

  _loco(speed, dt) {
    const C = this.rig.clips, cyc = [C.walk, C.jog, C.run, C.sprint].filter(Boolean);
    // pick the two keyed cycles around the speed. The phase advances by the distance really covered over the blended
    // stride, so a planted foot keeps pace with the ground whatever the frame time does.
    let a = cyc[0], b = cyc[0], w = 0;
    for (let i = 0; i < cyc.length; i++) {
      if (speed >= cyc[i].speed) { a = cyc[i]; b = cyc[Math.min(i + 1, cyc.length - 1)]; w = b === a ? 0 : clamp((speed - a.speed) / (b.speed - a.speed), 0, 1); }
    }
    const stride = a.stride + (b.stride - a.stride) * w;
    this.phase = (this.phase + this.dir * this.dist / Math.max(0.1, stride * this.scale) + 1) % 1;
    const idleW = 1 - smooth((speed - 0.15) / 0.9);
    sample(a, this.phase * a.dur, this.q, this.o);
    if (w > 0.001) { sample(b, this.phase * b.dur, this.tq, this.to); this._mix(this.tq, this.to, w); }
    if (idleW > 0.001) {
      this.idleT += dt; sample(C.idle, this.idleT, this.tq, this.to); this._mix(this.tq, this.to, idleW);
    } else this.idleT = 0;
  }
  _mix(q2, o2, w) {
    for (let b = 0; b < this.rig.nb; b++) nlerpInto(this.q, b * 4, this.q, b * 4, q2, b * 4, w);
    for (let i = 0; i < 3; i++) this.o[i] += (o2[i] - this.o[i]) * w;
  }

  // FK -> palette: per bone the 3x4 rows of x' = Rg (x - head) + posed head
  palette() {
    const R = this.rig, q = this.q, H = R.head, P = R.parent, Rg = this.Rg, pg = this.pg, out = this.pal;
    for (let b = 0; b < R.nb; b++) {
      const i = b * 4, x = q[i], y = q[i + 1], z = q[i + 2], w = q[i + 3];
      const l00 = 1 - 2 * (y * y + z * z), l01 = 2 * (x * y - z * w), l02 = 2 * (x * z + y * w);
      const l10 = 2 * (x * y + z * w), l11 = 1 - 2 * (x * x + z * z), l12 = 2 * (y * z - x * w);
      const l20 = 2 * (x * z - y * w), l21 = 2 * (y * z + x * w), l22 = 1 - 2 * (x * x + y * y);
      const p = P[b], g = b * 9, h = b * 3;
      if (p < 0) {
        Rg[g] = l00; Rg[g + 1] = l01; Rg[g + 2] = l02; Rg[g + 3] = l10; Rg[g + 4] = l11; Rg[g + 5] = l12; Rg[g + 6] = l20; Rg[g + 7] = l21; Rg[g + 8] = l22;
        pg[h] = H[h] + this.o[0]; pg[h + 1] = H[h + 1] + this.o[1]; pg[h + 2] = H[h + 2] + this.o[2];
      } else {
        const pr = p * 9, ph = p * 3;
        for (let r = 0; r < 3; r++) {
          const a0 = Rg[pr + r * 3], a1 = Rg[pr + r * 3 + 1], a2 = Rg[pr + r * 3 + 2];
          Rg[g + r * 3] = a0 * l00 + a1 * l10 + a2 * l20; Rg[g + r * 3 + 1] = a0 * l01 + a1 * l11 + a2 * l21; Rg[g + r * 3 + 2] = a0 * l02 + a1 * l12 + a2 * l22;
          pg[h + r] = pg[ph + r] + a0 * (H[h] - H[ph]) + a1 * (H[h + 1] - H[ph + 1]) + a2 * (H[h + 2] - H[ph + 2]);
        }
      }
      const o = b * 12;
      for (let r = 0; r < 3; r++) {
        const r0 = Rg[g + r * 3], r1 = Rg[g + r * 3 + 1], r2 = Rg[g + r * 3 + 2];
        out[o + r * 4] = r0; out[o + r * 4 + 1] = r1; out[o + r * 4 + 2] = r2;
        out[o + r * 4 + 3] = pg[h + r] - (r0 * H[h] + r1 * H[h + 1] + r2 * H[h + 2]);
      }
    }
    return out;
  }
}
