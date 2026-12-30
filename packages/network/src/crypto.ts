/** Randomness and proofs, all from Web Crypto. */

const encoder = new TextEncoder();

export function base64url(bytes: Uint8Array): string {
  let binary = '';
  // One by one: a long match has more bytes than a call may have arguments.
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

export function fromBase64url(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) =>
    c.charCodeAt(0),
  );
}

export function randomToken(bytes: number): string {
  return base64url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function digest(value: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value))));
}

const hmacKey = (secret: string, usage: 'sign' | 'verify') =>
  crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage],
  );

export async function prove(secret: string, parts: readonly string[]): Promise<string> {
  const data = encoder.encode(JSON.stringify(parts));
  return base64url(
    new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret, 'sign'), data)),
  );
}

export async function verifyProof(
  secret: string,
  parts: readonly string[],
  proof: string,
): Promise<boolean> {
  try {
    const data = encoder.encode(JSON.stringify(parts));
    const key = await hmacKey(secret, 'verify');
    return await crypto.subtle.verify('HMAC', key, fromBase64url(proof), data);
  } catch {
    return false;
  }
}
