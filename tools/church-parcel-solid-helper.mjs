// Pure geometric clearance check for a circular parcel footprint against oriented ChurchSite solids.
export function pointClearOfSolids(x, z, radius, solids) {
  for (const s of solids) {
    const dx = x - s.x, dz = z - s.z;
    const sin = Math.sin(s.heading), cos = Math.cos(s.heading);
    // Solid forward (+half) is along (sin, -cos); side (+halfWidth) is along (cos, sin).
    const along = dx * sin - dz * cos;
    const across = dx * cos + dz * sin;
    const ox = Math.max(0, Math.abs(along) - s.half);
    const oz = Math.max(0, Math.abs(across) - s.halfWidth);
    if (Math.hypot(ox, oz) < radius) return false;
  }
  return true;
}
