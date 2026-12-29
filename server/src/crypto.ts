const encoder = new TextEncoder();

export function base64url(bytes: ArrayBuffer | Uint8Array): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
export const fromBase64url = (text: string) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));

export const randomText = () => base64url(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (text: string) => base64url(await crypto.subtle.digest("SHA-256", encoder.encode(text)));

const hmacKey = (secret: string) => crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
export const hmac = async (secret: string, text: string) => base64url(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(text)));

/** Data that goes out through the browser and has to come back unchanged. */
export async function seal(secret: string, value: unknown): Promise<string> {
  const text = base64url(encoder.encode(JSON.stringify(value)));
  return `${text}.${await hmac(secret, text)}`;
}

/** What was sealed, or null when it isn't ours. */
export async function unseal<T>(secret: string, sealed: string): Promise<T | null> {
  const [text, signature] = sealed.split(".");
  try {
    const ours = await crypto.subtle.verify("HMAC", await hmacKey(secret), fromBase64url(signature), encoder.encode(text));
    return ours ? (JSON.parse(new TextDecoder().decode(fromBase64url(text))) as T) : null;
  } catch {
    return null;
  }
}
