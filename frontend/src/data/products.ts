import teeBlack from "@/assets/tee-black.jpg";
import teeFlatBlack from "@/assets/tee-flat-black.jpg";
import teeFlatGrey from "@/assets/tee-flat-grey.jpg";
import teeFlatNavy from "@/assets/tee-flat-navy.jpg";
import teeFlatOlive from "@/assets/tee-flat-olive.jpg";
import teeFlatSand from "@/assets/tee-flat-sand.jpg";
import teeFlatWhite from "@/assets/tee-flat-white.jpg";
import teeGrey from "@/assets/tee-grey.jpg";
import teeNavy from "@/assets/tee-navy.jpg";
import teeOlive from "@/assets/tee-olive.jpg";
import teeSand from "@/assets/tee-sand.jpg";
import teeWhite from "@/assets/tee-white.jpg";

/** Tipos de carrito / UI; el catalogo real viene de `/api/products`. */
export type TeeColor = "white" | "black" | "sand" | "olive" | "navy" | "grey";
export type TeeSize = "XS" | "S" | "M" | "L" | "XL" | "CH" | "G" | "XG";

export type ApiProduct = {
  id: string;
  sku: string;
  name: string;
  category: string;
  strategy: "push" | "pull";
  price: number;
  price_label?: string;
  stock: number;
  sizes: string[];
  description?: string;
  tagline?: string;
  image: string;
  lead_time_days?: number;
};

type TeeColorMeta = {
  label: string;
  hex: string;
  image: string;
  flat: string;
  catalogSku?: string;
};

export const teeColors: Record<TeeColor, TeeColorMeta> = {
  white: {
    label: "Blanco",
    hex: "#f5f1e8",
    image: teeWhite,
    flat: teeFlatWhite,
    catalogSku: "WTS-L1",
  },
  black: {
    label: "Negro",
    hex: "#151515",
    image: teeBlack,
    flat: teeFlatBlack,
    catalogSku: "WTS-L2",
  },
  sand: {
    label: "Arena",
    hex: "#dfcfaa",
    image: teeSand,
    flat: teeFlatSand,
    catalogSku: "WTS-L3",
  },
  olive: {
    label: "Verde",
    hex: "#5a6e3a",
    image: teeOlive,
    flat: teeFlatOlive,
    catalogSku: "WTS-L4",
  },
  navy: {
    label: "Marino",
    hex: "#1d2a44",
    image: teeNavy,
    flat: teeFlatNavy,
  },
  grey: {
    label: "Gris",
    hex: "#c4c4c4",
    image: teeGrey,
    flat: teeFlatGrey,
  },
};

export const supportedCustomColors: TeeColor[] = ["white", "black", "sand", "olive"];
export const CUSTOM_PRIMARY_BASE_SKU = "WTS-P1";
export const CUSTOM_CATALOG_BASE_SKUS = [
  "WTS-A4",
  "WTS-G4",
  "WTS-U3",
  "WTS-M3",
  "WTS-F3",
  "WTS-V2",
  "WTS-P2",
  "WTS-E1",
] as const;

export function normalizeSizeForSku(size: string): string {
  const s = size.trim();
  if (["CH", "M", "G", "XG", "XS", "S", "L", "XL"].includes(s)) return s;
  return "M";
}

export function getProductBySku(products: ApiProduct[], sku?: string | null) {
  const normalizedSku = String(sku ?? "").trim().toUpperCase();
  if (!normalizedSku) return undefined;
  return products.find((product) => product.sku.toUpperCase() === normalizedSku);
}

export function getCustomBaseProducts(products: ApiProduct[]) {
  const orderedSkus = [CUSTOM_PRIMARY_BASE_SKU, ...CUSTOM_CATALOG_BASE_SKUS];
  return orderedSkus
    .map((sku) => getProductBySku(products, sku))
    .filter((product): product is ApiProduct => Boolean(product));
}

export function resolvePrimaryBaseProduct(products: ApiProduct[], color: TeeColor) {
  const colorSku = teeColors[color].catalogSku;
  return getProductBySku(products, colorSku ?? CUSTOM_PRIMARY_BASE_SKU);
}

export function resolveCustomPreviewImage(
  products: ApiProduct[],
  baseProduct: ApiProduct | undefined,
  color: TeeColor,
) {
  if (!baseProduct || baseProduct.sku === CUSTOM_PRIMARY_BASE_SKU) {
    return resolvePrimaryBaseProduct(products, color)?.image ?? teeColors[color].image;
  }
  return baseProduct.image;
}
