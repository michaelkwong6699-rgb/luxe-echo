/**
 * Seed catalogue: 40 original Luxe Echo designs (DESIGN.md §12 M1).
 * Names follow the house convention of musical terms (resonance / echo).
 * All designs, names and copy are Luxe Echo's own. Prices are USD baselines (DECISIONS.md D7).
 */
import type { PlaceholderKind } from "@/modules/cms/placeholder";

export type CategorySlug = "bags" | "ready-to-wear" | "footwear";

export interface Colour {
  name: string;
  hex: string; // without '#'
}

export interface SeedProduct {
  slug: string;
  title: string;
  subtitle: string;
  category: CategorySlug;
  kind: PlaceholderKind;
  line: string;
  material: string;
  description: string;
  price: string; // decimal string, USD
  craftHours: number;
  editionSize: number;
  colours: Colour[];
  sizes: string[] | null;
  collections: string[];
}

export const C = {
  ink: { name: "Ink", hex: "1c1a18" },
  cognac: { name: "Cognac", hex: "8a4b2a" },
  bone: { name: "Bone", hex: "d9cdba" },
  bordeaux: { name: "Bordeaux", hex: "5a1f24" },
  olive: { name: "Olive", hex: "5b5a3e" },
  taupe: { name: "Taupe", hex: "8c7b6b" },
  midnight: { name: "Midnight", hex: "1f2633" },
  camel: { name: "Camel", hex: "b08455" },
  ivory: { name: "Ivory", hex: "ede5d6" },
  chocolate: { name: "Chocolate", hex: "4a3022" },
  slate: { name: "Slate", hex: "5f5e5b" },
  sage: { name: "Sage", hex: "8a9077" },
  oxblood: { name: "Oxblood", hex: "4b1a1c" },
  sand: { name: "Sand", hex: "c2ab88" },
} satisfies Record<string, Colour>;

const RTW_SIZES = ["XS", "S", "M", "L", "XL"];
const SHOE_SIZES = ["36", "37", "38", "39", "40", "41", "42", "43", "44"];

export const SEED_CATEGORIES: { slug: CategorySlug; name: string; description: string }[] = [
  { slug: "bags", name: "Bags", description: "Structured totes, soft shoulder bags and evening clutches." },
  { slug: "ready-to-wear", name: "Ready-to-wear", description: "Tailoring, knitwear and outerwear from our own patterns." },
  { slug: "footwear", name: "Footwear", description: "Loafers, boots and leather sneakers." },
];

export const SEED_COLLECTIONS = [
  { slug: "new-arrivals", title: "New Arrivals", description: "The latest pieces from the atelier." },
  { slug: "atelier-line", title: "The Atelier Line", description: "Our signature pieces, made in numbered runs." },
  { slug: "nocturne", title: "Nocturne", description: "For evenings: satin, suede and fine chain." },
  { slug: "essentials", title: "The Essentials", description: "Pieces to wear every day, for years." },
];

const NEW = "new-arrivals";
const ATELIER = "atelier-line";
const NIGHT = "nocturne";
const ESS = "essentials";

export const SEED_PRODUCTS: SeedProduct[] = [
  // ── Bags (14) ────────────────────────────────────────────────────
  {
    slug: "cadence-tote", title: "Cadence Tote", subtitle: "Full-grain calfskin, large", category: "bags", kind: "tote",
    line: "The Atelier Line", material: "Full-grain calfskin, cotton-twill lining, solid brass hardware",
    description: "Our signature tote, cut from a single hide where the grain is tightest. The sides are hand-turned and the edges painted and burnished three times, so the bag holds its line for years while the leather softens around it.",
    price: "3200.00", craftHours: 38, editionSize: 120, colours: [C.ink, C.cognac, C.bone], sizes: null, collections: [NEW, ATELIER, ESS],
  },
  {
    slug: "cadence-tote-small", title: "Cadence Tote Small", subtitle: "Full-grain calfskin, small", category: "bags", kind: "tote",
    line: "The Atelier Line", material: "Full-grain calfskin, cotton-twill lining, solid brass hardware",
    description: "The Cadence in a smaller proportion, with a detachable shoulder strap. The same hand-turned construction and three-pass edge finish as the original.",
    price: "2650.00", craftHours: 32, editionSize: 120, colours: [C.ink, C.bordeaux, C.sand], sizes: null, collections: [ATELIER],
  },
  {
    slug: "refrain-shoulder-bag", title: "Refrain Shoulder Bag", subtitle: "Soft nappa, flap closure", category: "bags", kind: "shoulder",
    line: "The Atelier Line", material: "Nappa lambskin, suede lining, solid brass push-lock",
    description: "A soft shoulder bag with a deep curved flap and a push-lock cast in solid brass. The strap is cut long enough to sit comfortably under the arm over a coat.",
    price: "2900.00", craftHours: 30, editionSize: 90, colours: [C.cognac, C.ink, C.olive], sizes: null, collections: [NEW, ATELIER],
  },
  {
    slug: "coda-clutch", title: "Coda Clutch", subtitle: "Envelope clutch in calfskin", category: "bags", kind: "clutch",
    line: "Nocturne", material: "Box calfskin, lambskin lining, magnetic closure",
    description: "A slim envelope clutch with a single folded flap and a hidden magnetic closure. Box calf gives it a quiet sheen that deepens with handling.",
    price: "1450.00", craftHours: 14, editionSize: 150, colours: [C.ink, C.bordeaux, C.ivory], sizes: null, collections: [NIGHT],
  },
  {
    slug: "nocturne-minaudiere", title: "Nocturne Minaudière", subtitle: "Silk satin, gilt frame", category: "bags", kind: "minaudiere",
    line: "Nocturne", material: "Silk satin over a hand-shaped frame, gilt brass, fine curb chain",
    description: "An evening minaudière in silk satin, wrapped by hand over a rigid frame and finished with a gilt clasp. Holds a phone, a card case and a lipstick.",
    price: "2450.00", craftHours: 26, editionSize: 60, colours: [C.midnight, C.oxblood, C.ivory], sizes: null, collections: [NEW, NIGHT],
  },
  {
    slug: "aria-top-handle", title: "Aria Top Handle", subtitle: "Structured, turn-lock flap", category: "bags", kind: "tophandle",
    line: "The Atelier Line", material: "Grained calfskin, goat-leather lining, solid brass turn-lock",
    description: "A structured top-handle bag with a rolled handle stitched around a leather core. The turn-lock is milled from solid brass and hand-polished.",
    price: "3900.00", craftHours: 44, editionSize: 60, colours: [C.cognac, C.ink, C.bone], sizes: null, collections: [NEW, ATELIER],
  },
  {
    slug: "interval-bucket-bag", title: "Interval Bucket Bag", subtitle: "Suede, drawstring closure", category: "bags", kind: "bucket",
    line: "Essentials", material: "Calf suede, cotton lining, leather drawstring",
    description: "An unlined-look bucket bag in dense calf suede, cinched with a hand-cut leather drawstring. Light enough to carry all day.",
    price: "1950.00", craftHours: 18, editionSize: 140, colours: [C.taupe, C.chocolate, C.sage], sizes: null, collections: [ESS],
  },
  {
    slug: "octave-briefcase", title: "Octave Briefcase", subtitle: "Saddle-stitched, two locks", category: "bags", kind: "briefcase",
    line: "The Atelier Line", material: "Vegetable-tanned bridle leather, linen-saddle stitching, brass locks",
    description: "A briefcase saddle-stitched entirely by hand with waxed linen thread, two stitches at a time. Bridle leather darkens and polishes with use.",
    price: "4800.00", craftHours: 52, editionSize: 40, colours: [C.chocolate, C.ink], sizes: null, collections: [ATELIER],
  },
  {
    slug: "verse-crossbody", title: "Verse Crossbody", subtitle: "Compact, adjustable strap", category: "bags", kind: "crossbody",
    line: "Essentials", material: "Grained calfskin, microsuede lining, brass hardware",
    description: "A compact crossbody with an adjustable strap and one interior slip pocket. Sized for the essentials and nothing more.",
    price: "1350.00", craftHours: 12, editionSize: 200, colours: [C.ink, C.camel, C.olive], sizes: null, collections: [NEW, ESS],
  },
  {
    slug: "prelude-hobo", title: "Prelude Hobo", subtitle: "Slouched nappa, rolled strap", category: "bags", kind: "hobo",
    line: "Essentials", material: "Washed nappa lambskin, unlined",
    description: "A slouched hobo in washed nappa that falls naturally against the body. The rolled strap is stitched around a soft core so it never cuts in.",
    price: "2200.00", craftHours: 20, editionSize: 120, colours: [C.camel, C.ink, C.bone], sizes: null, collections: [ESS],
  },
  {
    slug: "fugue-frame-bag", title: "Fugue Frame Bag", subtitle: "Kiss-lock frame, calfskin", category: "bags", kind: "frame",
    line: "Nocturne", material: "Box calfskin, lambskin lining, gilt-brass frame",
    description: "A frame bag with a gilt kiss-lock, its body moulded by hand over a wooden form. A small piece with real presence.",
    price: "2750.00", craftHours: 34, editionSize: 70, colours: [C.bordeaux, C.ink], sizes: null, collections: [NIGHT],
  },
  {
    slug: "motet-mini-bag", title: "Motet Mini Bag", subtitle: "Top handle and shoulder strap", category: "bags", kind: "tophandle",
    line: "The Atelier Line", material: "Grained calfskin, goat-leather lining, solid brass turn-lock",
    description: "The Aria's architecture reduced to a mini, with both a top handle and a detachable shoulder strap.",
    price: "2350.00", craftHours: 28, editionSize: 90, colours: [C.sage, C.ink, C.ivory], sizes: null, collections: [NEW, ATELIER],
  },
  {
    slug: "overture-weekender", title: "Overture Weekender", subtitle: "Canvas and calfskin", category: "bags", kind: "weekender",
    line: "Essentials", material: "Heavy cotton canvas, calfskin trims, brass zip",
    description: "A weekend bag in heavy cotton canvas trimmed in calfskin, with a full-length brass zip. Fits under an aircraft seat.",
    price: "2400.00", craftHours: 22, editionSize: 80, colours: [C.sand, C.olive, C.midnight], sizes: null, collections: [ESS],
  },
  {
    slug: "tacet-pouch", title: "Tacet Pouch", subtitle: "Zipped pouch in calfskin", category: "bags", kind: "pouch",
    line: "Essentials", material: "Grained calfskin, cotton lining, brass zip",
    description: "A flat zipped pouch for documents or a tablet, finished with a hand-painted edge and a single leather pull.",
    price: "1200.00", craftHours: 9, editionSize: 200, colours: [C.ink, C.cognac, C.bordeaux], sizes: null, collections: [ESS],
  },

  // ── Ready-to-wear (14) ───────────────────────────────────────────
  {
    slug: "adagio-wool-coat", title: "Adagio Wool Coat", subtitle: "Double-faced wool, double-breasted", category: "ready-to-wear", kind: "coat",
    line: "The Atelier Line", material: "Double-faced virgin wool, hand-finished seams",
    description: "A double-breasted coat in double-faced wool. Each seam is hand-closed so the coat needs no lining and moves with the body.",
    price: "2800.00", craftHours: 30, editionSize: 80, colours: [C.camel, C.ink, C.slate], sizes: RTW_SIZES, collections: [NEW, ATELIER],
  },
  {
    slug: "sostenuto-trench", title: "Sostenuto Trench", subtitle: "Cotton gabardine", category: "ready-to-wear", kind: "coat",
    line: "Essentials", material: "Tightly woven cotton gabardine, horn buttons",
    description: "A long trench in dense cotton gabardine with horn buttons and a back yoke cut on the bias to let rain run off.",
    price: "2100.00", craftHours: 22, editionSize: 120, colours: [C.sand, C.midnight], sizes: RTW_SIZES, collections: [ESS],
  },
  {
    slug: "largo-tailored-blazer", title: "Largo Tailored Blazer", subtitle: "Half-canvassed wool", category: "ready-to-wear", kind: "blazer",
    line: "The Atelier Line", material: "Wool flannel, half-canvas construction, horn buttons",
    description: "A soft-shouldered blazer with a half-canvas front that shapes itself to the wearer over time. Hand-sewn buttonholes.",
    price: "1850.00", craftHours: 24, editionSize: 100, colours: [C.slate, C.ink, C.camel], sizes: RTW_SIZES, collections: [NEW, ATELIER],
  },
  {
    slug: "lento-cashmere-crewneck", title: "Lento Cashmere Crewneck", subtitle: "Two-ply cashmere", category: "ready-to-wear", kind: "knit",
    line: "Essentials", material: "Two-ply cashmere, fully fashioned",
    description: "A fully fashioned crewneck in two-ply cashmere, knitted to shape rather than cut, so the seams lie flat and the fit holds.",
    price: "890.00", craftHours: 8, editionSize: 300, colours: [C.ivory, C.camel, C.midnight, C.sage], sizes: RTW_SIZES, collections: [NEW, ESS],
  },
  {
    slug: "cantabile-turtleneck", title: "Cantabile Turtleneck", subtitle: "Fine-gauge cashmere", category: "ready-to-wear", kind: "knit",
    line: "Essentials", material: "Fine-gauge cashmere",
    description: "A fine-gauge turtleneck that sits neatly under tailoring. The collar is knitted double so it folds cleanly.",
    price: "780.00", craftHours: 7, editionSize: 300, colours: [C.ink, C.bone, C.oxblood], sizes: RTW_SIZES, collections: [ESS],
  },
  {
    slug: "rubato-cardigan", title: "Rubato Cardigan", subtitle: "Cashmere and silk", category: "ready-to-wear", kind: "knit",
    line: "The Atelier Line", material: "Cashmere-silk blend, mother-of-pearl buttons",
    description: "A relaxed cardigan in a cashmere and silk blend with a soft sheen, closed with mother-of-pearl buttons.",
    price: "1150.00", craftHours: 10, editionSize: 150, colours: [C.taupe, C.ivory], sizes: RTW_SIZES, collections: [ATELIER],
  },
  {
    slug: "tempo-pleated-trousers", title: "Tempo Pleated Trousers", subtitle: "Wool, double pleat", category: "ready-to-wear", kind: "trousers",
    line: "Essentials", material: "Tropical wool, cotton waistband lining",
    description: "High-waisted trousers with a double forward pleat and a long, straight leg. Tropical wool keeps them comfortable year-round.",
    price: "720.00", craftHours: 9, editionSize: 200, colours: [C.slate, C.ink, C.camel], sizes: RTW_SIZES, collections: [ESS],
  },
  {
    slug: "andante-wide-leg-trousers", title: "Andante Wide-Leg Trousers", subtitle: "Silk-wool crepe", category: "ready-to-wear", kind: "trousers",
    line: "Nocturne", material: "Silk-wool crepe",
    description: "Fluid wide-leg trousers in silk-wool crepe, with a pressed crease that falls cleanly over the shoe.",
    price: "980.00", craftHours: 10, editionSize: 120, colours: [C.ink, C.ivory], sizes: RTW_SIZES, collections: [NIGHT],
  },
  {
    slug: "legato-silk-shirt", title: "Legato Silk Shirt", subtitle: "Sand-washed silk", category: "ready-to-wear", kind: "shirt",
    line: "Essentials", material: "Sand-washed silk crepe de chine, mother-of-pearl buttons",
    description: "A relaxed shirt in sand-washed silk with a matte hand. French seams throughout and mother-of-pearl buttons.",
    price: "690.00", craftHours: 7, editionSize: 200, colours: [C.ivory, C.midnight, C.sage], sizes: RTW_SIZES, collections: [NEW, ESS],
  },
  {
    slug: "dolce-slip-dress", title: "Dolce Slip Dress", subtitle: "Bias-cut silk satin", category: "ready-to-wear", kind: "dress",
    line: "Nocturne", material: "Heavy silk satin, cut on the bias",
    description: "A bias-cut slip dress in heavy silk satin. The hem is hand-rolled and the straps adjust at the back.",
    price: "1250.00", craftHours: 12, editionSize: 100, colours: [C.oxblood, C.ink, C.bone], sizes: RTW_SIZES, collections: [NEW, NIGHT],
  },
  {
    slug: "pianissimo-wrap-skirt", title: "Pianissimo Wrap Skirt", subtitle: "Wool crepe, midi", category: "ready-to-wear", kind: "skirt",
    line: "Essentials", material: "Wool crepe, silk lining",
    description: "A midi wrap skirt in wool crepe, lined in silk, that ties at the side and moves easily.",
    price: "640.00", craftHours: 7, editionSize: 150, colours: [C.camel, C.ink], sizes: RTW_SIZES, collections: [ESS],
  },
  {
    slug: "maestoso-cape", title: "Maestoso Cape", subtitle: "Alpaca-wool blend", category: "ready-to-wear", kind: "cape",
    line: "The Atelier Line", material: "Brushed alpaca-wool blend, horn toggle",
    description: "A generous cape in brushed alpaca and wool with hand-finished arm openings and a single horn toggle at the throat.",
    price: "2400.00", craftHours: 20, editionSize: 60, colours: [C.oxblood, C.camel], sizes: ["S/M", "M/L"], collections: [ATELIER],
  },
  {
    slug: "allegro-suede-jacket", title: "Allegro Suede Jacket", subtitle: "Goat suede blouson", category: "ready-to-wear", kind: "jacket",
    line: "The Atelier Line", material: "Goat suede, silk-cotton lining, brass zip",
    description: "A blouson in supple goat suede with a ribbed knit hem and a brass zip. Each jacket is cut from matched skins.",
    price: "2600.00", craftHours: 26, editionSize: 70, colours: [C.chocolate, C.taupe, C.olive], sizes: RTW_SIZES, collections: [NEW, ATELIER],
  },
  {
    slug: "fermata-knit-polo", title: "Fermata Knit Polo", subtitle: "Merino-silk, long sleeve", category: "ready-to-wear", kind: "knit",
    line: "Essentials", material: "Extra-fine merino and silk",
    description: "A long-sleeved knitted polo in extra-fine merino and silk, with a three-button placket.",
    price: "480.00", craftHours: 5, editionSize: 250, colours: [C.midnight, C.sand], sizes: RTW_SIZES, collections: [ESS],
  },

  // ── Footwear (12) ────────────────────────────────────────────────
  {
    slug: "stave-penny-loafer", title: "Stave Penny Loafer", subtitle: "Blake-stitched calfskin", category: "footwear", kind: "loafer",
    line: "Essentials", material: "Full-grain calfskin upper, leather lining, Blake-stitched leather sole",
    description: "A penny loafer with a hand-sewn moccasin toe and a flexible Blake-stitched sole. Resoleable.",
    price: "890.00", craftHours: 9, editionSize: 200, colours: [C.oxblood, C.ink, C.chocolate], sizes: SHOE_SIZES, collections: [NEW, ESS],
  },
  {
    slug: "clef-chelsea-boot", title: "Clef Chelsea Boot", subtitle: "Goodyear-welted calfskin", category: "footwear", kind: "chelsea",
    line: "The Atelier Line", material: "Full-grain calfskin, leather lining, Goodyear-welted leather sole",
    description: "A Chelsea boot on a Goodyear-welted sole, built to be resoled many times. Elastic gussets are set by hand.",
    price: "1250.00", craftHours: 14, editionSize: 150, colours: [C.ink, C.chocolate], sizes: SHOE_SIZES, collections: [NEW, ATELIER],
  },
  {
    slug: "measure-derby", title: "Measure Derby", subtitle: "Grained calfskin, welted", category: "footwear", kind: "derby",
    line: "Essentials", material: "Grained calfskin, leather lining, Goodyear-welted sole",
    description: "A plain-toe derby in grained calfskin with an open lacing that suits a high instep.",
    price: "1050.00", craftHours: 12, editionSize: 150, colours: [C.chocolate, C.ink], sizes: SHOE_SIZES, collections: [ESS],
  },
  {
    slug: "opus-oxford", title: "Opus Oxford", subtitle: "Whole-cut, hand-burnished", category: "footwear", kind: "derby",
    line: "The Atelier Line", material: "Box calfskin, leather lining, Goodyear-welted sole",
    description: "A whole-cut oxford from a single piece of box calf, the toe hand-burnished to a deep shine over several days.",
    price: "1450.00", craftHours: 18, editionSize: 80, colours: [C.oxblood, C.ink], sizes: SHOE_SIZES, collections: [ATELIER],
  },
  {
    slug: "tremolo-leather-sneaker", title: "Tremolo Leather Sneaker", subtitle: "Calfskin, natural rubber", category: "footwear", kind: "sneaker",
    line: "Essentials", material: "Nappa calfskin upper, leather lining, stitched natural-rubber cupsole",
    description: "A low sneaker in nappa calfskin with a stitched natural-rubber cupsole, so it can be resoled rather than replaced.",
    price: "690.00", craftHours: 6, editionSize: 300, colours: [C.ivory, C.ink, C.sage], sizes: SHOE_SIZES, collections: [NEW, ESS],
  },
  {
    slug: "timbre-suede-sneaker", title: "Timbre Suede Sneaker", subtitle: "Calf suede, natural rubber", category: "footwear", kind: "sneaker",
    line: "Essentials", material: "Calf suede upper, leather lining, stitched natural-rubber cupsole",
    description: "The Tremolo in velvety calf suede, treated against water and stains.",
    price: "720.00", craftHours: 6, editionSize: 250, colours: [C.taupe, C.midnight], sizes: SHOE_SIZES, collections: [ESS],
  },
  {
    slug: "trill-ballet-flat", title: "Trill Ballet Flat", subtitle: "Nappa, bow detail", category: "footwear", kind: "flat",
    line: "Essentials", material: "Nappa lambskin, leather lining and sole",
    description: "A ballet flat in nappa lambskin with a slim grosgrain-bound topline and a small hand-tied bow.",
    price: "750.00", craftHours: 7, editionSize: 200, colours: [C.ink, C.bone, C.bordeaux], sizes: SHOE_SIZES.slice(0, 7), collections: [ESS],
  },
  {
    slug: "staccato-heeled-boot", title: "Staccato Heeled Boot", subtitle: "Knee-high, 70mm heel", category: "footwear", kind: "heeledboot",
    line: "Nocturne", material: "Stretch nappa, leather lining, stacked leather heel",
    description: "A knee-high boot in stretch nappa on a 70mm stacked leather heel. Fits close to the leg without a zip.",
    price: "1650.00", craftHours: 16, editionSize: 80, colours: [C.ink, C.chocolate], sizes: SHOE_SIZES.slice(0, 7), collections: [NEW, NIGHT],
  },
  {
    slug: "chord-mule", title: "Chord Mule", subtitle: "Satin, 55mm heel", category: "footwear", kind: "mule",
    line: "Nocturne", material: "Silk satin, leather lining, covered heel",
    description: "An evening mule in silk satin on a covered 55mm heel, with a square toe and a softly padded footbed.",
    price: "820.00", craftHours: 8, editionSize: 120, colours: [C.oxblood, C.ivory, C.midnight], sizes: SHOE_SIZES.slice(0, 7), collections: [NIGHT],
  },
  {
    slug: "lyric-slingback", title: "Lyric Slingback", subtitle: "Calfskin, 60mm heel", category: "footwear", kind: "slingback",
    line: "The Atelier Line", material: "Patent calfskin, leather lining and sole",
    description: "A pointed slingback on a 60mm heel with a fine adjustable strap and a small gilt buckle.",
    price: "890.00", craftHours: 9, editionSize: 120, colours: [C.ink, C.bone], sizes: SHOE_SIZES.slice(0, 7), collections: [ATELIER],
  },
  {
    slug: "bridge-lace-up-boot", title: "Bridge Lace-Up Boot", subtitle: "Waxed suede, commando sole", category: "footwear", kind: "chelsea",
    line: "Essentials", material: "Waxed calf suede, leather lining, Goodyear-welted rubber sole",
    description: "A lace-up ankle boot in waxed suede on a welted rubber sole — for weather, made to be resoled.",
    price: "1150.00", craftHours: 14, editionSize: 120, colours: [C.chocolate, C.olive], sizes: SHOE_SIZES, collections: [ESS],
  },
  {
    slug: "pedal-driving-shoe", title: "Pedal Driving Shoe", subtitle: "Suede, pebbled sole", category: "footwear", kind: "loafer",
    line: "Essentials", material: "Calf suede, unlined, rubber-pebble sole",
    description: "An unlined driving shoe in soft calf suede with a hand-sewn apron and a pebbled rubber sole.",
    price: "720.00", craftHours: 7, editionSize: 200, colours: [C.camel, C.midnight], sizes: SHOE_SIZES, collections: [ESS],
  },
];

/** 27-point Atelier Inspection template (DESIGN.md §1). Category-specific items are appended per product. */
export const QC_BASE = [
  "Leather or fabric free of scars, holes and dye variation",
  "Grain direction consistent across matched panels",
  "Stitch count per inch within tolerance",
  "Stitch tension even, no loose or skipped stitches",
  "Thread ends burnt and secured",
  "Seam allowances flat and trimmed",
  "Edges painted, dried and burnished three times",
  "Edge paint free of drips and bubbles",
  "Hardware free of scratches and plating defects",
  "Hardware screws and rivets secure",
  "Zips and closures run smoothly",
  "Lining seated without puckers",
  "Interior pockets aligned and secured",
  "Symmetry checked against master pattern",
  "Dimensions within ±2 mm of specification",
  "Colour matched to approved swatch under daylight",
  "Odour check: no solvent or glue odour",
  "Adhesive residue removed",
  "Logo stamp centred, crisp and correctly heat-set",
  "Numbered card matches piece and edition",
  "Care card and dust bag included",
  "Surface cleaned and conditioned",
];

export const QC_BY_CATEGORY: Record<CategorySlug, string[]> = {
  bags: ["Handles and straps load-tested to 15 kg", "Strap drops measured", "Base feet secure", "Bag stands upright unaided", "Flap and closure aligned"],
  "ready-to-wear": ["Garment pressed and measured flat", "Buttons double-anchored", "Buttonholes clean-cut and bound", "Hem even all round", "Fibre composition label correct"],
  footwear: ["Pair matched for colour and grain", "Sole bond / welt checked full length", "Heel height and pitch measured", "Insole seated and centred", "Pair walk-tested on mat"],
};

export function qcChecklist(category: CategorySlug): { id: number; label: string }[] {
  return [...QC_BASE, ...QC_BY_CATEGORY[category]].map((label, i) => ({ id: i + 1, label }));
}

/** Flat measurements per variant (DESIGN.md §4: cm for garments, mm for shoes and bags). */
export function measurementsFor(p: SeedProduct, size: string | null): Record<string, number | string> {
  if (p.category === "bags") {
    const base: Record<string, [number, number, number]> = {
      tote: [400, 320, 160], shoulder: [280, 190, 80], clutch: [300, 150, 25], minaudiere: [190, 120, 60],
      tophandle: [300, 230, 120], bucket: [260, 280, 200], briefcase: [400, 300, 90], crossbody: [210, 150, 60],
      hobo: [380, 280, 100], weekender: [520, 300, 240], pouch: [320, 230, 15], frame: [250, 200, 90],
    };
    const isSmall = p.slug.includes("small") || p.slug.includes("mini");
    const [w, h, d] = base[p.kind] ?? [300, 220, 100];
    const k = isSmall ? 0.78 : 1;
    return { unit: "mm", width: Math.round(w * k), height: Math.round(h * k), depth: Math.round(d * k) };
  }
  if (p.category === "footwear") {
    const eu = Number(size ?? 40);
    return { unit: "mm", eu, insoleLength: Math.round(eu * 6.667 - 15) };
  }
  const idx = Math.max(0, RTW_SIZES.indexOf(size ?? "M"));
  return { unit: "cm", chest: 92 + idx * 6, length: p.kind === "coat" || p.kind === "cape" ? 110 + idx * 2 : 68 + idx * 2, shoulder: 39 + idx * 1.5 };
}
