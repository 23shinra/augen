import type { PackId } from "./types";

/** Одна единица внутреннего токена, тенге. Пакет покупается разово. */
export const TOKEN_PRICE = 75;

export type Pack = {
  id: PackId;
  tokens: number;
  price: number;
  main?: boolean;
};

export const PACKS: Pack[] = [
  { id: "t2500", tokens: 2500, price: 2500 * TOKEN_PRICE },
  { id: "t10000", tokens: 10000, price: 10000 * TOKEN_PRICE, main: true },
  { id: "t50000", tokens: 50000, price: 50000 * TOKEN_PRICE },
];

export const LIMITS = {
  variants: 4,
  maxEdge: 3200,
  watermark: false,
};

export function getPack(id: PackId) {
  return PACKS.find((pack) => pack.id === id) ?? PACKS[0];
}
