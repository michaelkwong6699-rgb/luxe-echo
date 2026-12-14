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
