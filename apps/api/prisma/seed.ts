import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { DEFAULT_FEATURE_FLAGS } from "@beplatinum/shared";

const prisma = new PrismaClient();

const FLAG_DESCRIPTIONS: Record<keyof typeof DEFAULT_FEATURE_FLAGS, string> = {
  psnPublicLookupEnabled: "Permite consulta de perfis e troféus públicos via PSN ID",
  psnNpssoLoginEnabled: "Habilita login do usuário via NPSSO (desativado no MVP)",
  roadmapChecklistEnabled: "Habilita criação e acompanhamento de roadmaps e checklists",
  friendsCompareEnabled: "Habilita comparação de troféus entre perfis públicos",
};

async function main(): Promise<void> {
  for (const [key, enabled] of Object.entries(DEFAULT_FEATURE_FLAGS)) {
    const typedKey = key as keyof typeof DEFAULT_FEATURE_FLAGS;
    await prisma.featureFlag.upsert({
      where: { key },
      update: { description: FLAG_DESCRIPTIONS[typedKey] },
      create: {
        key,
        enabled,
        description: FLAG_DESCRIPTIONS[typedKey],
      },
    });
  }
  console.log("Seed de feature flags concluído.");
}

main()
  .catch((err) => {
    console.error("Erro no seed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
