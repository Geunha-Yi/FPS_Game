export type Vec3 = { x: number; y: number; z: number };

export function vec3Length(v: Vec3): number {
  return Math.hypot(v.x, v.y, v.z);
}

export function vec3Normalize(v: Vec3): Vec3 {
  const l = vec3Length(v);
  if (l < 1e-8) return { x: 0, y: 0, z: 0 };
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

export function vec3Add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function vec3Scale(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function vec3Dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/** Ray vs vertical capsule (player hitbox). */
export function rayCapsuleHit(
  origin: Vec3,
  dir: Vec3,
  capBottom: Vec3,
  capRadius: number,
  capHeight: number
): number | null {
  const topY = capBottom.y + capHeight;
  let tMin = Number.POSITIVE_INFINITY;

  // Infinite cylinder side (XZ), Y between capBottom.y and topY
  const ox = origin.x;
  const oz = origin.z;
  const dx = dir.x;
  const dz = dir.z;
  const cx = capBottom.x;
  const cz = capBottom.z;
  const a = dx * dx + dz * dz;
  if (a > 1e-8) {
    const fx = ox - cx;
    const fz = oz - cz;
    const b = 2 * (fx * dx + fz * dz);
    const c = fx * fx + fz * fz - capRadius * capRadius;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const t1 = (-b - sqrtD) / (2 * a);
      const t2 = (-b + sqrtD) / (2 * a);
      for (const t of [t1, t2]) {
        if (t < 0) continue;
        const y = origin.y + t * dir.y;
        if (y >= capBottom.y && y <= topY) {
          if (t < tMin) tMin = t;
        }
      }
    }
  }

  // Bottom sphere
  const sb = sphereHit(origin, dir, { x: capBottom.x, y: capBottom.y + capRadius, z: capBottom.z }, capRadius);
  if (sb !== null && sb < tMin) tMin = sb;

  // Top sphere
  const st = sphereHit(
    origin,
    dir,
    { x: capBottom.x, y: topY - capRadius, z: capBottom.z },
    capRadius
  );
  if (st !== null && st < tMin) tMin = st;

  return tMin === Number.POSITIVE_INFINITY ? null : tMin;
}

function sphereHit(origin: Vec3, dir: Vec3, center: Vec3, r: number): number | null {
  const oc = { x: origin.x - center.x, y: origin.y - center.y, z: origin.z - center.z };
  const b = vec3Dot(oc, dir);
  const c = vec3Dot(oc, oc) - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sqrtD = Math.sqrt(disc);
  const t1 = -b - sqrtD;
  const t2 = -b + sqrtD;
  const t = t1 >= 0 ? t1 : t2 >= 0 ? t2 : null;
  return t !== null && t >= 0 ? t : null;
}

export function horizontalDistance2D(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
