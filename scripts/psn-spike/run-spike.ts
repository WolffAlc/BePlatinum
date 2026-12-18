import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  exchangeAccessCodeForAuthTokens,
  exchangeNpssoForAccessCode,
  getProfileFromAccountId,
  getProfileFromUserName,
  getTitleTrophies,
  getUserTitles,
  getUserTrophiesEarnedForTitle,
  getUserTrophyProfileSummary,
  makeUniversalSearch,
  type AuthorizationPayload,
} from "psn-api";

interface StepMetric {
  readonly step: string;
  readonly status: "ok" | "error" | "skipped";
  readonly durationMs: number;
  readonly httpStatus?: number;
  readonly notes?: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_DIR = path.resolve(__dirname, "../../packages/psn-adapter/fixtures");

const delayMs = Math.max(1000, Number(process.env.PSN_SPIKE_DELAY_MS ?? "1500") || 1500);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeError(err: unknown): { message: string; httpStatus?: number; isHtmlWaf: boolean } {
  const raw = err instanceof Error ? err.message : String(err);
  const safe = raw.replace(/[A-Za-z0-9_-]{32,}/g, "[REDACTED]");
  const isHtmlWaf = safe.includes("Unexpected token '<'") || safe.toLowerCase().includes("<html");
  const statusMatch = safe.match(/\b(401|403|404|429|500|502|503)\b/);
  return {
    message: safe.slice(0, 240),
    httpStatus: statusMatch ? Number(statusMatch[1]) : undefined,
    isHtmlWaf,
  };
}

function anonymizeString(value: string | undefined, fallback: string): string {
  return value ? fallback : "";
}

function anonymizeProfile(raw: Record<string, unknown>, alias: string): Record<string, unknown> {
  const copy = structuredClone(raw);
  if (typeof copy.onlineId === "string") copy.onlineId = alias;
  if (typeof copy.accountId === "string") copy.accountId = `anon-${alias}`;
  if (typeof copy.npId === "string") copy.npId = `anon-npid-${alias}`;
  if (typeof copy.aboutMe === "string" && copy.aboutMe.length > 0) {
    copy.aboutMe = "[REDACTED_BIO]";
  }
  if (Array.isArray(copy.avatars)) {
    copy.avatars = copy.avatars.map((a: Record<string, unknown>) => ({
      size: a.size,
      url: "https://example.invalid/avatar.png",
    }));
  }
  if (Array.isArray(copy.avatarUrls)) {
    copy.avatarUrls = copy.avatarUrls.map((a: Record<string, unknown>) => ({
      size: a.size,
      avatarUrl: "https://example.invalid/avatar.png",
    }));
  }
  if (copy.personalDetail && typeof copy.personalDetail === "object") {
    const pd = copy.personalDetail as Record<string, unknown>;
    pd.firstName = anonymizeString(pd.firstName as string | undefined, "Jogador");
    pd.lastName = anonymizeString(pd.lastName as string | undefined, "Teste");
    pd.profilePictureUrls = [];
  }
  return copy;
}

function scrubRecursive(
  node: unknown,
  rawIdsToScrub: readonly string[],
  alias: string,
): unknown {
  if (typeof node === "string") {
    let out = node;
    for (const id of rawIdsToScrub) {
      if (id && out.includes(id)) {
        out = out.split(id).join(alias);
      }
    }
    return out.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]");
  }
  if (Array.isArray(node)) {
    return node.map((item) => scrubRecursive(item, rawIdsToScrub, alias));
  }
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === "accountId" && typeof v === "string") {
        out[k] = `anon-${alias}`;
      } else if (k === "onlineId" && typeof v === "string") {
        out[k] = alias;
      } else if (k === "npId" && typeof v === "string") {
        out[k] = `anon-npid-${alias}`;
      } else if ((k === "email" || k === "mail") && typeof v === "string") {
        out[k] = "[REDACTED_EMAIL]";
      } else if (k === "firstName" && typeof v === "string" && v.length > 0) {
        out[k] = "Jogador";
      } else if (k === "lastName" && typeof v === "string" && v.length > 0) {
        out[k] = "Teste";
      } else if ((k === "avatarUrl" || k === "profilePictureUrl" || k === "url") && typeof v === "string" && v.includes("playstation")) {
        out[k] = "https://example.invalid/avatar.png";
      } else {
        out[k] = scrubRecursive(v, rawIdsToScrub, alias);
      }
    }
    return out;
  }
  return node;
}

function writeFixture(
  filename: string,
  data: unknown,
  rawIdsToScrub: readonly string[] = [],
  alias = "player_anon_01",
): void {
  fs.mkdirSync(FIXTURES_DIR, { recursive: true });
  const sanitized = scrubRecursive(data, rawIdsToScrub, alias);
  fs.writeFileSync(
    path.join(FIXTURES_DIR, filename),
    JSON.stringify(sanitized, null, 2) + "\n",
    "utf8",
  );
}

async function measure<T>(
  step: string,
  metrics: StepMetric[],
  fn: () => Promise<T>,
  noteOnOk?: (res: T) => string,
): Promise<T | null> {
  const start = performance.now();
  try {
    const res = await fn();
    const durationMs = Math.round(performance.now() - start);
    metrics.push({
      step,
      status: "ok",
      durationMs,
      notes: noteOnOk ? noteOnOk(res) : undefined,
    });
    return res;
  } catch (err) {
    const durationMs = Math.round(performance.now() - start);
    const info = sanitizeError(err);
    metrics.push({
      step,
      status: "error",
      durationMs,
      httpStatus: info.httpStatus,
      notes: `${info.isHtmlWaf ? "[HTML_WAF] " : ""}${info.message}`,
    });
    return null;
  }
}

async function inspectPublicCandidate(
  auth: AuthorizationPayload,
  psnId: string,
  label: string,
  alias: string,
  metrics: StepMetric[],
): Promise<{
  accountId: string;
  fixture: Record<string, unknown>;
} | null> {
  await sleep(delayMs);
  const searchRes = await measure(
    `profile.makeUniversalSearch(${label})`,
    metrics,
    () => makeUniversalSearch(auth, psnId, "SocialAllAccounts"),
    (res) => `results=${res.domainResponses[0]?.results?.length ?? 0}`,
  );
  const firstAccount = searchRes?.domainResponses[0]?.results?.[0]?.socialMetadata;

  await sleep(delayMs);
  const legacyProfile = await measure(`profile.getProfileFromUserName(${label})`, metrics, () =>
    getProfileFromUserName(auth, psnId),
  );

  const accountId = firstAccount?.accountId ?? legacyProfile?.profile?.accountId ?? null;
  if (!accountId) return null;

  await sleep(delayMs);
  const accountProfile = await measure(`profile.getProfileFromAccountId(${label})`, metrics, () =>
    getProfileFromAccountId(auth, accountId),
  );

  await sleep(delayMs);
  const trophySummary = await measure(
    `profile.getUserTrophyProfileSummary(${label})`,
    metrics,
    () => getUserTrophyProfileSummary(auth, accountId),
  );

  return {
    accountId,
    fixture: {
      searchMetadata: firstAccount
        ? {
            accountId: `anon-${alias}`,
            onlineId: alias,
            isPsPlus: firstAccount.isPsPlus,
            country: firstAccount.country,
            language: firstAccount.language,
          }
        : null,
      legacyProfile: legacyProfile
        ? anonymizeProfile(legacyProfile.profile as unknown as Record<string, unknown>, alias)
        : null,
      accountProfile: accountProfile
        ? anonymizeProfile(accountProfile as unknown as Record<string, unknown>, alias)
        : null,
      trophySummary: trophySummary ? { ...trophySummary, accountId: `anon-${alias}` } : null,
    },
  };
}

async function main(): Promise<void> {
  const npsso = process.env.PSN_NPSSO?.trim();
  const primaryId = process.env.PSN_TEST_PRIMARY_ID?.trim();
  const publicId = process.env.PSN_TEST_PUBLIC_ID?.trim();
  const privateId = process.env.PSN_TEST_PRIVATE_ID?.trim();

  if (!npsso) {
    console.error("ERRO: PSN_NPSSO não definido no .env local de scripts/psn-spike/.env");
    process.exitCode = 1;
    return;
  }
  if (!primaryId && !publicId) {
    console.error("ERRO: Informe ao menos PSN_TEST_PRIMARY_ID ou PSN_TEST_PUBLIC_ID no .env local.");
    process.exitCode = 1;
    return;
  }

  const rawIdsToScrub = [primaryId, publicId, privateId].filter(
    (v): v is string => Boolean(v && v.length > 0),
  );
  const metrics: StepMetric[] = [];
  console.log(`Iniciando spike controlado PSN (espaçamento ${delayMs}ms entre chamadas)...`);

  const accessCode = await measure("auth.exchangeNpssoForAccessCode", metrics, () =>
    exchangeNpssoForAccessCode(npsso),
  );
  if (!accessCode) {
    writeFixture("spike-metrics.json", { ranAt: new Date().toISOString(), metrics }, rawIdsToScrub);
    console.error("Falha na troca do NPSSO por accessCode. Veja spike-metrics.json.");
    process.exitCode = 1;
    return;
  }

  await sleep(delayMs);

  const authTokens = await measure(
    "auth.exchangeAccessCodeForAuthTokens",
    metrics,
    () => exchangeAccessCodeForAuthTokens(accessCode),
    (tok) => `accessExpiresIn=${tok.expiresIn}s, refreshExpiresIn=${tok.refreshTokenExpiresIn}s`,
  );
  if (!authTokens) {
    writeFixture("spike-metrics.json", { ranAt: new Date().toISOString(), metrics }, rawIdsToScrub);
    console.error("Falha ao obter authTokens. Veja spike-metrics.json.");
    process.exitCode = 1;
    return;
  }

  const auth: AuthorizationPayload = { accessToken: authTokens.accessToken };
  const candidates: Array<{ id: string; label: string; alias: string }> = [];
  if (primaryId) candidates.push({ id: primaryId, label: "primary", alias: "player_primary_01" });
  if (publicId && publicId !== primaryId) {
    candidates.push({ id: publicId, label: "public", alias: "player_public_01" });
  }

  let selectedAccountForTitles: string | null = null;
  let savedProfileFixture: Record<string, unknown> | null = null;

  for (const c of candidates) {
    const inspected = await inspectPublicCandidate(auth, c.id, c.label, c.alias, metrics);
    if (inspected) {
      if (!savedProfileFixture) savedProfileFixture = inspected.fixture;
      await sleep(delayMs);
      const titlesRes = await measure(
        `trophies.getUserTitles(${c.label}, limit=5)`,
        metrics,
        () => getUserTitles(auth, inspected.accountId, { limit: 5, offset: 0 }),
        (res) => `totalItemCount=${res.totalItemCount}, returned=${res.trophyTitles.length}`,
      );
      if (titlesRes && titlesRes.trophyTitles.length > 0 && !selectedAccountForTitles) {
        selectedAccountForTitles = inspected.accountId;
        savedProfileFixture = inspected.fixture;
        writeFixture(
          "titles.json",
          {
            totalItemCount: titlesRes.totalItemCount,
            nextOffset: titlesRes.nextOffset,
            previousOffset: titlesRes.previousOffset,
            trophyTitles: titlesRes.trophyTitles,
          },
          rawIdsToScrub,
          c.alias,
        );

        const firstTitle = titlesRes.trophyTitles[0]!;
        const serviceOption =
          firstTitle.npServiceName === "trophy" ? { npServiceName: "trophy" as const } : {};

        await sleep(delayMs);
        const titleTrophies = await measure(
          "trophies.getTitleTrophies(limit=15)",
          metrics,
          () =>
            getTitleTrophies(auth, firstTitle.npCommunicationId, "all", {
              ...serviceOption,
              limit: 15,
              offset: 0,
            }),
          (res) => `totalItemCount=${res.totalItemCount}, returned=${res.trophies.length}`,
        );
        if (titleTrophies) {
          writeFixture("title-trophies.json", titleTrophies, rawIdsToScrub, c.alias);
        }

        await sleep(delayMs);
        const userEarned = await measure(
          "trophies.getUserTrophiesEarnedForTitle(limit=15)",
          metrics,
          () =>
            getUserTrophiesEarnedForTitle(
              auth,
              inspected.accountId,
              firstTitle.npCommunicationId,
              "all",
              {
                ...serviceOption,
                limit: 15,
                offset: 0,
              },
            ),
          (res) => `totalItemCount=${res.totalItemCount}, returned=${res.trophies.length}`,
        );
        if (userEarned) {
          writeFixture("user-earned-trophies.json", userEarned, rawIdsToScrub, c.alias);
        }
      }
    }
  }

  if (savedProfileFixture) {
    writeFixture("profile-public.json", savedProfileFixture, rawIdsToScrub, "player_public_01");
  }

  if (privateId) {
    await sleep(delayMs);
    const privProfile = await measure("profile.getProfileFromUserName(private)", metrics, () =>
      getProfileFromUserName(auth, privateId),
    );
    let privTitles: unknown = null;
    if (privProfile?.profile?.accountId) {
      await sleep(delayMs);
      privTitles = await measure("trophies.getUserTitles(private)", metrics, () =>
        getUserTitles(auth, privProfile.profile.accountId, { limit: 3, offset: 0 }),
      );
    }
    writeFixture(
      "profile-private.json",
      {
        profile: privProfile
          ? anonymizeProfile(privProfile.profile as unknown as Record<string, unknown>, "player_private_01")
          : null,
        titlesResult: privTitles,
      },
      rawIdsToScrub,
      "player_private_01",
    );
  } else {
    metrics.push({
      step: "profile.privateCheck",
      status: "skipped",
      durationMs: 0,
      notes: "PSN_TEST_PRIVATE_ID não informado",
    });
  }

  writeFixture(
    "spike-metrics.json",
    {
      ranAt: new Date().toISOString(),
      delayMs,
      metrics,
    },
    rawIdsToScrub,
  );

  console.table(metrics);
  console.log(`Fixtures anonimizados salvos em: ${FIXTURES_DIR}`);
}

void main();
