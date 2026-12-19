/** Atelier Inspection template: 22 shared points plus 5 per category, 27 in all (DESIGN.md §1). */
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

export const QC_BY_CATEGORY: Record<string, string[]> = {
  bags: ["Handles and straps load-tested to 15 kg", "Strap drops measured", "Base feet secure", "Bag stands upright unaided", "Flap and closure aligned"],
  "ready-to-wear": ["Garment pressed and measured flat", "Buttons double-anchored", "Buttonholes clean-cut and bound", "Hem even all round", "Fibre composition label correct"],
  footwear: ["Pair matched for colour and grain", "Sole bond / welt checked full length", "Heel height and pitch measured", "Insole seated and centred", "Pair walk-tested on mat"],
};

export function qcChecklist(category: string): { id: number; label: string }[] {
  return [...QC_BASE, ...(QC_BY_CATEGORY[category] ?? [])].map((label, i) => ({ id: i + 1, label }));
}

