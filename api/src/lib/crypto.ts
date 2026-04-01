import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

import { config } from "../config.js";

const encryptionKey = Buffer.from(config.ACCOUNTING_ENCRYPTION_KEY).subarray(
  0,
  32,
);

export const createOpaqueToken = (length = 32) =>
  randomBytes(length).toString("base64url");

export const hashToken = (value: Buffer | string) =>
  createHash("sha256").update(value).digest("hex");

export const encryptSecret = (value: string) => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey, iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}.${tag.toString("hex")}.${encrypted.toString(
    "hex",
  )}`;
};

export const decryptSecret = (value: string) => {
  const [ivHex, tagHex, payloadHex] = value.split(".");
  if (!ivHex || !tagHex || !payloadHex) {
    throw new Error("Invalid encrypted payload");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    encryptionKey,
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payloadHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
};

