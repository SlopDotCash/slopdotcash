const encoder = new TextEncoder();

/**
 * Lowercase hex SHA-256 of a string (UTF-8) or byte view, via WebCrypto so
 * the same module loads in Node, browsers and Workers.
 *
 * @param {string | Uint8Array} value
 * @returns {Promise<string>}
 */
export async function sha256Hex(value) {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
