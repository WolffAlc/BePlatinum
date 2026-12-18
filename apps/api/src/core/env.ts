import { isIP } from "node:net";
import { z } from "zod";

const BooleanFlagSchema = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((v) => (typeof v === "boolean" ? v : v === "true" || v === "1"));

function isValidCidrOrIp(entry: string): boolean {
  const [ipPart, prefixPart] = entry.split("/");
  if (!ipPart) return false;
  const version = isIP(ipPart);
  if (version === 0) return false;
  if (prefixPart === undefined) return true;
  if (!/^\d+$/.test(prefixPart)) return false;
  const prefix = Number(prefixPart);
  return version === 4 ? prefix >= 0 && prefix <= 32 : prefix >= 0 && prefix <= 128;
}

/**
 * RT-03: TRUST_PROXY nunca aceita booleano irrestrito `true`.
 * Aceita apenas `false` ("false"/"0"), inteiro de saltos (1..10) ou lista de IPs/CIDRs confiáveis.
 */
const TrustProxySchema = z
  .union([z.boolean(), z.number().int(), z.string()])
  .default(false)
  .transform((raw, ctx): false | number | string[] => {
    if (raw === true || (typeof raw === "string" && raw.trim().toLowerCase() === "true")) {
      ctx.addIssue({
        code: "custom",
        message: "TRUST_PROXY não pode ser boolean true; informe número de saltos (ex.: 1) ou lista de CIDRs confiáveis.",
      });
      return z.NEVER;
    }
    if (raw === false || raw === 0) return false;
    if (typeof raw === "number") {
      if (raw >= 1 && raw <= 10) return raw;
      ctx.addIssue({
        code: "custom",
        message: "TRUST_PROXY numérico deve estar entre 0 e 10 saltos.",
      });
      return z.NEVER;
    }

    const trimmed = raw.trim();
    if (trimmed === "" || trimmed.toLowerCase() === "false" || trimmed === "0") {
      return false;
    }
    if (/^\d+$/.test(trimmed)) {
      const hops = Number(trimmed);
      if (hops >= 1 && hops <= 10) return hops;
      ctx.addIssue({
        code: "custom",
        message: "TRUST_PROXY numérico deve estar entre 0 e 10 saltos.",
      });
      return z.NEVER;
    }

    const entries = trimmed
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (entries.length === 0 || !entries.every(isValidCidrOrIp)) {
      ctx.addIssue({
        code: "custom",
        message: "TRUST_PROXY deve ser false, número de saltos (1..10) ou IPs/CIDRs válidos separados por vírgula.",
      });
      return z.NEVER;
    }
    return entries;
  });

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return true;
  const [a, b] = parts;
  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b !== undefined && b >= 16 && b <= 31) return true;
  if (a === 100 && b !== undefined && b >= 64 && b <= 127) return true;
  return false;
}

function extractEmbeddedIpv4FromIpv6(lower: string): string | null {
  // Formas IPv4-mapped / IPv4-compatible / NAT64 possíveis após parser URL: ::ffff:127.0.0.1 ou ::ffff:7f00:1
  const dottedMatch = lower.match(/(?:::ffff:|0:0:0:0:0:ffff:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dottedMatch?.[1] && isIP(dottedMatch[1]) === 4) {
    return dottedMatch[1];
  }
  const hexPairMatch = lower.match(
    /(?:::ffff:|0:0:0:0:0:ffff:|::|64:ff9b::)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/,
  );
  if (hexPairMatch?.[1] && hexPairMatch[2]) {
    const hi = Number.parseInt(hexPairMatch[1], 16);
    const lo = Number.parseInt(hexPairMatch[2], 16);
    if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
      return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
    }
  }
  return null;
}

export function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (lower === "localhost" || lower.endsWith(".local") || lower.endsWith(".internal")) {
    return true;
  }
  const ipVersion = isIP(lower);
  if (ipVersion === 4) {
    return isPrivateIpv4(lower);
  }
  if (ipVersion === 6) {
    if (
      lower === "::1" ||
      lower === "::" ||
      lower.startsWith("fe80:") ||
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("64:ff9b:")
    ) {
      return true;
    }
    const embeddedIpv4 = extractEmbeddedIpv4FromIpv6(lower);
    if (embeddedIpv4) {
      return isPrivateIpv4(embeddedIpv4);
    }
    if (lower.includes("::ffff:") || lower.includes(":ffff:")) {
      return true;
    }
  }
  return false;
}

export function isSafeWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (!parsed.hostname || isPrivateOrLoopbackHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3333),
    HOST: z.string().default("0.0.0.0"),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
    APP_VERSION: z.string().default("0.1.0"),
    DATABASE_URL: z.string().optional(),
    REDIS_URL: z.string().optional(),
    REDIS_TLS_REJECT_UNAUTHORIZED: BooleanFlagSchema.default(true),
    CORS_ORIGINS: z.string().default("http://localhost:8081,http://localhost:19006"),
    TRUST_PROXY: TrustProxySchema,
    ENABLE_SWAGGER: BooleanFlagSchema.default(false),
    INTERNAL_HEALTH_TOKEN: z.string().optional(),
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(60),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
    BODY_LIMIT_BYTES: z.coerce.number().int().min(1024).default(1_048_576),
    UPSTREAM_TIMEOUT_MS: z.coerce.number().int().min(500).default(10_000),
    PSN_GLOBAL_BUDGET_PER_MIN: z.coerce.number().int().min(1).default(15),
    PSN_MISS_QUOTA_MAX: z.coerce.number().int().min(1).default(15),
    PSN_MISS_QUOTA_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
    PSN_PROVIDER: z.enum(["mock", "psn-api"]).default("mock"),
    PSN_NPSSO: z.string().optional(),
    PSN_TEST_PRIVATE_ID: z.string().optional(),
    PSN_SESSION_SECRET: z.string().optional(),
    ALERT_WEBHOOK_URL: z.string().optional(),
    NPSSO_ALERT_CHECK_INTERVAL_MS: z.coerce.number().int().min(10_000).default(3_600_000),
    CLEANUP_INTERVAL_MS: z.coerce.number().int().min(60_000).default(21_600_000),
  })
  .superRefine((env, ctx) => {
    if (env.INTERNAL_HEALTH_TOKEN && env.INTERNAL_HEALTH_TOKEN.trim().length > 0) {
      if (env.INTERNAL_HEALTH_TOKEN.trim().length < 32) {
        ctx.addIssue({
          code: "custom",
          path: ["INTERNAL_HEALTH_TOKEN"],
          message: "INTERNAL_HEALTH_TOKEN deve ter ao menos 32 caracteres.",
        });
      }
    }

    if (env.PSN_PROVIDER === "psn-api") {
      const token = env.PSN_NPSSO?.trim() ?? "";
      if (!/^[A-Za-z0-9]{64}$/.test(token)) {
        ctx.addIssue({
          code: "custom",
          path: ["PSN_NPSSO"],
          message:
            "PSN_NPSSO deve conter exatamente 64 caracteres alfanuméricos quando PSN_PROVIDER=psn-api.",
        });
      }
    }

    if (env.PSN_SESSION_SECRET && env.PSN_SESSION_SECRET.trim().length > 0) {
      if (env.PSN_SESSION_SECRET.trim().length < 16) {
        ctx.addIssue({
          code: "custom",
          path: ["PSN_SESSION_SECRET"],
          message: "PSN_SESSION_SECRET deve ter ao menos 16 caracteres.",
        });
      }
    }

    if (env.ALERT_WEBHOOK_URL && env.ALERT_WEBHOOK_URL.trim().length > 0) {
      if (!isSafeWebhookUrl(env.ALERT_WEBHOOK_URL.trim())) {
        ctx.addIssue({
          code: "custom",
          path: ["ALERT_WEBHOOK_URL"],
          message:
            "ALERT_WEBHOOK_URL deve usar https:// e não pode apontar para hosts locais/privados (incluindo ::ffff:).",
        });
      }
    }

    if (env.DATABASE_URL && env.DATABASE_URL.trim().length > 0) {
      const dbUrl = env.DATABASE_URL.trim();
      if (!dbUrl.startsWith("postgresql://") && !dbUrl.startsWith("postgres://")) {
        ctx.addIssue({
          code: "custom",
          path: ["DATABASE_URL"],
          message: "DATABASE_URL deve iniciar com postgresql:// ou postgres://.",
        });
      }
    }

    if (env.REDIS_URL && env.REDIS_URL.trim().length > 0) {
      const redisUrl = env.REDIS_URL.trim();
      if (!redisUrl.startsWith("redis://") && !redisUrl.startsWith("rediss://")) {
        ctx.addIssue({
          code: "custom",
          path: ["REDIS_URL"],
          message: "REDIS_URL deve iniciar com redis:// ou rediss:// (TLS).",
        });
      }
    }

    if (env.NODE_ENV === "production") {
      if (env.PSN_PROVIDER === "mock") {
        ctx.addIssue({
          code: "custom",
          path: ["PSN_PROVIDER"],
          message: "PSN_PROVIDER=mock é proibido em produção.",
        });
      }
      if (!env.DATABASE_URL || env.DATABASE_URL.trim().length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["DATABASE_URL"],
          message: "DATABASE_URL é obrigatória em produção.",
        });
      } else if (env.DATABASE_URL.includes("beplatinum_dev_password")) {
        ctx.addIssue({
          code: "custom",
          path: ["DATABASE_URL"],
          message: "Credencial padrão de desenvolvimento proibida em DATABASE_URL em produção.",
        });
      }
      if (!env.REDIS_URL || env.REDIS_URL.trim().length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["REDIS_URL"],
          message: "REDIS_URL é obrigatória em produção.",
        });
      } else if (env.REDIS_URL.includes("beplatinum_dev_redis")) {
        ctx.addIssue({
          code: "custom",
          path: ["REDIS_URL"],
          message: "Credencial padrão de desenvolvimento proibida em REDIS_URL em produção.",
        });
      }
      if (!env.PSN_SESSION_SECRET || env.PSN_SESSION_SECRET.trim().length < 16) {
        ctx.addIssue({
          code: "custom",
          path: ["PSN_SESSION_SECRET"],
          message: "PSN_SESSION_SECRET (>= 16 chars) é obrigatória em produção.",
        });
      }
      const origins = env.CORS_ORIGINS.split(",")
        .map((o) => o.trim().toLowerCase())
        .filter(Boolean);
      if (
        origins.length === 0 ||
        origins.some(
          (o) =>
            o === "*" ||
            !o.startsWith("https://") ||
            o.includes("localhost") ||
            o.includes("127.0.0.1"),
        )
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["CORS_ORIGINS"],
          message:
            "CORS_ORIGINS em produção deve definir apenas origens https:// explícitas (sem *, http:// ou localhost).",
        });
      }
    }
  });

export type ApiEnv = z.infer<typeof EnvSchema>;

export function parseEnv(raw: NodeJS.ProcessEnv = process.env): ApiEnv {
  return EnvSchema.parse(raw);
}
