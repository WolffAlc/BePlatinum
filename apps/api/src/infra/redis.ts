import Redis, { type RedisOptions } from "ioredis";

export interface RedisConnectionConfig {
  readonly url: string;
  readonly tlsRejectUnauthorized?: boolean;
}

export function buildRedisClientOptions(config: RedisConnectionConfig): RedisOptions {
  const parsed = new URL(config.url);
  if (parsed.protocol !== "redis:" && parsed.protocol !== "rediss:") {
    throw new Error("REDIS_URL deve usar esquema redis:// ou rediss://.");
  }

  const options: RedisOptions = {
    maxRetriesPerRequest: 2,
    lazyConnect: true,
    enableReadyCheck: true,
  };

  if (parsed.protocol === "rediss:") {
    options.tls = {
      servername: parsed.hostname,
      rejectUnauthorized: config.tlsRejectUnauthorized ?? true,
    };
  }

  return options;
}

export function createRedisClient(config: RedisConnectionConfig): Redis {
  const options = buildRedisClientOptions(config);
  return new Redis(config.url, options);
}
