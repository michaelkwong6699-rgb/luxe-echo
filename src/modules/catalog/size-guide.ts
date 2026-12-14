/** Size conversion tables (DESIGN.md §1: size and fit). Garment measurements are body measurements in cm. */
export const SIZE_GUIDE = {
  "ready-to-wear": {
    columns: ["Size", "EU", "UK", "US", "Chest (cm)", "Waist (cm)"],
    rows: [
      ["XS", "34", "6", "2", "80–84", "62–66"],
      ["S", "36", "8", "4", "84–88", "66–70"],
      ["M", "38", "10", "6", "88–92", "70–74"],
      ["L", "40", "12", "8", "92–96", "74–78"],
      ["XL", "42", "14", "10", "96–100", "78–82"],
    ],
  },
  footwear: {
    columns: ["EU", "UK", "US (W)", "US (M)", "Foot length (mm)"],
    rows: [
      ["36", "3", "6", "—", "230"],
      ["37", "4", "7", "—", "237"],
      ["38", "5", "8", "—", "243"],
      ["39", "6", "9", "6", "250"],
      ["40", "7", "10", "7", "257"],
      ["41", "7.5", "—", "8", "263"],
      ["42", "8", "—", "9", "270"],
      ["43", "9", "—", "10", "277"],
      ["44", "10", "—", "11", "283"],
    ],
  },
} as const;

export type SizedCategory = keyof typeof SIZE_GUIDE;
export const hasSizeGuide = (c: string): c is SizedCategory => c in SIZE_GUIDE;
