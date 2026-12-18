// Presentation only: world radii and replay/collision coordinates never change.
export function flightCamera(width, height) {
  const portrait = height > width;
  // Fit both horizontal approaches, including the outer lane's object extents.
  // Vertical cropping is intentional; horizontal cropping on phones is not.
  const horizontalFit = Math.max(1, (width - 12) / (2 * 1.05));
  const r = Math.min(portrait ? horizontalFit : width * .48, height * .56);
  const clearance = portrait ? 190 : height < 500 ? 100 : 140;
  return { cx: width / 2, cy: Math.max(height * (portrait ? .58 : .70), clearance + r), r };
}

// The established 900px-high desktop view renders an 84px sprite at r=504.
// Scale down in world units, without a mobile pixel floor. Retain the desktop cap.
export const rocketSize = radius => Math.min(radius / 6, 84);
export const obstacleSize = (radius, size) => radius * size;

// Where a small background sprite appears through the hole's gravitational lens.
// The lens pass (post-fx.mjs) maps every observed point at distance d from the
// centre back to its source at d - einstein²/d; a sprite drawn without the pass
// (the seasonal drifters, which move too fast for the cached background) is
// placed at the inverse of that map instead: the outer image of its source,
// stretched along the ring by the lens's magnification. Writes {x, y, tangential,
// radial, angle} into `out`; tangential and radial are scale factors.
export function lensImage(x, y, cx, cy, einstein, out = {}) {
  const dx = x - cx, dy = y - cy, beta = Math.hypot(dx, dy);
  const root = Math.sqrt(beta * beta + 4 * einstein * einstein);
  const theta = (beta + root) / 2;
  const dirX = beta > 1e-6 ? dx / beta : 1, dirY = beta > 1e-6 ? dy / beta : 0;
  out.x = cx + dirX * theta; out.y = cy + dirY * theta;
  // Tangential stretch theta/beta (capped: a source right behind the hole would
  // become a full ring) and radial squeeze d(theta)/d(beta).
  out.tangential = Math.min(3, beta > 1e-6 ? theta / beta : 3);
  out.radial = .5 * (1 + beta / root);
  out.angle = Math.atan2(dirY, dirX);
  return out;
}
