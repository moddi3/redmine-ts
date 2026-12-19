type Purpose = "registration" | "browser" | "consent" | "state" | "code" | "access" | "refresh";

export interface Sealer {
  seal<T extends object>(purpose: Purpose, payload: T, ttlSeconds?: number): Promise<string>;
  open<T extends object>(
    purpose: Purpose,
    sealed: string,
  ): Promise<(T & { exp?: number }) | undefined>;
}

const IV_BYTES = 12;
const TAG_BYTES = 16;
const encoder = new TextEncoder();

export const MIN_SECRET_LENGTH = 32;

export const SECRET_RULE: string = `must be at least ${MIN_SECRET_LENGTH} random characters, such as the output of openssl rand -base64 32, not a phrase or a pattern`;

const MIN_SECRET_DISTINCT_CHARACTERS = 12;

export function isStrongSecret(secret: string): boolean {
  return (
    secret.length >= MIN_SECRET_LENGTH && new Set(secret).size >= MIN_SECRET_DISTINCT_CHARACTERS
  );
}

export interface SealerSecrets {
  current: string;
  previous?: string | undefined;
}

interface PurposeKeys {
  sealing: CryptoKey;
  opening: ReadonlyArray<CryptoKey>;
}

export function createSealer({ current, previous }: SealerSecrets, issuer: string): Sealer {
  const aad = encoder.encode(issuer);
  const keys = new Map<Purpose, Promise<PurposeKeys>>();
  const derive = async (purpose: Purpose): Promise<PurposeKeys> => {
    const [sealing, older] = await Promise.all([
      deriveKey(current, purpose),
      previous === undefined ? undefined : deriveKey(previous, purpose),
    ]);
    return { sealing, opening: older === undefined ? [sealing] : [sealing, older] };
  };
  const keysFor = (purpose: Purpose): Promise<PurposeKeys> => {
    let derived = keys.get(purpose);
    if (derived === undefined) {
      derived = derive(purpose);
      keys.set(purpose, derived);
    }
    return derived;
  };
  return {
    async seal(purpose, payload, ttlSeconds) {
      const { sealing } = await keysFor(purpose);
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const body =
        ttlSeconds === undefined ? payload : { ...payload, exp: nowSeconds() + ttlSeconds };
      const sealed = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: aad },
        sealing,
        encoder.encode(JSON.stringify(body)),
      );
      return base64url(concat(iv, new Uint8Array(sealed)));
    },
    async open<T extends object>(purpose: Purpose, sealed: string) {
      const bytes = fromBase64url(sealed);
      if (bytes === undefined || bytes.length < IV_BYTES + TAG_BYTES) {
        return undefined;
      }
      const iv = bytes.subarray(0, IV_BYTES);
      for (const key of (await keysFor(purpose)).opening) {
        let plain: ArrayBuffer;
        try {
          plain = await crypto.subtle.decrypt(
            { name: "AES-GCM", iv, additionalData: aad },
            key,
            bytes.subarray(IV_BYTES),
          );
        } catch {
          continue;
        }
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- AES-GCM authenticated it, so this server sealed the payload
        const payload = JSON.parse(new TextDecoder().decode(plain)) as T & { exp?: number };
        return payload.exp === undefined || payload.exp > nowSeconds() ? payload : undefined;
      }
      return undefined;
    },
  };
}

async function deriveKey(secret: string, purpose: Purpose): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: encoder.encode("@redmine-ts/mcp"),
      info: encoder.encode(`oauth ${purpose}`),
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

export function randomToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256(text: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text))));
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(a.length + b.length);
  joined.set(a);
  joined.set(b, a.length);
  return joined;
}

export function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function fromBase64url(text: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[\w-]*$/.test(text)) {
    return undefined;
  }
  try {
    const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    // atob ignores the unused bits of the last character, so "AB" would decode as "AA" does.
    return base64url(bytes) === text ? bytes : undefined;
  } catch {
    return undefined;
  }
}
