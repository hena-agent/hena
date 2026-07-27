const ambiguousLetters = "ilou";

function crockfordAlphabet(): string {
  return Array.from({ length: 36 }, (_, index) => index.toString(36))
    .filter((character) => !ambiguousLetters.includes(character))
    .join("");
}

const alphabet = crockfordAlphabet();
const radix = 32;
const timeLength = 10;
const randomLength = 16;

function encodeTime(milliseconds: number): string {
  let encoded = "";
  let rest = milliseconds;
  for (let index = 0; index < timeLength; index += 1) {
    encoded = alphabet.charAt(rest % radix) + encoded;
    rest = Math.floor(rest / radix);
  }
  return encoded;
}

function encodeRandom(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(randomLength));
  let encoded = "";
  for (const byte of bytes) {
    encoded += alphabet.charAt(byte % radix);
  }
  return encoded;
}

export function newId(prefix: string): string {
  return `${prefix}_${encodeTime(Date.now())}${encodeRandom()}`;
}
