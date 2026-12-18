import { createHash, randomUUID } from "node:crypto";
import type { FastifyRequest, FastifyServerOptions } from "fastify";
import type { ApiEnv } from "./env";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function maskIdentifierForLog(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 12);
}

export function maskIpForLog(ip: string): string {
  return maskIdentifierForLog(ip);
}

export function sanitizeUrlPathForLog(rawUrl: string): string {
  return rawUrl.replace(
    /^(\/v1\/profiles\/)([^/?#]+)/i,
    (_m, prefix: string, psnId: string) =>
      `${prefix}[psn:${maskIdentifierForLog(psnId.toLowerCase())}]`,
  );
}

export function serializeRedactedRequest(req: FastifyRequest) {
  return {
    method: req.method,
    url: sanitizeUrlPathForLog(req.url),
    ipHash: maskIpForLog(req.ip || "unknown"),
    remotePort: req.socket?.remotePort,
  };
}

export function buildLoggerOptions(env: ApiEnv): FastifyServerOptions {
  return {
    genReqId: (req) => {
      const incoming = req.headers["x-request-id"];
      if (typeof incoming === "string" && UUID_REGEX.test(incoming.trim())) {
        return incoming.trim();
      }
      return randomUUID();
    },
    requestIdHeader: "x-request-id",
    logger:
      env.NODE_ENV === "test"
        ? false
        : {
            level: env.LOG_LEVEL,
            serializers: {
              req: serializeRedactedRequest,
            },
            redact: {
              paths: [
                "req.headers.authorization",
                "req.headers.cookie",
                "req.headers['x-health-token']",
                "req.headers['x-api-key']",
                "req.headers['x-forwarded-for']",
                "req.headers['x-real-ip']",
                "req.headers.forwarded",
                "res.headers['set-cookie']",
                "npsso",
                "accessToken",
                "refreshToken",
                "idToken",
                "password",
                "accessCode",
                "*.npsso",
                "*.PSN_NPSSO",
                "*.DATABASE_URL",
                "*.REDIS_URL",
                "*.ALERT_WEBHOOK_URL",
                "*.PSN_SESSION_SECRET",
                "*.webhookUrl",
                "*.accessCode",
                "*.accessToken",
                "*.refreshToken",
                "*.idToken",
                "*.password",
                "*.*.npsso",
                "*.*.PSN_NPSSO",
                "*.*.accessToken",
                "*.*.refreshToken",
                "*.*.password",
              ],
              censor: "[REDACTED]",
            },
          },
  };
}
