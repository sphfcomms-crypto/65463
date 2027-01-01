import { Vec3Tuple } from '../data/tracks';

export interface SplineSample {
  s: number;
  t: number;
  position: Vec3Tuple;
  tangent: Vec3Tuple;
  right: Vec3Tuple;
  up: Vec3Tuple;
  curvature: number;
  bankAngle: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function catmullRomScalar(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function normalize3(v: Vec3Tuple): Vec3Tuple {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross3(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export class TrackSpline {
  readonly samples: SplineSample[] = [];
  readonly totalLength: number;
  readonly roadWidth: number;
  private readonly minimapCumLengths: number[] = [];
  private readonly minimapTotalLen: number = 1;

  constructor(
    controlPoints: (Vec3Tuple & { heading?: number })[],
    roadWidth: number,
    private readonly minimapPoints: Array<[number, number]> = [],
    subdivisions = 680
  ) {
    this.roadWidth = roadWidth;
    const rawPts: Vec3Tuple[] = [];
    const n = controlPoints.length;

    const sampled = controlPoints[0]?.heading !== undefined;
    if (sampled) rawPts.push(...controlPoints);
    for (let i = 0; !sampled && i <= subdivisions; i++) {
      const u = (i / subdivisions) * (n - 1);
      const seg = Math.min(n - 2, Math.floor(u));
      const localT = u - seg;

      const p0 = controlPoints[Math.max(0, seg - 1)];
      const p1 = controlPoints[seg];
      const p2 = controlPoints[Math.min(n - 1, seg + 1)];
      const p3 = controlPoints[Math.min(n - 1, seg + 2)];

      rawPts.push({
        x: catmullRomScalar(p0.x, p1.x, p2.x, p3.x, localT),
        y: catmullRomScalar(p0.y, p1.y, p2.y, p3.y, localT),
        z: catmullRomScalar(p0.z, p1.z, p2.z, p3.z, localT),
      });
    }

    let accum = 0;
    const worldUp: Vec3Tuple = { x: 0, y: 1, z: 0 };

    for (let i = 0; i < rawPts.length; i++) {
      if (sampled) accum = i;
      else if (i > 0) {
        accum += Math.hypot(
          rawPts[i].x - rawPts[i - 1].x,
          rawPts[i].y - rawPts[i - 1].y,
          rawPts[i].z - rawPts[i - 1].z
        );
      }
      const prev = rawPts[Math.max(0, i - 1)];
      const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
      const tangent = normalize3({
        x: next.x - prev.x,
        y: next.y - prev.y,
        z: next.z - prev.z,
      });

      if (sampled) {
        const heading = controlPoints[i].heading!;
        const horizontal = Math.sqrt(1 - tangent.y * tangent.y);
        tangent.x = Math.sin(heading) * horizontal;
        tangent.z = -Math.cos(heading) * horizontal;
      }
      const prev2 = rawPts[Math.max(0, i - 4)];
      const next2 = rawPts[Math.min(rawPts.length - 1, i + 4)];
      const tBefore = normalize3({
        x: rawPts[i].x - prev2.x,
        y: 0,
        z: rawPts[i].z - prev2.z,
      });
      const tAfter = normalize3({
        x: next2.x - rawPts[i].x,
        y: 0,
        z: next2.z - rawPts[i].z,
      });
      const signedTurn = tBefore.x * tAfter.z - tBefore.z * tAfter.x;
      const ds = Math.max(1, Math.hypot(next2.x - prev2.x, next2.z - prev2.z));
      const curvature = signedTurn / (ds * (sampled ? 0.5 : 0.25));
      const bankAngle = sampled ? 0 : Math.max(-0.14, Math.min(0.14, curvature * 2.4));

      const rightFlat = normalize3(cross3(tangent, worldUp));
      const cosB = Math.cos(bankAngle);
      const sinB = Math.sin(bankAngle);
      const right: Vec3Tuple = {
        x: rightFlat.x * cosB,
        y: sinB,
        z: rightFlat.z * cosB,
      };
      const up = normalize3(cross3(right, tangent));

      this.samples.push({
        s: accum,
        t: 0,
        position: rawPts[i],
        tangent,
        right,
        up,
        curvature,
        bankAngle,
      });
    }

    this.totalLength = Math.max(1, accum);
    for (const smp of this.samples) {
      smp.t = smp.s / this.totalLength;
    }

    if (this.minimapPoints.length > 0) {
      let mmAccum = 0;
      this.minimapCumLengths.push(0);
      for (let i = 1; i < this.minimapPoints.length; i++) {
        mmAccum += sampled
          ? 1
          : Math.hypot(
              this.minimapPoints[i][0] - this.minimapPoints[i - 1][0],
              this.minimapPoints[i][1] - this.minimapPoints[i - 1][1]
            );
        this.minimapCumLengths.push(mmAccum);
      }
      this.minimapTotalLen = Math.max(1, mmAccum);
    }
  }

  sampleAtDistance(s: number): SplineSample {
    const clamped = Math.max(0, Math.min(this.totalLength, s));
    let lo = 0;
    let hi = this.samples.length - 1;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (this.samples[mid].s <= clamped) lo = mid;
      else hi = mid;
    }
    const a = this.samples[lo];
    const b = this.samples[hi];
    const span = Math.max(1e-5, b.s - a.s);
    const f = (clamped - a.s) / span;

    return {
      s: clamped,
      t: clamped / this.totalLength,
      position: {
        x: lerp(a.position.x, b.position.x, f),
        y: lerp(a.position.y, b.position.y, f),
        z: lerp(a.position.z, b.position.z, f),
      },
      tangent: normalize3({
        x: lerp(a.tangent.x, b.tangent.x, f),
        y: lerp(a.tangent.y, b.tangent.y, f),
        z: lerp(a.tangent.z, b.tangent.z, f),
      }),
      right: normalize3({
        x: lerp(a.right.x, b.right.x, f),
        y: lerp(a.right.y, b.right.y, f),
        z: lerp(a.right.z, b.right.z, f),
      }),
      up: normalize3({
        x: lerp(a.up.x, b.up.x, f),
        y: lerp(a.up.y, b.up.y, f),
        z: lerp(a.up.z, b.up.z, f),
      }),
      curvature: lerp(a.curvature, b.curvature, f),
      bankAngle: lerp(a.bankAngle, b.bankAngle, f),
    };
  }

  projectWorldPoint(
    pos: Vec3Tuple,
    hintS?: number
  ): { sample: SplineSample; lateralOffset: number } {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    let startIdx = 0;
    let endIdx = this.samples.length - 1;
    if (hintS !== undefined) {
      const approxIdx = Math.floor((hintS / this.totalLength) * (this.samples.length - 1));
      startIdx = Math.max(0, approxIdx - 50);
      endIdx = Math.min(this.samples.length - 1, approxIdx + 50);
    }

    for (let i = startIdx; i <= endIdx; i++) {
      const p = this.samples[i].position;
      const dx = pos.x - p.x;
      const dz = pos.z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }

    // Use the nearest point on either adjoining segment. Snapping to a vertex
    // stalls a scraping car whenever it travels less than half a metre per tick.
    let sample = this.samples[bestIdx];
    for (const i of [bestIdx - 1, bestIdx]) {
      if (i < 0 || i + 1 >= this.samples.length) continue;
      const a = this.samples[i],
        b = this.samples[i + 1];
      const vx = b.position.x - a.position.x,
        vz = b.position.z - a.position.z;
      const px = pos.x - a.position.x,
        pz = pos.z - a.position.z;
      const along = Math.min(
        1,
        Math.max(0, (px * vx + pz * vz) / Math.max(1e-8, vx * vx + vz * vz))
      );
      const d2 = (px - vx * along) ** 2 + (pz - vz * along) ** 2;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        sample = this.sampleAtDistance(lerp(a.s, b.s, along));
      }
    }
    const dx = pos.x - sample.position.x;
    const dy = pos.y - sample.position.y;
    const dz = pos.z - sample.position.z;
    const lateralOffset = dx * sample.right.x + dy * sample.right.y + dz * sample.right.z;
    return { sample, lateralOffset };
  }

  sampleMinimapProgress(progressRatio: number): { x: number; y: number; angleDeg: number } {
    if (this.minimapPoints.length < 2) {
      return { x: 120, y: 100, angleDeg: 0 };
    }
    const target = Math.max(0, Math.min(1, progressRatio)) * this.minimapTotalLen;
    let idx = 0;
    while (idx < this.minimapCumLengths.length - 2 && this.minimapCumLengths[idx + 1] < target) {
      idx++;
    }
    const d0 = this.minimapCumLengths[idx];
    const d1 = this.minimapCumLengths[idx + 1];
    const f = (target - d0) / Math.max(1e-4, d1 - d0);
    const p0 = this.minimapPoints[idx];
    const p1 = this.minimapPoints[idx + 1];
    const x = lerp(p0[0], p1[0], f);
    const y = lerp(p0[1], p1[1], f);
    const angleDeg = (Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * 180) / Math.PI;
    return { x, y, angleDeg };
  }
}
