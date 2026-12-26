import * as k from "./iso-kit";
import { CSS } from "./style";

/**
 * Gear bench of the error pages: a motor drives four gears and the last one, a rev counter. Each failure
 * is a different breakdown: `jammed` (a loose nut blocks it) and `unplugged` (the plug is out). Rotations come from the number of teeth; nothing is animated by eye.
 */
export type Breakdown = "jammed" | "unplugged";

const WIDTH = 640;
const HEIGHT = 425;
const PLATE = { x: -128, y: -64, w: 268, d: 164, r: 9 };
const MODULE = 3;
const GEAR_Z = 26;
const GEAR_H = 9;
const TOP = GEAR_Z + GEAR_H;
const HUB_H = 3;
/** Revolutions per second of the running motor. */
const SPEED = 0.22;
const TAU = Math.PI * 2;

interface Gear {
  at: k.Plane;
  teeth: number;
  hub: number;
  holes: number;
  holeR: number;
  holeAt: number;
}

const pitchR = (teeth: number) => (MODULE * teeth) / 2;
const degrees = (value: number) => (value * Math.PI) / 180;
const beside = (from: Gear, teeth: number, direction: number): k.Plane => {
  const reach = pitchR(from.teeth) + pitchR(teeth);
  return [from.at[0] + reach * Math.cos(degrees(direction)), from.at[1] + reach * Math.sin(degrees(direction))];
};

const B: Gear = { at: [-32, -14], teeth: 28, hub: 9, holes: 6, holeR: 7, holeAt: 23 };
const A: Gear = { at: beside(B, 12, 160), teeth: 12, hub: 6, holes: 0, holeR: 0, holeAt: 0 };
const C: Gear = { at: beside(B, 18, 8), teeth: 18, hub: 7, holes: 5, holeR: 3.8, holeAt: 14.6 };
const D: Gear = { at: beside(C, 14, -14), teeth: 14, hub: 6, holes: 4, holeR: 2.6, holeAt: 11.4 };

const BOX = { x: -116, y: 48, w: 46, d: 32, r: 3 };
const BOX_H = 16;
const PLUG_Y = 64;
const PLUG_Z = 5;
const GLAND: k.Plane = [0, 80];
const TACHO: k.Plane = [106, 54];
const TACHO_R = 22;
const TACHO_TOP = 14;

const P = k.fitProjection([...k.boxCorners(PLATE, -17, 0), [B.at[0], B.at[1] - 40, TOP + 6]], WIDTH, HEIGHT, {
  pad: 14,
  azimuth: 54,
  elevation: 36,
});

const at = (point: k.Point3) => k.iso(point, P);
const S = k.solidSvg;
const L = k.lineSvg;
const D2 = k.dotsSvg;
const byDepth = (points: k.Plane[]) => [...points].sort((a, b) => k.depthOf([...a, 0], P) - k.depthOf([...b, 0], P));
const screws = (points: k.Plane[], z: number, r = 2) =>
  L(points.map(([x, y]) => k.ring(x, y, r, z, P, 14)).join(""), { tone: "lo" }) + D2(points.map(([x, y]) => at([x, y, z])), { size: 0.7 });

/** Outline of the wheel turned `turn` radians: six points per tooth (root, flank and tip on each side). */
function toothRing({ at: [x, y], teeth }: Gear, turn: number): k.Plane[] {
  const r = pitchR(teeth);
  const pitch = TAU / teeth;
  const profile: k.Plane[] = [
    [-0.33, r - 3.4],
    [-0.235, r],
    [-0.12, r + 2.7],
    [0.12, r + 2.7],
    [0.235, r],
    [0.33, r - 3.4],
  ];
  return Array.from({ length: teeth }, (_, tooth) =>
    profile.map(([share, radius]): k.Plane => {
      const angle = turn + (tooth + share) * pitch;
      return [x + radius * Math.cos(angle), y + radius * Math.sin(angle)];
    }),
  ).flat();
}

/** The angle at which `to` meshes with `from`: where one has a tooth, the other has a gap. */
function meshed(from: Gear, turn: number, to: Gear) {
  const direction = Math.atan2(to.at[1] - from.at[1], to.at[0] - from.at[0]);
  return direction + Math.PI + (TAU / to.teeth) * (0.5 - ((turn - direction) * from.teeth) / TAU);
}

const around = ({ at: [x, y] }: Gear, radius: number, count: number, turn: number): k.Plane[] =>
  Array.from({ length: count }, (_, i) => [x + radius * Math.cos(turn + (i / count) * TAU), y + radius * Math.sin(turn + (i / count) * TAU)]);

/** The parts of a wheel: the walls go before all the faces, which are at the same height. */
function gearShell(name: string, gear: Gear) {
  const [x, y] = gear.at;
  const root = pitchR(gear.teeth) - 3.4;
  const walls = `<g class="iso-solid" data-walls="${name}"><path class="iso-fill" data-d="fill"/>${[0, 1, 2, 3]
    .map((shade) => `<path class="iso-shade" data-shade="${shade}" data-d="shade${shade}"/>`)
    .join("")}<path class="iso-line" data-tone="hi" data-d="outline"/></g>`;
  const web = gear.holes ? `<path class="mech-web" d="${k.ring(x, y, root - 3.4, TOP, P, 48)}"/>` : L(k.ring(x, y, root - 2.6, TOP, P, 40), { tone: "lo" });
  const face = `<g class="iso-solid" data-face="${name}"><path class="iso-top mech-face" data-d="top"/>${web}<path class="mech-hole" data-d="holes"/>${S(
    k.cylinder(x, y, gear.hub, TOP, HUB_H, P, 32, 0.6),
    { tone: "hi" },
  )}<path class="mech-hole" d="${k.ring(x, y, 3.2, TOP + HUB_H, P, 20)}"/><path class="mech-dot" data-d="bolts"/><path class="mech-mark" data-d="mark"/></g>`;
  return { walls, face };
}

function gearPaths(gear: Gear, turn: number): Record<string, string> {
  const solid = k.extrude(toothRing(gear, turn), GEAR_Z, GEAR_H, P, { convex: false });
  const dots = (points: k.Plane[], z: number) => points.map(([x, y]) => `${k.pathOf([at([x, y, z])])}h0`).join("");
  const small = gear.teeth === A.teeth;
  return {
    fill: solid.fill,
    outline: solid.outline,
    top: solid.top,
    ...Object.fromEntries(solid.shades.map((d, i) => [`shade${i}`, d])),
    holes: around(gear, gear.holeAt, gear.holes, turn + 0.3).map(([x, y]) => k.ring(x, y, gear.holeR, TOP, P, 22)).join(""),
    bolts: dots(around(gear, gear.hub - 1.7, small ? 2 : 3, turn), TOP + HUB_H),
    // The mechanics' timing mark: a dot next to a tooth, which makes the rotation visible.
    mark: dots(around(gear, pitchR(gear.teeth) - 5, 1, turn), TOP),
  };
}

function plate() {
  const strip = { x: -112, y: 87, w: 236, d: 8, r: 1 };
  const ticks = k.topTicks(strip.x + 4, strip.x + strip.w - 4, 4, 5, strip.y + 0.4, 0.8, [2.4, 4.4], P);
  const label = { x: 34, y: -56, w: 34, d: 15, r: 2 };
  return [
    `<path class="iso-halo" d="${k.haloOf(PLATE, -17, 12, P)}"/>`,
    ...byDepth(k.corners(PLATE, 20)).map(
      ([x, y]) => S(k.cylinder(x, y, 8, -17, 1.8, P, 28), { tone: "lo" }) + S(k.cylinder(x, y, 6, -15.2, 3.4, P, 28), { tone: "mid" }),
    ),
    S(k.slabOf(PLATE, -12, 12, P, 8, 1.6), { tone: "mid", inner: L(k.sideSeam(PLATE, -7, P), { tone: "faint" }) }),
    L(k.planOutline(k.insetPlan(PLATE, 4), 0, P), { tone: "faint" }),
    screws(k.corners(PLATE, 9), 0, 2.4),
    S(k.slabOf(strip, 0, 0.8, P, 3), { tone: "lo", crease: "none" }),
    L(ticks.minor, { tone: "lo" }),
    L(ticks.major, { tone: "mid" }),
    S(k.slabOf(label, 0, 1, P, 4), { tone: "mid" }),
    L([20, 14, 23].map((w, i) => k.lineOnTop([label.x + 5, label.y + 4 + i * 3.5], [label.x + 5 + w, label.y + 4 + i * 3.5], 1, P)).join("")),
    D2([at([label.x + 2.4, label.y + 7.5, 1]), at([label.x + 31.6, label.y + 7.5, 1])], { size: 0.6 }),
  ].join("");
}

function motor() {
  const [x, y] = A.at;
  const base = { x: x - 21, y: y - 21, w: 42, d: 42, r: 4 };
  return [
    S(k.slabOf(base, 0, 3, P, 5, 0.6), { tone: "mid" }),
    screws(k.corners(base, 4.5), 3, 1.8),
    S(k.cylinder(x, y, 17, 3, 16, P, 48), { tone: "mid", inner: L(k.knurl(x, y, 17, 5, 17, 44, P), { tone: "lo" }) }),
    S(k.cylinder(x, y, 15, 19, 3, P, 44, 0.6), { tone: "mid" }),
    S(k.cylinder(x, y, 6, 22, 4, P, 24), { tone: "mid" }),
    S(k.slabOf({ x: x - 7, y: y + 14.5, w: 14, d: 8, r: 1.5 }, 5, 9, P, 3, 0.5), { tone: "mid" }),
    screws([[x - 4, y + 19], [x + 4, y + 19]], 14, 1.1),
  ].join("");
}

function post({ at: [x, y] }: Gear) {
  return [
    S(k.cylinder(x, y, 12, 0, 3, P, 36, 0.6), { tone: "mid" }),
    screws(byDepth(k.circleRing(x, y, 9, 4)), 3, 1.4),
    S(k.cylinder(x, y, 5.4, 3, 18, P, 28), { tone: "mid", crease: "none", inner: L(k.sideArc(x, y, 5.4, 9, P), { tone: "faint" }) }),
    S(k.cylinder(x, y, 7.6, 21, GEAR_Z - 21, P, 32, 0.6), { tone: "mid" }),
  ].join("");
}

const nut = (x: number, y: number, z: number, h = 5, turn = 0.2) =>
  S(
    k.extrude(k.circleRing(0, 0, 5.6, 6).map(([px, py]) => [x + px * Math.cos(turn) - py * Math.sin(turn), y + px * Math.sin(turn) + py * Math.cos(turn)]), z, h, P),
    { tone: "hi", crease: "lo" },
  ) + L(k.ring(x, y, 3.8, z + h, P, 20), { tone: "faint" });
const looseNut = (x: number, y: number, z: number, turn?: number) => nut(x, y, z, 5, turn) + `<path class="mech-hole" d="${k.ring(x, y, 3, z + 5, P, 20)}"/>`;
/** Protruding shaft and its nut. */
const cap = (gear: Gear) => nut(...gear.at, TOP + HUB_H, 4) + S(k.cylinder(...gear.at, 3, TOP + HUB_H + 4, 3, P, 20, 0.7), { tone: "mid" });

const hose = (d: string) => `<path class="mech-hose" d="${d}"/><path class="mech-hose-in" d="${d}"/>`;
function curve(points: [k.Point3, k.Point3, k.Point3, k.Point3]) {
  const [a, b, c, d] = points.map(at) as [k.Flat, k.Flat, k.Flat, k.Flat];
  const n = ([x, y]: k.Flat) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  return `M${n(a)}C${n(b)} ${n(c)} ${n(d)}`;
}

function controlBox() {
  const knob: k.Plane = [BOX.x + 32, BOX.y + 11];
  const face = BOX.x + BOX.w;
  return [
    S(k.slabOf(BOX, 0, BOX_H, P, 5, 1), { tone: "mid", inner: L(k.sideSeam(BOX, 4, P, 5), { tone: "faint" }) }),
    screws(k.corners(BOX, 4), BOX_H, 1.2),
    S(k.cylinder(...knob, 6, BOX_H, 5, P, 32), { tone: "mid" }),
    L(k.knurl(...knob, 6, BOX_H, BOX_H + 5, 30, P)),
    L(k.lineOnTop(knob, [knob[0] + 5, knob[1] - 3.3], BOX_H + 5, P), { tone: "hi" }),
    S(k.cylinder(BOX.x + 13, BOX.y + 13, 6.4, BOX_H, 1.6, P, 28), { tone: "mid" }),
    `<g data-lamp>${S(k.cylinder(BOX.x + 13, BOX.y + 13, 4.6, BOX_H + 1.6, 4.4, P, 28, 1), { tone: "hi" })}</g>`,
    L([14, 9].map((w, i) => k.lineOnTop([BOX.x + 25, BOX.y + 22 + i * 3.4], [BOX.x + 25 + w, BOX.y + 22 + i * 3.4], BOX_H, P)).join("")),
    // The socket, on the face towards the plug.
    `<path class="iso-line mech-socket" data-tone="mid" d="${k.pathOf([[face, PLUG_Y - 5.5, 2.4], [face, PLUG_Y + 5.5, 2.4], [face, PLUG_Y + 5.5, 12.4], [face, PLUG_Y - 5.5, 12.4]].map((p) => at(p as k.Point3)), true)}"/>`,
    `<path class="mech-hole" d="${[-2.4, 2.4].map((dy) => k.sideRing([face, PLUG_Y + dy, PLUG_Z + 2.4], 1.2, "x", P, 12)).join("")}"/>`,
  ].join("");
}

/** The plug with its pins in; it moves in +x when pulled out. */
function plug() {
  const x = BOX.x + BOX.w;
  return [
    ...[-2.4, 2.4].map((dy) => S(k.slabOf({ x: x - 0.4, y: PLUG_Y + dy - 0.9, w: 8, d: 1.8, r: 0.4 }, PLUG_Z + 1.5, 1.8, P, 2), { tone: "mid", crease: "none" })),
    `<g data-plug-body>${S(k.slabOf({ x: x + 0.6 + 7, y: PLUG_Y - 5, w: 13, d: 10, r: 2 }, PLUG_Z - 3, 10, P, 4, 0.8), { tone: "hi" })}</g>`,
    L([11, 14, 17].map((dx) => k.lineOnTop([x + dx, PLUG_Y - 5], [x + dx, PLUG_Y + 5], PLUG_Z + 7, P)).join("")),
    S(k.slabOf({ x: x + 20.6, y: PLUG_Y - 2.6, w: 5, d: 5.2, r: 1 }, PLUG_Z - 0.6, 5.2, P, 3), { tone: "mid" }),
  ].join("");
}

function tacho() {
  const [x, y] = TACHO;
  const ticks = k.radialTicks(x, y, TACHO_R - 3.4, 40, 5, TACHO_TOP, [1.8, 3.8], P, (-2 * Math.PI) / 3, (4 * Math.PI) / 3);
  return [
    S(k.cylinder(x, y, TACHO_R + 3, 0, 3, P, 56, 0.6), { tone: "mid" }),
    S(k.cylinder(x, y, TACHO_R, 3, TACHO_TOP - 3, P, 64, 1), { tone: "hi", crease: "lo", inner: L(k.sideArc(x, y, TACHO_R, 10.4, P, 40), { tone: "faint" }) }),
    L(k.knurl(x, y, TACHO_R, 10.4, TACHO_TOP, 90, P, 0.3)),
    L(k.ring(x, y, TACHO_R - 2.4, TACHO_TOP, P, 64)),
    L(ticks.minor),
    L(ticks.major, { tone: "mid" }),
  ].join("");
}

/** The spanner, left on the bench. */
function wrench() {
  const tilt = 0.12;
  const [x, y] = [14, 60];
  const polar = (cx: number, r: number, angle: number): k.Plane => [cx + r * Math.cos(angle), r * Math.sin(angle)];
  const arc = (cx: number, r: number, from: number, to: number) => Array.from({ length: 11 }, (_, i) => polar(cx, r, from + ((to - from) * i) / 10));
  /** A head between the two sides of the handle (`from` to `to`), with its jaw open towards `open`. */
  const head = (cx: number, r: number, from: number, to: number, open: number) => {
    const wall = (side: number) => polar(cx, r * 0.55, open + side * 1.15);
    return [...arc(cx, r, from, open - 0.52), wall(-1), polar(cx, r * 0.3, open + Math.PI), wall(1), ...arc(cx, r, open + 0.52, to)];
  };
  const ring = [...head(0, 11, 0.32, TAU - 0.32, Math.PI + 0.25), ...head(58, 8.5, Math.PI + 0.36, 3 * Math.PI - 0.36, TAU + 0.25)];
  const placed = ring.map(([px, py]): k.Plane => [x + px * Math.cos(tilt) - py * Math.sin(tilt), y + px * Math.sin(tilt) + py * Math.cos(tilt)]);
  return S(k.extrude(placed, 0, 3, P, { convex: false }), { tone: "mid" });
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => clamp(value) ** 2 * (3 - 2 * clamp(value));

export interface Mechanism {
  stop(): void;
}

export function mountMechanism(host: HTMLElement, kind: Breakdown): Mechanism {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const shells = { A: gearShell("A", A), B: gearShell("B", B), C: gearShell("C", C), D: gearShell("D", D) };
  const order = (["A", "B", "C", "D"] as const).toSorted((a, b) => k.depthOf([...{ A, B, C, D }[a].at, 0], P) - k.depthOf([...{ A, B, C, D }[b].at, 0], P));
  const jam: k.Plane = [C.at[0] - pitchR(C.teeth) * Math.cos(degrees(8)) + 1, C.at[1] - pitchR(C.teeth) * Math.sin(degrees(8)) + 1];
  const [tx, ty] = TACHO;
  host.innerHTML = `<svg class="mech" data-kind="${kind}" viewBox="0 0 ${WIDTH} ${HEIGHT}" aria-hidden="true"><style>${CSS}</style>
${plate()}
${hose(curve([[D.at[0], D.at[1] + 10, 2], [D.at[0], D.at[1] + 34, 2], [tx - 4, ty - 44, 2], [tx - 4, ty - 20, 2]]))}
${[A, B, C, D].toSorted((a, b) => k.depthOf([...a.at, 0], P) - k.depthOf([...b.at, 0], P)).map((g) => (g === A ? motor() : post(g))).join("")}
${hose(curve([[A.at[0], A.at[1] + 22, 8], [A.at[0], A.at[1] + 36, 6], [BOX.x + 22, BOX.y - 14, 6], [BOX.x + 22, BOX.y, 8]]))}
${order.map((n) => shells[n].walls).join("")}${order.map((n) => shells[n].face).join("")}
${[A, B, C, D].map(cap).join("")}
${kind === "jammed" ? `<g class="part">${looseNut(jam[0], jam[1], TOP - 1, 0.5)}</g>` : ""}
${controlBox()}
<g data-cable>${hose("")}</g><g data-plug>${plug()}</g>
${S(k.cylinder(...GLAND, 6, 0, 3, P, 28, 0.5), { tone: "mid" })}${S(k.cylinder(...GLAND, 3.6, 3, 4, P, 24, 0.5), { tone: "mid" })}
${wrench()}${tacho()}
<path class="iso-line mech-needle"/>${S(k.cylinder(tx, ty, 2.6, TACHO_TOP, 1.6, P, 20), { tone: "hi" })}</svg>`;

  const find = <T extends Element = SVGElement>(selector: string) => host.querySelector<T>(selector)!;
  const parts = Object.fromEntries(
    order.map((name) => [name, [find(`[data-walls="${name}"]`), find(`[data-face="${name}"]`)].flatMap((node) => [...node.querySelectorAll<SVGElement>("[data-d]")])]),
  );
  const needle = find(".mech-needle");
  const plugNode = find("[data-plug]");
  const cable = [...host.querySelectorAll("[data-cable] path")];
  find("[data-lamp]").dataset.lamp = kind === "jammed" ? "fault" : "";
  if (kind === "unplugged") find("[data-plug-body]").classList.add("part");

  let turn = 0.2;
  let speed = kind === "unplugged" ? SPEED : 0;
  let shown = 0;
  let clock = 0;
  let last = 0;
  let frame = 0;

  function drawGear(name: string, gear: Gear, angle: number) {
    const d = gearPaths(gear, angle);
    for (const path of parts[name]!) path.setAttribute("d", d[path.dataset.d!]!);
  }

  function draw() {
    const b = meshed(A, turn, B);
    const c = meshed(B, b, C);
    drawGear("A", A, turn);
    drawGear("B", B, b);
    drawGear("C", C, c);
    drawGear("D", D, meshed(C, c, D));
    const angle = (-2 * Math.PI) / 3 + ((4 * Math.PI) / 3) * clamp(shown);
    const tip: k.Plane = [Math.sin(angle), -Math.cos(angle)];
    needle.setAttribute("d", k.lineOnTop([tx - tip[0] * 4, ty - tip[1] * 4], [tx + tip[0] * (TACHO_R - 5), ty + tip[1] * (TACHO_R - 5)], TACHO_TOP + 0.4, P));
    // Every few seconds the plug approaches the socket, like the page to the server.
    const out = kind !== "unplugged" ? -7 : 14 - (still ? 0 : 7 * smooth((clock % 3) / 0.5) * (1 - smooth(((clock % 3) - 0.8) / 0.6)));
    plugNode.setAttribute("transform", k.translateAlong(P, [out, 0, 0]));
    const tail = BOX.x + BOX.w + 25.6 + out;
    const d = curve([[tail, PLUG_Y, 7], [tail + 14, PLUG_Y, 7], [GLAND[0], GLAND[1] - 10, 20], [...GLAND, 7]]);
    for (const path of cable) path.setAttribute("d", d);
  }

  function step(now: number) {
    const dt = last ? Math.min((now - last) / 1000, 1 / 20) : 1 / 60;
    last = now;
    clock += dt;
    if (kind === "jammed") {
      // The motor pushes, the nut stops it and everything goes back. After six attempts it gives up.
      const beat = clock % 2.4;
      const push = clock < 14.4 ? smooth(beat / 0.14) * (1 - smooth((beat - 0.75) / 0.3)) : 0;
      turn = 0.2 + push * (0.11 + 0.012 * Math.sin(clock * 70));
      shown = push * 0.06;
    } else {
      // Without current, the gears run down.
      speed = speed < 0.003 ? 0 : speed * Math.exp(-dt / 1.1);
      turn += speed * TAU * dt;
      shown += ((speed / SPEED) * 0.72 - shown) * (1 - Math.exp(-dt / 0.25));
    }
    draw();
    frame = requestAnimationFrame(step);
  }

  draw();
  if (!still) frame = requestAnimationFrame(step);

  return {
    stop() {
      cancelAnimationFrame(frame);
      host.replaceChildren();
    },
  };
}
