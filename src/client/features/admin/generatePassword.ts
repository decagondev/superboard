/** No look-alikes (0/O, 1/l/I), so a password read aloud or copied by eye survives. */
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** A random initial password to hand over, from the browser's cryptographic generator (no modulo bias). */
export function generatePassword(length = 16, random: (n: Uint8Array) => Uint8Array = (a) => crypto.getRandomValues(a)): string {
  const limit = 256 - (256 % ALPHABET.length); // reject bytes that would make some characters likelier
  let out = "";
  while (out.length < length) {
    for (const b of random(new Uint8Array(length * 2))) {
      if (b < limit && out.length < length) out += ALPHABET[b % ALPHABET.length];
    }
  }
  return out;
}
