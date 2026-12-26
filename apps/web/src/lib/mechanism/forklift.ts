import * as k from "./iso-kit";
import { CSS } from "./style";

/**
 * Electric forklift of the "page not found" screen: it comes apart into its real assemblies and goes back together. Each
 * assembly leaves along the direction it is removed in a workshop (the load up, the forks forwards, the battery out of the
 * side...) and in that order; putting it together is the same path backwards.
 */
type V3 = k.Point3;
type Box = [V3, V3];
/** A move of an assembly and the stretch of the take-apart (0 to 1) in which it happens. */
type Leg = [by: V3, from: number, to: number];

interface Item {
  group: Group;
  box: Box;
  svg: string;
}

const WIDTH = 640;
const HEIGHT = 425;
const FORWARDS = [0.14, 0.42] as const;
const SEATING = [0.42, 0.64] as const;

const GROUPS = {
  ground: [],
  chassis: [],
  load: [[[0, 0, 46], 0, 0.2], [[70, 0, 0], ...FORWARDS]],
  forks: [[[70, 0, 0], ...FORWARDS]],
  carriage: [[[50, 0, 0], ...FORWARDS]],
  mast: [[[30, 0, 0], ...FORWARDS]],
  inner: [[[30, 0, 0], ...FORWARDS], [[0, 0, 22], 0.34, 0.52]],
  guard: [[[0, 0, 60], 0.3, 0.54]],
  seat: [[[0, 0, 40], ...SEATING]],
  hood: [[[0, 0, 20], ...SEATING]],
  steering: [[[0, 0, 24], ...SEATING]],
  door: [[[0, 58, 0], 0.5, 0.74]],
  battery: [[[0, 32, 0], 0.56, 0.8]],
  weight: [[[-46, 0, 0], 0.6, 0.84]],
  left: [[[0, 30, 0], 0.72, 1]],
  right: [[[0, -30, 0], 0.72, 1]],
} satisfies Record<string, Leg[]>;
type Group = keyof typeof GROUPS;

/** Which assemblies go up with the forks, and how much of the way. */
const LIFTED: Partial<Record<Group, number>> = { load: 1, forks: 1, carriage: 1, inner: 0.5 };
const LIFT = 42;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => clamp(value) ** 2 * (3 - 2 * clamp(value));

/** Where an assembly is with the machine `apart` (0 to 1) and the forks `up` (0 to 1). */
export function offsetOf(group: Group, apart: number, up: number): V3 {
  const at: V3 = [0, 0, (LIFTED[group] ?? 0) * LIFT * up];
  for (const [by, from, to] of GROUPS[group] as Leg[]) {
    const share = smooth((apart - from) / (to - from));
    for (let axis = 0; axis < 3; axis++) at[axis]! += by[axis]! * share;
  }
  return at;
}

const FLOOR = { x: -104, y: -58, w: 238, d: 116, r: 8 };
const CAMERA = { azimuth: 60, elevation: 27 };
const P = k.fitProjection(
  [[-134, 0, 60], [-134, 27, 20], [190, -22, 90], [190, 22, 46], [-58, -27, 184], [34, -27, 184], ...k.boxCorners(FLOOR, -10, 0)],
  WIDTH,
  HEIGHT,
  { pad: 10, ...CAMERA },
);

const at = (point: V3) => k.iso(point, P);
const S = k.solidSvg;
const L = k.lineSvg;
const path = (points: V3[], closed = false) => k.pathOf(points.map(at), closed);
const dots = (points: V3[], size = 0.7) => k.dotsSvg(points.map(at), { size });

const items: Item[] = [];
const add = (group: Group, box: Box, ...svg: string[]) => items.push({ group, box, svg: svg.join("") });

const VIEW: V3 = (() => {
  const { sinA, cosA, sinE, cosE } = k.cameraOf(P);
  return [cosA * cosE, sinA * cosE, sinE];
})();
/** The tone of a face, by where it looks: the top is the lightest and the front the darkest, as in the kit. */
function toneOf([nx, ny, nz]: V3) {
  if (nz > 0.86) return "top";
  const { sinA, cosA } = k.cameraOf(P);
  const side = (cosA * ny - sinA * nx + 1) / 2;
  return Math.min(3, Math.max(0, Math.floor((side * (1 - Math.abs(nz)) + (nz > 0 ? nz : 0)) * 4)));
}
const toned = (tone: ReturnType<typeof toneOf>, d: string) => (tone === "top" ? `<path class="iso-top" d="${d}"/>` : `<path class="iso-shade" data-shade="${tone}" d="${d}"/>`);

/**
 * A profile given counter-clockwise, extruded along an axis: `y` takes it as (x, z) and `x` as (y, z). The solid is drawn as its
 * visible faces, from back to front, with the edges between smooth facets left out.
 */
function prism(axis: "x" | "y", profile: k.Plane[], from: number, to: number, { tone = "mid", smoothed = false, inner = "" }: { tone?: k.Tone; smoothed?: boolean; inner?: string } = {}) {
  const place = ([u, v]: k.Plane, h: number): V3 => (axis === "y" ? [u, h, v] : [h, u, v]);
  const count = profile.length;
  const walls = profile
    .map((a, i) => {
      const b = profile[(i + 1) % count]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = place([(b[1] - a[1]) / length, (a[0] - b[0]) / length], 0);
      return { a, b, n, seen: n[0] * VIEW[0] + n[1] * VIEW[1] + n[2] * VIEW[2] > 1e-6 };
    });
  const quads = walls
    .filter((wall) => wall.seen)
    .map((wall) => ({ ...wall, depth: k.depthOf(place([(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2], (from + to) / 2), P) }))
    .sort((a, b) => a.depth - b.depth);
  const cap = path(profile.map((p) => place(p, to)), true);
  const capTone = toneOf(axis === "y" ? [0, 1, 0] : [1, 0, 0]);
  const edges = walls.flatMap((wall, i) => {
    const before = walls[(i + count - 1) % count]!;
    const across = (wall.seen || before.seen) && (!smoothed || wall.seen !== before.seen) ? [path([place(wall.a, from), place(wall.a, to)])] : [];
    return wall.seen ? [path([place(wall.a, from), place(wall.b, from)]), ...across] : across;
  });
  return `<g class="iso-solid">${quads.map((q) => toned(toneOf(q.n), path([place(q.a, from), place(q.b, from), place(q.b, to), place(q.a, to)], true))).join("")}${toned(capTone, cap)}${L(edges.join(""), { tone })}${inner}${L(cap, { tone })}</g>`;
}
const spanOf = (profile: k.Plane[], from: number, to: number): Box => {
  const us = profile.map(([u]) => u);
  const vs = profile.map(([, v]) => v);
  return [
    [Math.min(...us), from, Math.min(...vs)],
    [Math.max(...us), to, Math.max(...vs)],
  ];
};
/** Extruded across the machine and added as one item. */
const across = (group: Group, profile: k.Plane[], from: number, to: number, style: Parameters<typeof prism>[4], ...svg: string[]) =>
  add(group, spanOf(profile, from, to), prism("y", profile, from, to, style), ...svg);

const block = ([x0, y0, z0]: V3, [x1, y1, z1]: V3, tone: k.Tone = "mid", r = 1, inner = "") =>
  S(k.slabOf({ x: x0, y: y0, w: x1 - x0, d: y1 - y0, r }, z0, z1 - z0, P, 3), { tone, inner });
const boxed = (group: Group, box: Box, r?: number, tone?: k.Tone, ...svg: string[]) => add(group, box, block(...box, tone, r), ...svg);
/** A rule across the side, and a circle on it. */
const onSide = (y: number, ...points: k.Plane[]) => path(points.map(([x, z]): V3 => [x, y, z]));
const onFront = (x: number, ...points: k.Plane[]) => path(points.map(([y, z]): V3 => [x, y, z]));
const disc = (x: number, z: number, r: number, steps = 40): k.Plane[] => k.circleRing(x, z, r, steps);
const paint = (svg: string) => `<g class="part">${svg}</g>`;

function ground() {
  const strip = { x: -92, y: 47, w: 214, d: 7, r: 1 };
  const ticks = k.topTicks(strip.x + 4, strip.x + strip.w - 4, 4, 5, strip.y + 0.4, 0.8, [2.2, 4], P);
  add(
    "ground",
    [[FLOOR.x, FLOOR.y, -12], [FLOOR.x + FLOOR.w, FLOOR.y + FLOOR.d, 0]],
    `<path class="iso-halo" d="${k.haloOf(FLOOR, -12, 8, P)}"/>`,
    S(k.slabOf(FLOOR, -9, 9, P, 8, 1.4), { tone: "mid", inner: L(k.sideSeam(FLOOR, -5, P), { tone: "faint" }) }),
    L(k.planOutline(k.insetPlan(FLOOR, 4), 0, P), { tone: "faint" }),
    L(k.corners(FLOOR, 8).map(([x, y]) => k.ring(x, y, 2.2, 0, P, 14)).join("")),
    dots(k.corners(FLOOR, 8).map(([x, y]): V3 => [x, y, 0])),
    S(k.slabOf(strip, 0, 0.8, P, 3), { tone: "lo", crease: "none" }),
    L(ticks.minor),
    L(ticks.major, { tone: "mid" }),
  );
  // Axle stands: they hold the machine when it has no wheels.
  for (const y of [-14, 14]) {
    boxed("ground", [[-10, y - 8, 0], [10, y + 8, 2]], 2);
    add("ground", [[-5, y - 5, 2], [5, y + 5, 12]], S(k.cylinder(0, y, 5, 2, 7, P, 24), { tone: "mid" }), S(k.cylinder(0, y, 3, 9, 3, P, 20), { tone: "mid" }));
  }
}

function chassis() {
  add(
    "chassis",
    [[-58, -26, 12], [46, 26, 26]],
    block([-58, -26, 12], [46, 26, 26], "mid", 2),
    L(onSide(26, [-56, 22], [44, 22]), { tone: "faint" }),
    L([-46, -34].map((x) => path(disc(x, 17, 1.6, 14).map(([u, v]): V3 => [u, 26, v]), true)).join("")),
    // The bed of the battery and the ribbed floor for the feet.
    L(k.planOutline({ x: -51, y: -22, w: 58, d: 44, r: 1 }, 26, P), { tone: "lo" }),
    L([-38, -26, -14, -2].map((x) => k.lineOnTop([x, -22], [x, 22], 26, P)).join(""), { tone: "faint" }),
    L([12, 15, 18, 21, 24].map((x) => k.lineOnTop([x, -20], [x, 20], 26, P)).join("")),
  );
  boxed("chassis", [[-68, -8, 11], [-58, 8, 17]]);
  boxed("chassis", [[-76, -13.5, 10], [-68, 13.5, 16]]);
  boxed("chassis", [[-32, 26, 8], [8, 35, 11]], 1.5, "mid", L([-27, -21, -15, -9, -3, 3].map((x) => k.lineOnTop([x, 28], [x, 33], 11, P)).join("")));
  // Front axle stubs.
  for (const [from, to] of [[-28, -26], [26, 28]] as const) across("chassis", disc(30, 17, 6, 24), from, to, { smoothed: true });
  // Mudguards and front cowl.
  add("chassis", [[10, -39, 36.5], [48, -26.2, 40]], paint(block([10, -39, 36.5], [48, -26.2, 40], "hi", 2)));
  add("chassis", [[10, 26.2, 36.5], [48, 39, 40]], paint(block([10, 26.2, 36.5], [48, 39, 40], "hi", 2)));
  for (const y of [-39, 26.2]) add("chassis", [[8, y, 26], [11.5, y + 12.8, 36.5]], paint(block([8, y, 26], [11.5, y + 12.8, 36.5], "hi", 0.6)));
  const cowl: k.Plane[] = [[28, 26], [46, 26], [46, 52], [41, 60], [31, 60], [28, 54]];
  across("chassis", cowl, -21, 21, { tone: "hi" });
  items.at(-1)!.svg = paint(items.at(-1)!.svg + L(onSide(21, [31, 44], [43, 44]) + onSide(21, [31, 47], [43, 47]) + onSide(21, [31, 50], [43, 50]))) + L(k.planOutline({ x: 33, y: -9, w: 6, d: 18, r: 1 }, 60, P), { tone: "mid" });
  // The three hydraulic levers.
  for (const y of [-6, 0, 6]) add("chassis", [[34.5, y - 1.5, 60], [37.5, y + 1.5, 70]], S(k.cylinder(36, y, 0.6, 60, 7, P, 10), { tone: "mid", crease: "none" }), S(k.cylinder(36, y, 1.5, 66.5, 3, P, 14, 0.6), { tone: "hi" }));
  // Data plate on the frame, with its two rivets.
  items.push({
    group: "chassis",
    box: [[-22, 26, 15], [-6, 26.4, 21]],
    svg: prism("y", [[-22, 15], [-6, 15], [-6, 21], [-22, 21]], 26, 26.4, {}) + L(onSide(26.4, [-19, 19.4], [-9, 19.4]) + onSide(26.4, [-19, 18], [-11, 18]) + onSide(26.4, [-19, 16.6], [-8, 16.6])) + dots([[-20.6, 26.4, 18], [-7.4, 26.4, 18]], 0.6),
  });
  // Tilt cylinders, ready to receive the mast.
  for (const y of [-23.5, 23.5]) across("chassis", [[46, 18], [49.6, 18], [49.6, 22], [46, 22]], y - 2, y + 2, {});
}

function wheel(group: Group, x: number, r: number, from: number, to: number, bolts: number) {
  const lugs = r > 15 ? 26 : 20;
  const tread = Array.from({ length: lugs }, (_, i) => (i / lugs) * Math.PI * 2);
  const seen = tread.filter((angle) => Math.cos(angle) * VIEW[0] + Math.sin(angle) * VIEW[2] > 0.06);
  const grooves = seen.map((angle) => path([[x + r * Math.cos(angle), from, r + r * Math.sin(angle)], [x + r * Math.cos(angle), to, r + r * Math.sin(angle)]])).join("");
  const circle = (radius: number) => path(disc(x, r, radius).map(([u, v]): V3 => [u, to, v]), true);
  const hub = disc(x, r, r * 0.3, 24);
  add(
    group,
    [[x - r, from, 0], [x + r, to + 1.5, r * 2]],
    `<g class="rubber">${prism("y", disc(x, r, r, 56), from, to, { smoothed: true, tone: "hi", inner: L(grooves) })}${L(circle(r - 1.6))}</g>`,
    `<path class="mech-web" d="${circle(r * 0.66)}"/>`,
    L(circle(r * 0.56)),
    `<path class="mech-dot" d="${Array.from({ length: bolts }, (_, i) => (i / bolts) * Math.PI * 2 + 0.3).map((angle) => `${path([[x + r * 0.44 * Math.cos(angle), to, r + r * 0.44 * Math.sin(angle)]])}h0`).join("")}"/>`,
    prism("y", hub, to, to + 1.5, { smoothed: true }),
  );
}

function rear() {
  const weight: k.Plane[] = [[-88, 34], [-86, 29], [-83, 27], [-58, 27], [-58, 58], [-70, 58], [-78, 56], [-84, 51], [-87, 43]];
  add("weight", [[-86, -12, 18], [-77, 12, 27]], paint(block([-86, -12, 18], [-77, 12, 27], "hi")));
  const vents = [36, 39, 42, 45].map((z) => onSide(27, [-80, z], [-64, z])).join("");
  add(
    "weight",
    spanOf(weight, -27, 27),
    paint(
      prism("y", weight, -27, 27, { tone: "hi", inner: L(vents, { tone: "mid" }) + L(onSide(27, [-85.5, 31.5], [-58, 31.5]), { tone: "faint" }) }) +
        L([-14, 14].map((y) => k.ring(-64, y, 2.6, 58, P, 18)).join(""), { tone: "mid" }) +
        `<path class="mech-hole" d="${[-14, 14].map((y) => k.ring(-64, y, 1.5, 58, P, 14)).join("")}"/>`,
    ),
  );
}

function energy() {
  const top = 50;
  const cells = [-50, -39, -28, -17, -6].flatMap((x) => [-21, -7, 7].map((y) => ({ x: x + 0.8, y: y + 0.6, w: 9.4, d: 12.8, r: 1 })));
  add(
    "battery",
    [[-51, -22, 26], [6, 22, 53]],
    block([-51, -22, 26], [6, 22, top], "mid", 1),
    L([-40, -29, -18, -7].map((x) => onSide(22, [x, 29], [x, 47])).join("") + onSide(22, [-51, 29], [6, 29]) + onSide(22, [-51, 47], [6, 47])),
    L(cells.map((cell) => k.planOutline(cell, top, P, 2)).join("")),
    ...cells.map((cell) => S(k.cylinder(cell.x + 4.7, cell.y + 6.4, 1.8, top, 1.6, P, 14), { tone: "mid", crease: "none" })),
    // Lead bars between cells and the connector.
    L([-21, -7, 7].map((y) => k.lineOnTop([-46, y + 10.6], [2, y + 10.6], top, P)).join(""), { tone: "mid" }),
    block([-2, 14, top], [5, 21, 53], "hi"),
  );
  const [x0, x1] = [-51, 5];
  add(
    "door",
    [[x0, 23, 27], [x1, 25.6, 53]],
    paint(
      block([x0, 23, 27], [x1, 25.6, 53], "hi", 0.6) +
        L(path([[x0 + 3, 25.6, 30], [x1 - 3, 25.6, 30], [x1 - 3, 25.6, 50], [x0 + 3, 25.6, 50]], true)) +
        L([34, 37, 40].map((z) => onSide(25.6, [x0 + 8, z], [x0 + 26, z])).join(""), { tone: "mid" }) +
        `<path class="mech-hole" d="${path([[x1 - 16, 25.6, 42], [x1 - 8, 25.6, 42], [x1 - 8, 25.6, 45], [x1 - 16, 25.6, 45]], true)}"/>`,
    ),
  );
  add("hood", [[-51, -21, 54], [6, 21, 58]], paint(block([-51, -21, 54], [6, 21, 58], "hi", 3) + L(k.planOutline({ x: -48, y: -18, w: 51, d: 36, r: 2 }, 58, P), { tone: "faint" })));
}

function cab() {
  boxed("seat", [[-30, -9, 58], [-10, 9, 60]], 1);
  add(
    "seat",
    [[-32, -13, 60], [-6, 13, 67]],
    block([-32, -13, 60], [-6, 13, 67], "hi", 4),
    L([-8, 8].map((y) => k.lineOnTop([-30, y], [-7.5, y], 67, P)).join("") + k.lineOnTop([-15, -8], [-15, 8], 67, P)),
  );
  const back: k.Plane[] = [[-39, 62], [-33, 60], [-32.2, 63], [-37, 92], [-39, 95], [-42, 95], [-44, 92]];
  across("seat", back, -12, 12, { tone: "hi" });
  items.at(-1)!.svg += L([-7, 7].map((y) => path([[-33.6, y, 71], [-36.6, y, 90]])).join(""));

  across("steering", [[17.5, 27], [20.5, 27], [15, 66], [12, 66]], -1.6, 1.6, {});
  const rim = (r: number) => k.ring(13, 0, r, 68, P, 40);
  add("steering", [[3, -10, 66], [23, 10, 70]], `<path class="mech-hose" style="stroke-width:4.6" d="${rim(8.6)}"/><path class="mech-hose-in" style="stroke-width:3" d="${rim(8.6)}"/>`, L([0.5, 2.6, 4.7].map((angle) => k.lineOnTop([13, 0], [13 + 7.6 * Math.cos(angle), 7.6 * Math.sin(angle)], 68, P)).join(""), { tone: "hi" }), S(k.cylinder(13, 0, 2.4, 66.5, 2.5, P, 18), { tone: "hi" }));

  for (const y of [-26, 22]) {
    across("guard", [[-56, 26], [-52, 26], [-52, 116], [-56, 116]], y, y + 4, { tone: "hi" });
    // The front pillar leans back; the headlight goes on it.
    add(
      "guard",
      [[22, y, 26], [40, y + 4, 116]],
      prism("y", [[35, 26], [39, 26], [27, 116], [23, 116]], y, y + 4, { tone: "hi" }),
      prism("x", disc(y + 2, 80, 4, 24), 33, 39, { smoothed: true, tone: "hi" }),
      L(path(disc(y + 2, 80, 2.8, 20).map(([u, v]): V3 => [39, u, v]), true)),
    );
  }
  const bars = [-44, -34, -24, -14, -4, 6, 16];
  add(
    "guard",
    [[-58, -27, 116], [31, 27, 120]],
    block([-58, -27, 116], [31, -22, 120], "hi"),
    block([-58, -22, 116], [-53, 22, 120], "hi"),
    ...bars.map((x) => block([x, -22, 117], [x + 3, 22, 119.4], "mid", 0.6)),
    block([26, -22, 116], [31, 22, 120], "hi"),
    block([-58, 22, 116], [31, 27, 120], "hi"),
  );
  add("guard", [[-52, 21, 120], [-42, 27, 131]], S(k.cylinder(-47, 24, 3, 120, 2, P, 20), { tone: "mid" }), `<g data-lamp>${S(k.cylinder(-47, 24, 2.8, 122, 7, P, 22, 1), { tone: "hi" })}</g>`);
}

function lifting() {
  const channel = (group: Group, x0: number, x1: number, y: number, z0: number, z1: number) =>
    boxed(group, [[x0, y, z0], [x1, y + 4.6, z1]], 0.4, "hi", L(onSide(y + 4.6, [x0 + 2.4, z0], [x0 + 2.4, z1]) + onSide(y + 4.6, [x1 - 2.4, z0], [x1 - 2.4, z1])));
  for (const y of [-20, 15.4]) channel("mast", 50, 58, y, 3, 118);
  boxed("mast", [[50, -15.4, 112], [51.4, 15.4, 118]], 0.3, "mid");
  boxed("mast", [[50, -15.4, 4], [51.4, 15.4, 12]], 0.3, "mid");
  add("mast", [[52, -3, 5], [57, 3, 60]], S(k.cylinder(54.4, 0, 2.6, 5, 52, P, 20), { tone: "mid" }), S(k.cylinder(54.4, 0, 3, 57, 3, P, 20), { tone: "mid" }));

  for (const y of [-14.8, 10.2]) channel("inner", 52, 57.6, y, 6, 122);
  add("inner", [[52.8, -1.6, 60], [56, 1.6, 114]], S(k.cylinder(54.4, 0, 1.5, 60, 54, P, 14), { tone: "hi" }));
  boxed("inner", [[52, -10.2, 114], [57.6, 10.2, 122]], 0.4, "hi", L([-5, 5].map((y) => path(disc(y, 118, 2.6, 18).map(([u, v]): V3 => [57.6, u, v]), true)).join("")));
  // The chains go from the crossbar to the carriage; each link is a stitch.
  for (const y of [-6, 4.6]) boxed("inner", [[56, y, 34], [57.4, y + 1.4, 114]], 0.1, "lo", L(Array.from({ length: 26 }, (_, i) => 36 + i * 3).map((z) => onFront(57.4, [y, z], [y + 1.4, z])).join("")));

  for (const z of [8, 26]) boxed("carriage", [[59, -23, z], [62.4, 23, z + 6]], 0.4, "hi", L(Array.from({ length: 9 }, (_, i) => -20 + i * 5).map((y) => onFront(62.4, [y, z + 4.4], [y, z + 6])).join("")));
  for (const y of [-11, 7]) boxed("carriage", [[59, y, 14], [61, y + 4, 26]], 0.3);
  const posts = [-23, -12.2, -1.2, 9.8, 20.6];
  add(
    "carriage",
    [[59.6, -23, 32], [62, 23, 74]],
    ...posts.map((y) => block([59.6, y, 32], [62, y + 2.4, 71.6], y === posts[0] || y === posts.at(-1) ? "hi" : "mid", 0.2)),
    block([59.6, -23, 71.6], [62, 23, 74], "hi", 0.2),
  );
  for (const y of [-14, 8]) {
    boxed("forks", [[62.6, y, 7], [66, y + 6, 35]], 0.4, "hi");
    across("forks", [[62.6, 4], [116, 5.6], [116, 7], [62.6, 7]], y, y + 6, { tone: "hi" });
  }
}

function load() {
  for (const y of [-22, -2.5, 17]) boxed("load", [[70, y, 0.2], [116, y + 5, 7.2]], 0.3, "mid", L([82, 104].map((x) => onSide(y + 5, [x, 0.2], [x, 7.2])).join("")));
  add("load", [[70, -22, 7.2], [116, 22, 9.4]], block([70, -22, 7.2], [116, 22, 9.4], "mid", 0.3), L([79, 88, 97, 106].map((x) => k.lineOnTop([x, -22], [x, 22], 9.4, P)).join("")));
  const [x0, x1, y0, y1, z0, z1] = [73, 113, -19, 19, 9.4, 47];
  const boards = [18, 38.4];
  // The code of the page, painted on the crate.
  const digits = [77.6, 88.6, 99.6].map((x, i): k.Plane[] => (i === 1 ? [[x + 2, 23], [x, 25], [x, 32], [x + 2, 34], [x + 5.6, 34], [x + 7.6, 32], [x + 7.6, 25], [x + 5.6, 23], [x + 2, 23]] : [[x + 6, 23], [x + 6, 34], [x, 26.4], [x + 8, 26.4]]));
  const nails = [x0 + 2, x1 - 2].flatMap((x) => [12, 15, 41.4, 44.4, 28].map((z): V3 => [x, y1, z]));
  add(
    "load",
    [[x0, y0, z0], [x1, y1, z1]],
    block([x0, y0, z0], [x1, y1, z1], "hi", 0.3),
    L(boards.map((z) => onSide(y1, [x0, z], [x1, z]) + onFront(x1, [y0, z], [y1, z])).join("") + [x0 + 4, x1 - 4].map((x) => onSide(y1, [x, z0], [x, z1])).join("") + [y0 + 4, y1 - 4].map((y) => onFront(x1, [y, z0], [y, z1])).join("")),
    L([-9.5, 0, 9.5].map((y) => k.lineOnTop([x0, y], [x1, y], z1, P)).join("")),
    dots(nails, 0.6),
    `<path class="mech-code" d="${digits.map((points) => onSide(y1, ...points)).join("")}"/>`,
  );
}

ground();
chassis();
rear();
wheel("left", 30, 17, 28, 39, 6);
wheel("right", 30, 17, -39, -29.5, 6);
wheel("left", -72, 12.5, 13.6, 25, 5);
wheel("right", -72, 12.5, -25, -15, 5);
energy();
cab();
lifting();
load();

const flatRect = ([a, b]: Box) => {
  const corners = [a[0], b[0]].flatMap((x) => [a[1], b[1]].flatMap((y) => [a[2], b[2]].map((z) => at([x, y, z]))));
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] as const;
};
const rects = items.map((item) => flatRect(item.box));
const movable = Object.keys(GROUPS) as Group[];

/**
 * Back to front, for these offsets: of two parts that overlap on screen, the one behind any plane that separates them goes
 * first. `clash` collects the pairs that no plane separates or that end up in a loop; the test wants none.
 */
export function orderOf(offsets: Record<Group, V3>, clash?: string[]) {
  const count = items.length;
  const moved = items.map(({ group, box: [a, b] }) => {
    const o = offsets[group];
    return [a[0] + o[0], a[1] + o[1], a[2] + o[2], b[0] + o[0], b[1] + o[1], b[2] + o[2]] as const;
  });
  const flat = items.map(({ group }, i) => {
    const [dx, dy] = k.axisVector(P, offsets[group]);
    const r = rects[i]!;
    return [r[0] + dx, r[1] + dy, r[2] + dx, r[3] + dy] as const;
  });
  const behind = (a: (typeof moved)[number], b: (typeof moved)[number]) => a[3] <= b[0] + 0.01 || a[4] <= b[1] + 0.01 || a[5] <= b[2] + 0.01;
  const after: number[][] = items.map(() => []);
  const waits = new Array<number>(count).fill(0);
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      const [r, s] = [flat[i]!, flat[j]!];
      if (r[2] <= s[0] || s[2] <= r[0] || r[3] <= s[1] || s[3] <= r[1]) continue;
      const first = behind(moved[i]!, moved[j]!);
      const second = behind(moved[j]!, moved[i]!);
      if (first === second) {
        if (!first) clash?.push(`${items[i]!.group}#${i} × ${items[j]!.group}#${j}`);
        continue;
      }
      const [low, high] = first ? [i, j] : [j, i];
      after[low]!.push(high);
      waits[high]!++;
    }
  }
  const order: number[] = [];
  const ready = waits.flatMap((n, i) => (n ? [] : [i]));
  while (order.length < count) {
    let next = ready.shift();
    if (next === undefined) {
      next = waits.findIndex((n, i) => n > 0 && !order.includes(i));
      clash?.push(`loop at ${items[next]!.group}#${next}`);
      waits[next] = 0;
    }
    order.push(next);
    for (const other of after[next]!) if (--waits[other]! === 0) ready.push(other);
  }
  return order;
}
export const offsetsOf = (apart: number, up: number) => Object.fromEntries(movable.map((group) => [group, offsetOf(group, apart, up)])) as Record<Group, V3>;

/** The frame closes in on the machine when it is in one piece. */
const WHOLE = (() => {
  const [x0, y0, x1, y1] = [...k.boxCorners(FLOOR, -12, 0), [-58, -27, 131] as V3, [58, -20, 146] as V3].map(at).reduce((r, [x, y]) => [Math.min(r[0]!, x), Math.min(r[1]!, y), Math.max(r[2]!, x), Math.max(r[3]!, y)], [1e9, 1e9, -1e9, -1e9]) as [number, number, number, number];
  const w = Math.max(x1 - x0 + 24, ((y1 - y0 + 24) * WIDTH) / HEIGHT);
  const h = (w * HEIGHT) / WIDTH;
  return [(x0 + x1 - w) / 2, (y0 + y1 - h) / 2, w, h] as const;
})();

export interface Forklift {
  /** Puts the machine together, or takes it apart again. Says whether it will be in one piece. */
  toggle(): boolean;
  stop(): void;
}

const TAKE_APART = 3.4;
const RAISE = 1.8;

export function mountForklift(host: HTMLElement): Forklift {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  host.innerHTML = `<svg class="mech" viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true"><style>${CSS}</style>${items.map((item, i) => `<g data-item="${i}">${item.svg}</g>`).join("")}</svg>`;
  const svg = host.querySelector("svg")!;
  const nodes = items.map((_, i) => svg.querySelector<SVGElement>(`[data-item="${i}"]`)!);
  const lamp = svg.querySelector<SVGElement>("[data-lamp]")!;
  let whole = false;
  /** 0, in one piece; 1, in parts. It is shown whole for a moment and then comes apart. */
  let apart = still ? 1 : 0;
  let up = 0;
  let pause = 0.9;
  let shown = "";
  let last = 0;
  let frame = 0;

  function draw() {
    const offsets = offsetsOf(apart, smooth(up));
    items.forEach(({ group }, i) => nodes[i]!.setAttribute("transform", k.translateAlong(P, offsets[group])));
    const order = orderOf(offsets);
    if (order.join() !== shown) {
      for (const i of order) svg.append(nodes[i]!);
      shown = order.join();
    }
    const wide = smooth(apart / 0.7);
    svg.setAttribute("viewBox", [0, 0, WIDTH, HEIGHT].map((edge, i) => (WHOLE[i]! + (edge - WHOLE[i]!) * wide).toFixed(2)).join(" "));
    lamp.dataset.lamp = whole && apart <= 0 ? "wait" : "";
  }

  function step(now: number) {
    const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60;
    last = now;
    // The load comes down before the machine is taken apart, and goes up once it is together.
    if (pause > 0) pause -= dt;
    else if (whole && apart > 0) apart = clamp(apart - dt / TAKE_APART);
    else if (whole) up = clamp(up + dt / RAISE);
    else if (up > 0) up = clamp(up - dt / (RAISE * 0.6));
    else apart = clamp(apart + dt / TAKE_APART);
    draw();
    const done = whole ? apart <= 0 && up >= 1 : apart >= 1;
    frame = done ? 0 : requestAnimationFrame(step);
  }

  draw();
  if (!still) frame = requestAnimationFrame(step);

  return {
    toggle() {
      whole = !whole;
      pause = 0;
      if (still) {
        apart = whole ? 0 : 1;
        up = whole ? 1 : 0;
        draw();
      } else if (!frame) {
        last = 0;
        frame = requestAnimationFrame(step);
      }
      return whole;
    },
    stop() {
      cancelAnimationFrame(frame);
      host.replaceChildren();
    },
  };
}
