/**
 * Brand placeholder imagery (DESIGN.md §5.4, DECISIONS.md "Design system v2").
 *
 * Until real photography exists, product media is a generated "still life":
 * a tonal ground with soft side light and a quiet silhouette of the piece in its
 * colourway. No third-party imagery is used. Output is a self-contained SVG.
 */

export const PLACEHOLDER_KINDS = [
  // bags
  "tote", "shoulder", "clutch", "minaudiere", "tophandle", "bucket", "briefcase",
  "crossbody", "hobo", "weekender", "pouch", "frame",
  // ready-to-wear
  "coat", "blazer", "knit", "trousers", "shirt", "dress", "skirt", "cape", "jacket",
  // footwear
  "loafer", "chelsea", "derby", "sneaker", "flat", "heeledboot", "mule", "slingback",
] as const;
export type PlaceholderKind = (typeof PLACEHOLDER_KINDS)[number];

export function isPlaceholderKind(v: string): v is PlaceholderKind {
  return (PLACEHOLDER_KINDS as readonly string[]).includes(v);
}

const HEX = /^[0-9a-f]{6}$/i;
export function isHex(v: string): boolean {
  return HEX.test(v);
}

type Rgb = [number, number, number];
const toRgb = (hex: string): Rgb => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const toHex = (rgb: Rgb) => "#" + rgb.map((c) => Math.round(Math.max(0, Math.min(255, c))).toString(16).padStart(2, "0")).join("");
const mix = (a: string, b: string, t: number) => {
  const A = toRgb(a), B = toRgb(b);
  return toHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
};
const luminance = (hex: string) => {
  const [r, g, b] = toRgb(hex).map((c) => c / 255) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** Grounds, from light to dark. Chosen so the piece always separates from the ground. */
const GROUNDS = ["ede6da", "e3d9c9", "d6cab7", "c9bba6", "2a2520", "1c1915"];

export function pickGround(colorHex: string, variant = 0): string {
  const l = luminance(colorHex);
  const light = ["ede6da", "e3d9c9", "d6cab7"];
  const mid = ["c9bba6", "d6cab7"];
  const dark = ["2a2520", "1c1915"];
  const pool = l > 0.7 ? mid : l < 0.08 ? light : variant % 4 === 3 ? dark : light;
  return pool[variant % pool.length] ?? GROUNDS[0]!;
}

interface Palette {
  fill: string;
  shade: string;
  light: string;
  stitch: string;
  metal: string;
}

function palette(colorHex: string): Palette {
  const c = `#${colorHex}`;
  return {
    fill: c,
    shade: mix(colorHex, "000000", 0.28),
    light: mix(colorHex, "ffffff", 0.16),
    stitch: luminance(colorHex) > 0.5 ? mix(colorHex, "000000", 0.35) : mix(colorHex, "ffffff", 0.4),
    metal: "#b8955d",
  };
}

/* ── Drawings: 400 × 500 canvas, floor at y = 400 ─────────────────── */

const stitch = (p: Palette, d: string) =>
  `<path d="${d}" fill="none" stroke="${p.stitch}" stroke-width="1.1" stroke-dasharray="3 3" opacity=".75"/>`;

const DRAW: Record<PlaceholderKind, (p: Palette) => string> = {
  tote: (p) => `
    <path d="M150 222 C150 150 250 150 250 222" fill="none" stroke="${p.shade}" stroke-width="9"/>
    <path d="M168 222 C168 168 232 168 232 222" fill="none" stroke="${p.fill}" stroke-width="7"/>
    <path d="M104 222 L296 222 L312 400 L88 400 Z" fill="${p.fill}"/>
    <path d="M104 222 L296 222 L298 240 L102 240 Z" fill="${p.shade}" opacity=".35"/>
    ${stitch(p, "M110 232 L290 232 M100 390 L300 390")}
    <path d="M296 222 L312 400 L292 400 L282 222 Z" fill="${p.shade}" opacity=".45"/>`,
  shoulder: (p) => `
    <path d="M132 262 C140 120 260 120 268 262" fill="none" stroke="${p.shade}" stroke-width="5"/>
    <rect x="118" y="258" width="164" height="140" rx="10" fill="${p.fill}"/>
    <path d="M118 268 Q118 258 128 258 L272 258 Q282 258 282 268 L282 322 Q200 352 118 322 Z" fill="${p.light}"/>
    ${stitch(p, "M126 266 L274 266 L274 318 Q200 344 126 318 Z")}
    <rect x="192" y="326" width="16" height="12" fill="${p.metal}"/>
    <rect x="262" y="258" width="20" height="140" rx="10" fill="${p.shade}" opacity=".35"/>`,
  clutch: (p) => `
    <rect x="86" y="300" width="228" height="98" fill="${p.fill}"/>
    <path d="M86 300 L314 300 L200 362 Z" fill="${p.light}"/>
    ${stitch(p, "M94 306 L306 306 L200 354 Z")}
    <circle cx="200" cy="360" r="5" fill="${p.metal}"/>
    <rect x="296" y="300" width="18" height="98" fill="${p.shade}" opacity=".35"/>`,
  minaudiere: (p) => `
    <path d="M150 300 C120 120 280 120 250 300" fill="none" stroke="${p.metal}" stroke-width="1.6" stroke-dasharray="4 2"/>
    <rect x="138" y="300" width="124" height="98" rx="20" fill="${p.fill}"/>
    <rect x="134" y="294" width="132" height="10" rx="5" fill="${p.metal}"/>
    <circle cx="200" cy="291" r="7" fill="${p.metal}"/>
    <rect x="240" y="300" width="22" height="98" rx="11" fill="${p.shade}" opacity=".35"/>`,
  tophandle: (p) => `
    <path d="M160 262 C160 190 240 190 240 262" fill="none" stroke="${p.shade}" stroke-width="11"/>
    <path d="M114 262 L286 262 L296 398 L104 398 Z" fill="${p.fill}"/>
    <path d="M114 262 L286 262 L290 318 L110 318 Z" fill="${p.light}"/>
    ${stitch(p, "M120 270 L280 270 L283 310 L117 310 Z")}
    <rect x="190" y="304" width="20" height="18" rx="2" fill="${p.metal}"/>
    <path d="M286 262 L296 398 L280 398 L272 262 Z" fill="${p.shade}" opacity=".4"/>`,
  bucket: (p) => `
    <path d="M150 238 C150 120 250 120 250 238" fill="none" stroke="${p.shade}" stroke-width="5"/>
    <path d="M132 238 L268 238 L284 392 Q200 408 116 392 Z" fill="${p.fill}"/>
    <ellipse cx="200" cy="238" rx="68" ry="12" fill="${p.shade}"/>
    ${stitch(p, "M134 256 Q200 266 266 256")}
    <path d="M176 250 Q170 290 184 300 M224 250 Q230 290 216 300" fill="none" stroke="${p.shade}" stroke-width="2.4"/>
    <path d="M268 238 L284 392 L266 396 L254 240 Z" fill="${p.shade}" opacity=".35"/>`,
  briefcase: (p) => `
    <path d="M176 252 L176 228 Q176 218 186 218 L214 218 Q224 218 224 228 L224 252" fill="none" stroke="${p.shade}" stroke-width="8"/>
    <rect x="78" y="250" width="244" height="148" rx="4" fill="${p.fill}"/>
    <path d="M78 250 L322 250 L322 300 L78 300 Z" fill="${p.light}"/>
    ${stitch(p, "M86 258 L314 258 L314 292 L86 292 Z")}
    <rect x="128" y="292" width="14" height="16" fill="${p.metal}"/>
    <rect x="258" y="292" width="14" height="16" fill="${p.metal}"/>
    <rect x="306" y="250" width="16" height="148" fill="${p.shade}" opacity=".35"/>`,
  crossbody: (p) => `
    <path d="M146 304 L200 80 L254 304" fill="none" stroke="${p.shade}" stroke-width="3.5"/>
    <rect x="138" y="300" width="124" height="98" rx="6" fill="${p.fill}"/>
    <path d="M138 306 Q138 300 144 300 L256 300 Q262 300 262 306 L262 350 L138 350 Z" fill="${p.light}"/>
    ${stitch(p, "M145 307 L255 307 L255 344 L145 344 Z")}
    <rect x="193" y="340" width="14" height="14" rx="7" fill="${p.metal}"/>`,
  hobo: (p) => `
    <path d="M118 286 C110 150 290 150 282 286" fill="none" stroke="${p.shade}" stroke-width="12" stroke-linecap="round"/>
    <path d="M100 286 Q200 312 300 286 Q318 360 270 396 Q200 410 130 396 Q82 360 100 286 Z" fill="${p.fill}"/>
    <path d="M130 300 Q200 318 270 300" fill="none" stroke="${p.shade}" stroke-width="1.5" opacity=".6"/>
    <path d="M300 286 Q318 360 270 396 L254 396 Q296 352 284 292 Z" fill="${p.shade}" opacity=".35"/>`,
  weekender: (p) => `
    <path d="M150 268 C150 200 250 200 250 268" fill="none" stroke="${p.shade}" stroke-width="9"/>
    <path d="M70 290 Q70 262 110 262 L290 262 Q330 262 330 290 L330 398 L70 398 Z" fill="${p.fill}"/>
    <path d="M86 268 L314 268" stroke="${p.metal}" stroke-width="2.5"/>
    ${stitch(p, "M78 300 L322 300 M78 388 L322 388")}
    <rect x="70" y="300" width="30" height="98" fill="${p.shade}" opacity=".25"/>
    <rect x="300" y="300" width="30" height="98" fill="${p.shade}" opacity=".25"/>`,
  pouch: (p) => `
    <rect x="96" y="290" width="208" height="108" rx="14" fill="${p.fill}"/>
    <path d="M110 304 L290 304" stroke="${p.shade}" stroke-width="3"/>
    <rect x="284" y="298" width="10" height="22" rx="2" fill="${p.metal}"/>
    ${stitch(p, "M104 296 L296 296 M104 392 L296 392")}`,
  frame: (p) => `
    <path d="M150 276 C150 200 250 200 250 276" fill="none" stroke="${p.shade}" stroke-width="7"/>
    <path d="M118 282 Q200 262 282 282 L294 396 L106 396 Z" fill="${p.fill}"/>
    <path d="M118 282 Q200 262 282 282" fill="none" stroke="${p.metal}" stroke-width="5"/>
    <circle cx="194" cy="270" r="5" fill="${p.metal}"/><circle cx="206" cy="270" r="5" fill="${p.metal}"/>
    ${stitch(p, "M114 390 L286 390")}`,

  coat: (p) => hanger() + `
    <path d="M150 112 L250 112 L300 150 L312 360 L284 362 L276 230 L280 448 L120 448 L124 230 L116 362 L88 360 L100 150 Z" fill="${p.fill}"/>
    <path d="M178 112 L200 200 L222 112 L238 116 L210 238 L190 238 L162 116 Z" fill="${p.shade}" opacity=".5"/>
    <path d="M200 238 L200 448" stroke="${p.shade}" stroke-width="1.4"/>
    <circle cx="188" cy="276" r="3.5" fill="${p.shade}"/><circle cx="188" cy="326" r="3.5" fill="${p.shade}"/>
    <circle cx="212" cy="276" r="3.5" fill="${p.shade}"/><circle cx="212" cy="326" r="3.5" fill="${p.shade}"/>`,
  blazer: (p) => hanger() + `
    <path d="M152 112 L248 112 L296 148 L306 338 L280 340 L272 220 L274 346 L126 346 L128 220 L120 340 L94 338 L104 148 Z" fill="${p.fill}"/>
    <path d="M176 112 L200 214 L224 112 L240 116 L208 250 L192 250 L160 116 Z" fill="${p.shade}" opacity=".5"/>
    <circle cx="200" cy="286" r="3.5" fill="${p.shade}"/>
    <path d="M226 300 L258 300" stroke="${p.shade}" stroke-width="1.4"/>`,
  knit: (p) => `
    <path d="M152 140 Q200 162 248 140 L300 168 L322 330 L294 336 L278 230 L280 380 L120 380 L122 230 L106 336 L78 330 L100 168 Z" fill="${p.fill}"/>
    <path d="M152 140 Q200 162 248 140 Q200 178 152 140 Z" fill="${p.shade}" opacity=".5"/>
    ${[...Array(10).keys()].map((i) => `<path d="M${126 + i * 16} 362 L${126 + i * 16} 378" stroke="${p.shade}" stroke-width="1.2"/>`).join("")}
    <path d="M140 200 L140 352 M200 200 L200 352 M260 200 L260 352" stroke="${p.shade}" stroke-width=".8" opacity=".35"/>`,
  trousers: (p) => clipHanger() + `
    <path d="M136 120 L264 120 L282 450 L218 450 L200 200 L182 450 L118 450 Z" fill="${p.fill}"/>
    <path d="M136 120 L264 120 L265 136 L135 136 Z" fill="${p.shade}" opacity=".45"/>
    <path d="M168 140 L150 450 M232 140 L250 450" stroke="${p.shade}" stroke-width="1" opacity=".5"/>`,
  shirt: (p) => hanger() + `
    <path d="M156 112 L244 112 L292 146 L312 300 L288 306 L272 210 L274 420 L126 420 L128 210 L112 306 L88 300 L108 146 Z" fill="${p.fill}"/>
    <path d="M172 112 L200 140 L228 112 L216 104 L200 120 L184 104 Z" fill="${p.light}"/>
    <path d="M200 140 L200 420" stroke="${p.shade}" stroke-width="1.2"/>
    ${[170, 210, 250, 290, 330, 370].map((y) => `<circle cx="206" cy="${y}" r="2.6" fill="${p.shade}"/>`).join("")}`,
  dress: (p) => hanger() + `
    <path d="M168 112 L176 118 L172 160 M232 112 L224 118 L228 160" stroke="${p.shade}" stroke-width="2" fill="none"/>
    <path d="M166 160 Q200 172 234 160 L246 250 L292 452 L108 452 L154 250 Z" fill="${p.fill}"/>
    <path d="M200 176 Q196 320 170 452 M200 176 Q210 320 236 452" stroke="${p.light}" stroke-width="1.2" fill="none" opacity=".7"/>`,
  skirt: (p) => clipHanger() + `
    <path d="M146 120 L254 120 L300 440 L100 440 Z" fill="${p.fill}"/>
    <path d="M146 120 L254 120 L256 136 L144 136 Z" fill="${p.shade}" opacity=".45"/>
    <path d="M176 138 L150 440 M200 138 L200 440 M224 138 L250 440" stroke="${p.shade}" stroke-width="1" opacity=".45"/>`,
  cape: (p) => hanger() + `
    <path d="M160 112 L240 112 Q340 200 330 440 L70 440 Q60 200 160 112 Z" fill="${p.fill}"/>
    <path d="M176 112 L200 150 L224 112 Z" fill="${p.shade}" opacity=".5"/>
    <path d="M200 150 L200 440" stroke="${p.shade}" stroke-width="1.2"/>
    <rect x="196" y="176" width="8" height="14" fill="${p.metal}"/>`,
  jacket: (p) => hanger() + `
    <path d="M150 112 L250 112 L298 150 L312 330 L286 334 L276 220 L278 340 L122 340 L124 220 L114 334 L88 330 L102 150 Z" fill="${p.fill}"/>
    <path d="M122 322 L278 322 L278 340 L122 340 Z" fill="${p.shade}" opacity=".5"/>
    <path d="M170 112 Q200 128 230 112 L228 100 Q200 114 172 100 Z" fill="${p.shade}" opacity=".6"/>
    <path d="M200 124 L200 340" stroke="${p.metal}" stroke-width="2"/>`,

  loafer: (p) => sole(p, 80, 334) + `
    <path d="M84 392 L84 352 Q90 330 130 326 L196 322 Q232 326 276 346 Q330 362 334 386 L334 392 Z" fill="${p.fill}"/>
    <path d="M200 326 Q236 332 262 344 L250 354 Q226 342 198 340 Z" fill="${p.shade}" opacity=".6"/>
    ${stitch(p, "M196 330 Q236 334 286 356")}
    <path d="M206 342 L246 352" stroke="${p.light}" stroke-width="3"/>`,
  chelsea: (p) => sole(p, 80, 334) + `
    <path d="M88 392 L88 196 L176 196 L180 312 Q206 338 266 348 Q330 360 334 386 L334 392 Z" fill="${p.fill}"/>
    <path d="M140 200 L170 200 L172 300 L142 300 Z" fill="${p.shade}" opacity=".55"/>
    <path d="M100 196 L100 172 L118 172 L118 196" fill="none" stroke="${p.shade}" stroke-width="5"/>
    ${stitch(p, "M180 318 Q210 340 280 352")}`,
  derby: (p) => sole(p, 80, 334) + `
    <path d="M84 392 L84 340 Q92 318 132 316 L190 312 Q236 322 276 344 Q330 360 334 386 L334 392 Z" fill="${p.fill}"/>
    <path d="M150 316 L196 312 L232 336 L172 346 Z" fill="${p.light}"/>
    ${[0, 1, 2, 3].map((i) => `<path d="M${168 + i * 14} ${322 + i * 5} L${176 + i * 14} ${334 + i * 4}" stroke="${p.shade}" stroke-width="2"/>`).join("")}
    ${stitch(p, "M90 360 Q200 348 330 380")}`,
  sneaker: (p) => `
    <path d="M78 402 L334 402 Q340 392 334 378 L80 378 Z" fill="#f4efe6"/>
    <path d="M78 390 L334 390" stroke="#d9cfbf" stroke-width="1"/>
    <path d="M84 378 L84 326 Q92 304 138 304 L196 304 Q240 316 280 336 Q328 354 334 378 Z" fill="${p.fill}"/>
    <path d="M150 306 L202 306 L240 330 L176 340 Z" fill="${p.light}"/>
    ${[0, 1, 2, 3].map((i) => `<circle cx="${170 + i * 16}" cy="${314 + i * 6}" r="2.2" fill="${p.shade}"/>`).join("")}
    ${stitch(p, "M92 366 L330 366")}`,
  flat: (p) => sole(p, 90, 330, 6) + `
    <path d="M92 394 L92 372 Q96 352 140 350 Q200 352 252 356 Q326 362 330 386 L330 394 Z" fill="${p.fill}"/>
    <path d="M140 352 Q200 344 252 356 Q200 364 140 352 Z" fill="${p.shade}" opacity=".55"/>
    <path d="M190 350 q8 -8 16 0 q-8 8 -16 0" fill="${p.light}"/>`,
  heeledboot: (p) => `
    <path d="M96 400 L112 400 L114 330 L100 330 Z" fill="${p.shade}"/>
    <path d="M114 330 Q180 340 246 380 Q300 400 334 398 L334 404 Q290 406 244 392 Q180 356 114 346 Z" fill="${p.shade}"/>
    <path d="M100 330 L100 150 L178 150 L182 300 Q214 340 260 370 Q320 390 334 396 Q300 402 252 384 Q190 352 114 344 Z" fill="${p.fill}"/>
    ${stitch(p, "M110 156 L110 330 M170 156 L174 300")}`,
  mule: (p) => `
    <path d="M96 400 L114 400 L116 360 L98 360 Z" fill="${p.shade}"/>
    <path d="M98 360 Q200 370 334 398 L334 402 Q200 382 116 374 Z" fill="${p.shade}"/>
    <path d="M196 380 Q206 340 250 336 Q320 350 334 396 Q280 390 196 380 Z" fill="${p.fill}"/>
    ${stitch(p, "M210 372 Q220 348 252 346 Q300 356 322 386")}`,
  slingback: (p) => `
    <path d="M94 400 L108 400 L114 322 L98 322 Z" fill="${p.shade}"/>
    <path d="M98 322 Q180 336 246 376 Q300 398 334 398 L334 403 Q290 404 244 390 Q180 352 112 336 Z" fill="${p.shade}"/>
    <path d="M200 356 Q214 320 256 324 Q322 344 334 396 Q290 398 244 384 Z" fill="${p.fill}"/>
    <path d="M106 324 Q130 300 172 316" fill="none" stroke="${p.fill}" stroke-width="5"/>
    <rect x="166" y="312" width="8" height="8" fill="${p.metal}"/>`,
};

function hanger(): string {
  return `
    <path d="M200 70 q0 -16 12 -16 q10 0 10 10" fill="none" stroke="#8a7f70" stroke-width="2.4"/>
    <path d="M200 70 L120 112 L280 112 Z" fill="none" stroke="#8a7f70" stroke-width="2.4"/>`;
}
function clipHanger(): string {
  return `
    <path d="M200 70 q0 -16 12 -16 q10 0 10 10" fill="none" stroke="#8a7f70" stroke-width="2.4"/>
    <path d="M200 70 L200 96 M130 96 L270 96" stroke="#8a7f70" stroke-width="2.4"/>
    <rect x="142" y="96" width="10" height="26" fill="#8a7f70"/><rect x="248" y="96" width="10" height="26" fill="#8a7f70"/>`;
}
function sole(p: Palette, x0: number, x1: number, h = 10): string {
  return `<path d="M${x0} ${402 - h} L${x1} ${402 - h} Q${x1 + 4} ${402 - h / 2} ${x1 - 6} 402 L${x0} 402 Z" fill="${mix(p.shade.slice(1), "000000", 0.35)}"/>
    <rect x="${x0}" y="${402 - h - 10}" width="34" height="${h + 10}" fill="${mix(p.shade.slice(1), "000000", 0.35)}"/>`;
}

const isFootwear = (k: PlaceholderKind) =>
  ["loafer", "chelsea", "derby", "sneaker", "flat", "heeledboot", "mule", "slingback"].includes(k);
const isGarment = (k: PlaceholderKind) =>
  ["coat", "blazer", "knit", "trousers", "shirt", "dress", "skirt", "cape", "jacket"].includes(k);

export interface PlaceholderOptions {
  kind: PlaceholderKind;
  color: string; // 6-digit hex without '#'
  ground?: string; // 6-digit hex without '#'
  width?: number;
  height?: number;
  /** Mirror horizontally — used for the second gallery angle. */
  flip?: boolean;
  /** Zoom into the piece — used for "detail" crops. */
  detail?: boolean;
}

export function renderPlaceholderSvg(o: PlaceholderOptions): string {
  const width = o.width ?? 800;
  const height = o.height ?? 1000;
  const ground = o.ground ?? pickGround(o.color);
  const dark = luminance(ground) < 0.2;
  const p = palette(o.color);
  const floor = mix(ground, dark ? "000000" : "5c5853", dark ? 0.35 : 0.12);
  const light = mix(ground, "ffffff", dark ? 0.12 : 0.45);
  const shadowOpacity = dark ? 0.55 : 0.22;
  const garment = isGarment(o.kind);
  const vb = o.detail ? (isFootwear(o.kind) ? "50 190 320 320" : garment ? "40 90 320 320" : "60 150 280 280") : "0 0 400 500";
  const transform = o.flip ? ` transform="translate(400 0) scale(-1 1)"` : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${vb}" preserveAspectRatio="xMidYMid slice" role="img">
  <defs>
    <radialGradient id="l" cx="22%" cy="18%" r="85%"><stop offset="0" stop-color="${light}"/><stop offset="1" stop-color="#${ground}"/></radialGradient>
    <linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#${ground}" stop-opacity="0"/><stop offset="1" stop-color="${floor}"/></linearGradient>
    <filter id="b" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="9"/></filter>
  </defs>
  <rect x="-400" y="-500" width="1200" height="1500" fill="url(#l)"/>
  ${garment ? "" : `<rect x="-400" y="330" width="1200" height="700" fill="url(#f)"/>`}
  <g${transform}>
    ${garment ? `<ellipse cx="214" cy="290" rx="120" ry="200" fill="#000" opacity="${shadowOpacity * 0.35}" filter="url(#b)"/>` : `<ellipse cx="214" cy="404" rx="150" ry="9" fill="#000" opacity="${shadowOpacity}" filter="url(#b)"/>`}
    ${DRAW[o.kind](p)}
  </g>
</svg>`;
}

/** Build the URL served by /api/media/placeholder. */
export function placeholderUrl(o: { kind: PlaceholderKind; color: string; ground?: string; flip?: boolean; detail?: boolean }): string {
  const q = new URLSearchParams({ k: o.kind, c: o.color.replace("#", "").toLowerCase() });
  if (o.ground) q.set("g", o.ground);
  if (o.flip) q.set("flip", "1");
  if (o.detail) q.set("detail", "1");
  return `/api/media/placeholder?${q.toString()}`;
}
