export interface CartLineDTO {
  id: string;
  variantId: string;
  sku: string;
  slug: string;
  title: string;
  color: string | null;
  size: string | null;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  stock: number;
  image: { url: string; alt: string } | null;
}

export interface CartDTO {
  id: string | null;
  currency: string;
  items: CartLineDTO[];
  itemCount: number;
  giftWrap: boolean;
  giftMessage: string | null;
  discountCode: string | null;
  subtotal: string;
  discountTotal: string;
  shippingTotal: string;
  total: string;
}

export const EMPTY_CART: CartDTO = {
  id: null,
  currency: "USD",
  items: [],
  itemCount: 0,
  giftWrap: false,
  giftMessage: null,
  discountCode: null,
  subtotal: "0.00",
  discountTotal: "0.00",
  shippingTotal: "0.00",
  total: "0.00",
};
