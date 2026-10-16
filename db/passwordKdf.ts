import { scrypt, timingSafeEqual } from "node:crypto";

const encoder = new TextEncoder();
const PREFIX = "scrypt-v1$32768$8$3$";
let kdfActive = false;
const kdfWaiters: Array<() => void> = [];
async function acquireKdf() {
  if (!kdfActive) { kdfActive = true; return; }
  if (kdfWaiters.length >= 8) throw new Error("KDF temporarily busy");
  await new Promise<void>(resolve => kdfWaiters.push(resolve));
}
function releaseKdf() {
  const next = kdfWaiters.shift();
  if (next) next(); else kdfActive = false;
}
const hex = (bytes: Uint8Array) => Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");

/** Salt stores the KDF version; unprefixed salts retain legacy PBKDF2 verification. */
export async function derivePassword(password: string, pepper: string, storedSalt?: string) {
  if (!pepper) throw new Error("PASSWORD_PEPPER is not configured");
  if (typeof password !== "string" || password.length > 1024) throw new Error("Invalid password length");
  const saltText = storedSalt ?? PREFIX + hex(crypto.getRandomValues(new Uint8Array(16)));
  const modern = saltText.startsWith(PREFIX);
  const rawSalt = modern ? saltText.slice(PREFIX.length) : saltText;
  if (!/^[a-f0-9]{32}$/i.test(rawSalt)) throw new Error("Unsupported password hash parameters");
  const salt = new Uint8Array(rawSalt.match(/../g)!.map(x => parseInt(x, 16)));
  const key = await crypto.subtle.importKey("raw", encoder.encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const secret = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(password)));
  if (modern) {
    // One memory-hard job per isolate; waiting requests do not allocate scrypt memory.
    await acquireKdf();
    try {
      const result = await new Promise<Uint8Array>((resolve, reject) => {
        scrypt(secret, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
          (error, derived) => error ? reject(error) : resolve(derived));
      });
      return { hash: hex(result), salt: saltText };
    } finally { releaseKdf(); }
  }
  const legacyKey = await crypto.subtle.importKey("raw", secret, "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 1000 }, legacyKey, 256);
  return { hash: hex(new Uint8Array(bits)), salt: saltText };
}

export function passwordHashesEqual(left: string, right: string): boolean {
  if (!/^[a-f0-9]{64}$/i.test(left) || !/^[a-f0-9]{64}$/i.test(right)) return false;
  return timingSafeEqual(Buffer.from(left, "hex"), Buffer.from(right, "hex"));
}

export function needsPasswordRehash(salt: string): boolean {
  return !salt.startsWith(PREFIX);
}
