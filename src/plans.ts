import type { PackId } from "./types";

/** Одна единица внутреннего токена, тенге. Пакет покупается разово. */
export const TOKEN_PRICE = 50;

export type Pack = {
  id: PackId;
  tokens: number;
  price: number;
  main?: boolean;
};

export const PACKS: Pack[] = [
  { id: "t1000", tokens: 1000, price: 1000 * TOKEN_PRICE },
  { id: "t5000", tokens: 5000, price: 5000 * TOKEN_PRICE, main: true },
  { id: "t25000", tokens: 25000, price: 25000 * TOKEN_PRICE },
];

export const LIMITS = {
  variants: 4,
  maxEdge: 3200,
  watermark: false,
};

export function getPack(id: PackId) {
  return PACKS.find((pack) => pack.id === id) ?? PACKS[0];
}
