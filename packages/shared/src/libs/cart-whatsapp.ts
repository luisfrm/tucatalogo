import type { Currency } from "@tucatalogo/types";

import { formatPriceMinor } from "./price";

/** Line item required to compose a WhatsApp cart order message. */
export interface CartWhatsappItem {
  qty: number;
  name: string;
  priceMinor: number;
  currency: Currency;
}

/** Input to format the Spanish WhatsApp order message for a cart. */
export interface CartWhatsappMessageInput {
  storeName: string;
  items: readonly CartWhatsappItem[];
  locale?: string;
}

/** Input to build a `https://wa.me/...` order URL for a cart. */
export interface CartWhatsappUrlInput extends CartWhatsappMessageInput {
  whatsappNumber: string | null | undefined;
}

/**
 * Computes the cart total in integer minor units without floating-point math.
 * Returns `null` when the cart is empty, mixes currencies, or contains invalid quantities/prices.
 */
export function calculateCartTotalMinor(items: readonly CartWhatsappItem[]): number | null {
  if (items.length === 0) return null;

  const currency = items[0]!.currency;
  let totalMinor = 0;

  for (const item of items) {
    if (item.currency !== currency) return null;
    if (!Number.isSafeInteger(item.qty) || item.qty <= 0) return null;
    if (!Number.isSafeInteger(item.priceMinor) || item.priceMinor < 0) return null;

    const lineTotal = item.priceMinor * item.qty;
    if (!Number.isSafeInteger(lineTotal)) return null;

    const nextTotal = totalMinor + lineTotal;
    if (!Number.isSafeInteger(nextTotal)) return null;

    totalMinor = nextTotal;
  }

  return totalMinor;
}

/**
 * Builds the fixed Spanish WhatsApp message for a cart without relying on store templates.
 * Returns `null` if the store name, item names, or numeric amounts are invalid or empty.
 */
export function buildCartWhatsappMessage(input: CartWhatsappMessageInput): string | null {
  const storeName = input.storeName.trim();
  if (!storeName) return null;

  const totalMinor = calculateCartTotalMinor(input.items);
  if (totalMinor === null) return null;

  const currency = input.items[0]!.currency;
  const itemLines: string[] = [];

  for (const item of input.items) {
    const itemName = item.name.trim();
    if (!itemName) return null;
    const unitPriceLabel = formatPriceMinor(item.priceMinor, item.currency, input.locale);
    itemLines.push(`${item.qty} × ${itemName} — ${unitPriceLabel}`);
  }

  const totalLabel = formatPriceMinor(totalMinor, currency, input.locale);

  return [
    `Hola ${storeName}, quiero hacer este pedido:`,
    ...itemLines,
    `Total: ${totalLabel}`,
  ].join("\n");
}

/**
 * Normalizes the WhatsApp phone number to digits (matching API `buildWhatsappUrl`) and
 * builds `https://wa.me/<digits>?text=<encodedMessage>`. Returns `null` without a valid number
 * or without valid cart items.
 */
export function buildCartWhatsappUrl(input: CartWhatsappUrlInput): string | null {
  const digits = input.whatsappNumber?.replace(/\D/g, "") ?? "";
  if (!digits) return null;

  const message = buildCartWhatsappMessage(input);
  if (!message) return null;

  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
