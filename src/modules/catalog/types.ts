export interface ProductCardDTO {
  slug: string;
  title: string;
  subtitle: string | null;
  line: string | null;
  price: string; // decimal string
  currency: string;
  colourCount: number;
  swatches: string[]; // hex, with '#'
  image: { url: string; alt: string; width: number; height: number } | null;
  hoverImage: { url: string; alt: string; width: number; height: number } | null;
  soldOut: boolean;
}

export interface ReviewDTO {
  id: string;
  author: string;
  rating: number;
  title: string | null;
  body: string;
  photo: string | null;
  verified: boolean;
  productTitle: string;
  productSlug: string;
}

export interface ImageDTO {
  url: string;
  /** "video/mp4" for a product film; images otherwise. */
  mimeType?: string;
  alt: string;
  width: number;
  height: number;
  role: string;
}

export interface VariantDTO {
  id: string;
  sku: string;
  size: string | null;
  color: string | null;
  colorHex: string | null;
  price: string;
  currency: string;
  stock: number;
  lowStock: boolean;
  measurements: Record<string, number | string>;
}

export interface ProductDetailDTO {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  description: string;
  category: { slug: string; name: string };
  line: string | null;
  material: string | null;
  origin: string | null;
  atelier: string | null;
  craftHours: number | null;
  editionSize: number | null;
  careInstructions: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  variants: VariantDTO[];
  colours: { name: string; hex: string }[];
  sizes: string[];
  imagesByColour: Record<string, ImageDTO[]>;
  rating: { average: number; count: number } | null;
  reviews: ReviewDTO[];
}

export interface ListingCard extends ProductCardDTO {
  category: string;
}
