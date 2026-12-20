/**
 * Pure Web Crypto API utilities compatible with Cloudflare Workers.
 * Uses constant-time byte comparison to prevent timing side-channel attacks.
 */

const encoder = new TextEncoder();

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  const bytes = new Uint8Array(sig);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  const bytesA = encoder.encode(a);
  const bytesB = encoder.encode(b);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

export async function verifyRazorpayPaymentSignature(
  secret: string,
  razorpayOrderId: string,
  razorpayPaymentId: string,
  providedSignature: string
): Promise<boolean> {
  const expected = await hmacSha256Hex(secret, `${razorpayOrderId}|${razorpayPaymentId}`);
  return timingSafeEqualStr(expected, providedSignature.toLowerCase());
}

export async function verifyRazorpayWebhookSignature(
  webhookSecret: string,
  rawBody: string,
  providedSignature: string
): Promise<boolean> {
  const expected = await hmacSha256Hex(webhookSecret, rawBody);
  return timingSafeEqualStr(expected, providedSignature.toLowerCase());
}

export function generateOrderId(): string {
  const year = new Date().getUTCFullYear();
  const rand = new Uint32Array(1);
  crypto.getRandomValues(rand);
  const seq = 100000 + (rand[0] % 899999);
  return `ORD-NT-${year}-${seq}`;
}
