import { randomBytes } from "node:crypto";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

export function generateTemporaryPassword() {
  const bytes = randomBytes(20);
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join("");
}

export function temporaryExpiry(from = new Date()) {
  return new Date(from.getTime() + 24 * 60 * 60 * 1000);
}
