import sharp from "sharp";
const side = 128;
import {
  register,
  possibleReplay,
  geometryIssue,
  type Registration,
} from "./registration";
// Compare coarse scene structure separately from the model's interpretation of the defect.
async function describe(path: string) {
  const rgb = await sharp(path)
    .rotate()
    .resize(side, side, { fit: "fill" })
    .removeAlpha()
    .toColourspace("srgb")
    .raw()
    .toBuffer();
  const gray = Float32Array.from(
    { length: side * side },
    (_, i) =>
      0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2],
  );
  const edges: number[] = [];
  let x = 0,
    y = 0,
    weight = 0;
  for (let i = side + 1; i < gray.length - side - 1; i++) {
    if (i % side < 2 || i % side >= side - 2) continue;
    const dx = gray[i + 1] - gray[i - 1],
      dy = gray[i + side] - gray[i - side];
    const mag = Math.hypot(dx, dy);
    if (mag < 42) continue;
    edges.push(i);
    x += (dx * dx - dy * dy) / mag;
    y += (2 * dx * dy) / mag;
    weight += mag;
  }
  // Screen for a broad yellow feature (e.g. road paint), not isolated pixels.
  // Compare outer quarters for a rough verge switching sides of a smooth lane.
  const columns = new Set<number>();
  let left = 0,
    right = 0;
  for (let i = side; i < gray.length - side; i++) {
    const col = i % side;
    const r = rgb[i * 3],
      g = rgb[i * 3 + 1],
      b = rgb[i * 3 + 2];
    if (r > 135 && g > 120 && Math.abs(r - g) < 45 && Math.min(r, g) - b > 35)
      columns.add(col);
    if (!col || col === side - 1) continue;
    const detail = Math.min(
      50,
      Math.abs(
        gray[i - 1] +
          gray[i + 1] +
          gray[i - side] +
          gray[i + side] -
          4 * gray[i],
      ),
    );
    if (col < side / 4) left += detail;
    if (col >= (3 * side) / 4) right += detail;
  }
  return {
    balance: (left - right) / (left + right || 1),
    yellowSpan: columns.size / side,
    rgb,
    edges,
    axis: Math.atan2(y, x) / 2,
    strength: Math.hypot(x, y) / (weight || 1),
  };
}
type Scene = Awaited<ReturnType<typeof describe>>;
function compareScenes(a: Scene, b: Scene) {
  const degrees =
    (Math.acos(Math.min(1, Math.abs(Math.cos(a.axis - b.axis)))) * 180) /
    Math.PI;
  if (Math.min(a.edges.length, b.edges.length) < side)
    return "Too few clear edges to match the scene.";
  if (a.rgb.equals(b.rgb))
    return "The same image cannot establish the current condition. Request a new photo.";
  if (
    a.balance * b.balance < 0 &&
    Math.min(Math.abs(a.balance), Math.abs(b.balance)) > 0.12
  )
    return "Surface detail switches sides. Check for a reversed viewpoint and request the original camera direction.";
  if (
    Math.max(a.yellowSpan, b.yellowSpan) > 0.25 &&
    Math.min(a.yellowSpan, b.yellowSpan) < 0.05
  )
    return "A broad yellow feature is missing from one view. Check road markings and framing before confirming the site.";
  if (Math.min(a.strength, b.strength) > 0.21 && degrees > 32)
    return (
      "Dominant scene orientation changed by about " +
      Math.round(degrees) +
      " degrees. Retake from the original viewpoint."
    );
  // Search small translations. Count support for edges in both directions, allowing slight camera movement.
  const mask = new Uint8Array(side * side);
  for (const i of b.edges)
    for (let y = -1; y <= 1; y++)
      for (let x = -1; x <= 1; x++) mask[i + y * side + x] = 1;
  let best = -1,
    shift = 0;
  for (let dy = -6; dy <= 6; dy++)
    for (let dx = -6; dx <= 6; dx++) {
      const offset = dy * side + dx;
      let hits = 0;
      for (const i of a.edges) {
        const x = (i % side) + dx;
        if (x >= 0 && x < side) hits += mask[i + offset] || 0;
      }
      const score = hits / a.edges.length - 0.002 * Math.hypot(dx, dy);
      if (score > best) {
        best = score;
        shift = offset;
      }
    }
  if (best < 0.32)
    return "Scene outlines do not align reliably. Match the original framing and fixed landmarks.";
  // A contiguous hue reversal on a distinct object can indicate a conflicting landmark.
  // Normalize chroma to avoid treating changes in exposure alone as a location change.
  const conflicts = new Uint8Array(side * side);
  for (let i = 0; i < conflicts.length; i++) {
    const k = i * 3,
      j = (i + shift) * 3;
    const u = a.rgb[k] - a.rgb[k + 1],
      v = a.rgb[k + 2] - a.rgb[k + 1];
    const s = b.rgb[j] - b.rgb[j + 1],
      t = b.rgb[j + 2] - b.rgb[j + 1];
    const m = Math.hypot(u, v),
      n = Math.hypot(s, t);
    if (m > 55 && n > 55 && (u * s + v * t) / (m * n) < -0.35) conflicts[i] = 1;
  }
  for (let i = 0; i < conflicts.length; i++) {
    if (!conflicts[i]) continue;
    const pending = [i];
    conflicts[i] = 0;
    let count = 0;
    while (pending.length) {
      const p = pending.pop()!;
      count++;
      for (const q of [p - 1, p + 1, p - side, p + side])
        if (conflicts[q] && Math.abs((q % side) - (p % side)) <= 1) {
          conflicts[q] = 0;
          pending.push(q);
        }
    }
    if (count >= side * side * 0.003)
      return "A prominent color feature conflicts between aligned views. Confirm the site using fixed landmarks.";
  }
  return null;
}
export async function alignment(before: string[], after: string[]) {
  return (await inspectViews(before, after)).issue;
}
// In closely aligned views check whether part of a dark depression has
// brightened while the rest remains. Shadows can also cause this signal.
function residual(a: Scene, b: Scene) {
  const levels = Array.from(a.rgb.filter((_, i) => i % 3 === 1)).sort(
    (x, y) => x - y,
  );
  const cutoff = levels[Math.floor(levels.length * 0.04)] - 25;
  const seen = new Uint8Array(side * side);
  let differences = 0;
  for (let i = 0; i < seen.length; i++) {
    if (Math.abs(a.rgb[3 * i + 1] - b.rgb[3 * i + 1]) > 25) differences++;
    seen[i] = Number(a.rgb[3 * i + 1] < cutoff);
  }
  if (differences > seen.length * 0.08) return false;
  for (let i = 0; i < seen.length; i++) {
    if (!seen[i]) continue;
    const queue = [i];
    seen[i] = 0;
    let area = 0,
      left = 0,
      filled = 0;
    while (queue.length) {
      const p = queue.pop()!;
      area++;
      if (b.rgb[p * 3 + 1] < cutoff) left++;
      else if (b.rgb[p * 3 + 1] - a.rgb[p * 3 + 1] > 18) filled++;
      for (const q of [p - 1, p + 1, p - side, p + side])
        if (seen[q] && Math.abs((q % side) - (p % side)) <= 1) {
          seen[q] = 0;
          queue.push(q);
        }
    }
    if (area > 50 && left / area > 0.2 && filled / area > 0.2) return true;
  }
  return false;
}
export async function inspectViews(
  before: string[],
  after: string[],
  cached?: Registration[][] | null,
  masked?: [string[], string[]],
) {
  if (!before.length || !after.length)
    return {
      issue: "Supply both original and repair views.",
      repeated: false,
      partial: false,
    };
  const geometry =
    cached === undefined
      ? await register(before, after, masked).catch(() => null)
      : cached;
  const originals = await Promise.all(before.map(describe));
  let repeated = false,
    partial = false;
  for (const [index, path] of after.entries()) {
    const scene = await describe(path);
    if (geometry?.[index]?.some(possibleReplay))
      return {
        issue:
          "Possible rotated, cropped or relit copy. Request independent repair evidence.",
        repeated: true,
        partial: false,
      };
    const issues = originals.map((a, i) => {
      const coarse = compareScenes(a, scene);
      if (cached === null) return coarse;
      const g = geometry?.[index]?.[i];
      if (!g) return "Local registration unavailable. Check evidence manually.";
      if (
        masked &&
        (!g.visible ||
          g.visible.inliers < 15 ||
          g.visible.spread < 0.025 ||
          g.visible.ratio < 0.2)
      )
        return "Too few shared landmarks remain visible after privacy masking.";
      // Strong distributed correspondences can overcome a translation-only miss.
      // Keep explicit replay, conflicting landmarks and reversed viewpoints blocked.
      const strong =
        g.learned?.perspectiveConfirmed ||
        (g.inliers >= 12 && g.spread >= 0.07) ||
        (g.learned && g.learned.inliers >= 30 && g.learned.spread >= 0.05);
      if (coarse && !(coarse.startsWith("Scene outlines") && strong))
        return coarse;
      return geometryIssue(g);
    });
    if (issues.every(Boolean))
      return { issue: issues[0], repeated: false, partial: false };
    partial ||= originals.some((a, i) => !issues[i] && residual(a, scene));
    // A changed timestamp or compression noise alone cannot establish a repair.
    repeated ||= originals.some((a) => {
      let changed = 0;
      for (let i = 0; i < a.rgb.length; i++)
        if (Math.abs(a.rgb[i] - scene.rgb[i]) > 20) changed++;
      return changed / a.rgb.length < 0.001;
    });
  }
  return {
    issue: null,
    repeated,
    partial,
    perspective:
      geometry?.some((row) =>
        row.some(
          (g) => g.learned?.zoomConfirmed || g.learned?.perspectiveConfirmed,
        ),
      ) ?? false,
  };
}
