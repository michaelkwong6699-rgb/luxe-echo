/**
 * DEV-ONLY sample reviews (SEED_PROFILE=dev). Fictional people, for layout and QA only.
 * Never seed these into staging or production (DESIGN.md §10: marketing content must be real).
 */
import { placeholderUrl } from "../../modules/cms/placeholder";

export interface SampleReview {
  productSlug: string;
  email: string;
  firstName: string;
  lastName: string;
  rating: number;
  title: string;
  body: string;
  photos: string[];
}

const photo = (kind: Parameters<typeof placeholderUrl>[0]["kind"], color: string, ground: string) =>
  placeholderUrl({ kind, color, ground, detail: true });

export const SAMPLE_REVIEWS: SampleReview[] = [
  {
    productSlug: "cadence-tote", email: "sample.client1@example.com", firstName: "Claire", lastName: "Durand", rating: 5,
    title: "The edges are extraordinary",
    body: "The photographs of my actual bag arrived two days before it did, and it looked exactly as they showed. The edge work is the finest I have seen on any bag I own.",
    photos: [photo("tote", "1c1a18", "e3d9c9")],
  },
  {
    productSlug: "adagio-wool-coat", email: "sample.client2@example.com", firstName: "Jonas", lastName: "Weber", rating: 5,
    title: "Moves like a much lighter coat",
    body: "Unlined but beautifully finished inside. Client Care helped me choose between two sizes over a short video call — the advice was spot on.",
    photos: [photo("coat", "b08455", "ede6da")],
  },
  {
    productSlug: "clef-chelsea-boot", email: "sample.client3@example.com", firstName: "Sofia", lastName: "Marchetti", rating: 5,
    title: "Built to be resoled",
    body: "Solid, comfortable from the first week, and the welt is properly done. Exactly what I wanted from a boot I intend to keep for a decade.",
    photos: [photo("chelsea", "1c1a18", "d6cab7")],
  },
  {
    productSlug: "refrain-shoulder-bag", email: "sample.client4@example.com", firstName: "Eleanor", lastName: "Hayes", rating: 4,
    title: "Soft, quiet, perfect size",
    body: "The nappa is incredibly soft and the brass lock has a lovely weight to it. I would love a second strap length, but the bag itself is beautiful.",
    photos: [photo("shoulder", "8a4b2a", "ede6da")],
  },
  {
    productSlug: "lento-cashmere-crewneck", email: "sample.client5@example.com", firstName: "Marta", lastName: "Ruiz", rating: 5,
    title: "Holds its shape",
    body: "After a winter of wear it still looks new. The fully fashioned seams really do make a difference.",
    photos: [photo("knit", "ede5d6", "c9bba6")],
  },
  {
    productSlug: "nocturne-minaudiere", email: "sample.client6@example.com", firstName: "Anouk", lastName: "de Vries", rating: 5,
    title: "A small jewel",
    body: "Received more compliments on this than on anything I have worn in years. The satin wrapping is immaculate.",
    photos: [photo("minaudiere", "1f2633", "e3d9c9")],
  },
];
