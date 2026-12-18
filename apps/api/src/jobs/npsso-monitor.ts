import type { PsnProvider } from "@beplatinum/psn-adapter";
import type { FastifyBaseLogger } from "fastify";

export type WebhookSender = (url: string, content: string) => Promise<void>;

export async function defaultWebhookSender(url: string, content: string): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
      redirect: "error",
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Webhook retornou HTTP ${res.status}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

export interface NpssoMonitorOptions {
  readonly provider: PsnProvider;
  readonly webhookUrl?: string;
  readonly logger?: FastifyBaseLogger;
  readonly sender?: WebhookSender;
  readonly cooldownMs?: number;
}

/**
 * Monitora a saúde do NPSSO/refreshToken e envia alerta (ex.: Discord Webhook)
 * quando restarem menos de 48h ou quando a autenticação falhar.
 */
export class NpssoRotationMonitor {
  private lastAlertAtMs = 0;
  private lastStatusAlerted: string | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly options: NpssoMonitorOptions) {}

  async checkNow(): Promise<{ alerted: boolean; status: string }> {
    const health = this.options.provider.getAuthHealth();
    if (health.status !== "expiring" && health.status !== "failed") {
      this.lastStatusAlerted = null;
      return { alerted: false, status: health.status };
    }

    const now = Date.now();
    const cooldown = this.options.cooldownMs ?? 6 * 60 * 60 * 1000;
    const withinCooldown =
      this.lastStatusAlerted === health.status && now - this.lastAlertAtMs < cooldown;

    if (withinCooldown) {
      return { alerted: false, status: health.status };
    }

    const message =
      health.status === "failed"
        ? `[BePlatinum][CRÍTICO] Falha na autenticação PSN_NPSSO (${health.reason ?? "token expirado"}). A API está servindo snapshots em modo stale.`
        : `[BePlatinum][ALERTA] Refresh token da conta de serviço PSN expira em ~${health.hoursRemaining ?? "<48"}h (${health.expiresAt ?? "em breve"}). Gere novo PSN_NPSSO da conta secundária.`;

    this.options.logger?.warn({ psnAuthStatus: health.status }, message);

    if (this.options.webhookUrl) {
      const send = this.options.sender ?? defaultWebhookSender;
      await send(this.options.webhookUrl, message);
      this.lastAlertAtMs = now;
      this.lastStatusAlerted = health.status;
      return { alerted: true, status: health.status };
    }

    this.lastAlertAtMs = now;
    this.lastStatusAlerted = health.status;
    return { alerted: false, status: health.status };
  }

  start(intervalMs: number): void {
    if (this.timer) return;
    void this.checkNow().catch((err) => {
      this.options.logger?.error({ errName: (err as Error)?.name }, "Falha na checagem inicial NPSSO monitor");
    });
    this.timer = setInterval(() => {
      void this.checkNow().catch((err) => {
        this.options.logger?.error({ errName: (err as Error)?.name }, "Falha no job NPSSO monitor");
      });
    }, intervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
