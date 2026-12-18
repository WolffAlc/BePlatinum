import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export interface AuthSession {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly accessExpiresAtMs: number;
  readonly refreshExpiresAtMs: number;
}

export interface AuthSessionStore {
  load(): Promise<AuthSession | null>;
  save(session: AuthSession): Promise<void>;
  clear(): Promise<void>;
}

export interface MinimalRedisClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, expiryMode: "EX", time: number): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

function deriveKey(secret: string): Buffer {
  return createHash("sha256").update(secret, "utf8").digest();
}

export function encryptAuthSession(session: AuthSession, secret: string): string {
  const key = deriveKey(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = JSON.stringify(session);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(
    ".",
  );
}

export function decryptAuthSession(token: string, secret: string): AuthSession | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    if (!ivB64 || !tagB64 || !dataB64) return null;

    const key = deriveKey(secret);
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const data = Buffer.from(dataB64, "base64url");

    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(decrypted) as Partial<AuthSession>;
    if (
      typeof parsed.accessToken === "string" &&
      typeof parsed.refreshToken === "string" &&
      typeof parsed.accessExpiresAtMs === "number" &&
      typeof parsed.refreshExpiresAtMs === "number"
    ) {
      return {
        accessToken: parsed.accessToken,
        refreshToken: parsed.refreshToken,
        accessExpiresAtMs: parsed.accessExpiresAtMs,
        refreshExpiresAtMs: parsed.refreshExpiresAtMs,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export class EncryptedRedisSessionStore implements AuthSessionStore {
  constructor(
    private readonly redis: MinimalRedisClient,
    private readonly secret: string,
    private readonly redisKey = "beplatinum:psn:service-session:v1",
  ) {
    if (!secret || secret.trim().length < 16) {
      throw new Error("Session encryption secret deve ter ao menos 16 caracteres.");
    }
  }

  async load(): Promise<AuthSession | null> {
    const raw = await this.redis.get(this.redisKey);
    if (!raw) return null;
    return decryptAuthSession(raw, this.secret);
  }

  async save(session: AuthSession): Promise<void> {
    const ttlSeconds = Math.max(
      60,
      Math.ceil((session.refreshExpiresAtMs - Date.now()) / 1000),
    );
    const encrypted = encryptAuthSession(session, this.secret);
    await this.redis.set(this.redisKey, encrypted, "EX", ttlSeconds);
  }

  async clear(): Promise<void> {
    await this.redis.del(this.redisKey);
  }
}
