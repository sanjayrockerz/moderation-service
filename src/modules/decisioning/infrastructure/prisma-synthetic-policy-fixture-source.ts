import { z } from "zod";
import type { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { SyntheticPolicyFixtureSource } from "../application/decision-pipeline.js";
import { syntheticPolicyFixtureSchema } from "../domain/contracts.js";
import { LocalSyntheticPolicyFixtureSource } from "./local-synthetic-policy-fixture.js";

const documentSchema = z
  .object({
    schemaVersion: z.literal("v1"),
    content: z
      .object({
        fixtureStatus: z.literal("TEST_ONLY"),
        type: z.literal("FINDING_OUTCOME"),
        categoryId: z.literal("synthetic:test:fixture-finding"),
        expectedOutcome: z.literal("PRESENT"),
      })
      .strict(),
  })
  .strict();
const scopeSchema = z
  .object({
    serviceId: z.literal("synthetic-test"),
    subjectKinds: z.tuple([z.literal("COLLECTIVE_ENTITY")]),
    environment: z.literal("test"),
  })
  .strict();

/** Opt-in local fixtures only. Invalid stored data fails the entire preview closed. */
export class PrismaSyntheticPolicyFixtureSource implements SyntheticPolicyFixtureSource {
  constructor(
    private readonly prisma: PrismaService,
    private readonly enabled: () => boolean,
  ) {}

  async list() {
    if (!this.enabled()) return [];
    const rows = await this.prisma.policyDefinition.findMany({
      where: { key: { startsWith: "synthetic.test." } },
      include: {
        versions: {
          where: { state: { status: "ACTIVE" } },
          include: { state: true },
        },
      },
      take: 33,
      orderBy: { key: "asc" },
    });
    const active = rows.flatMap((row) =>
      row.versions.map((version) => {
        const document = documentSchema.parse(version.document);
        return syntheticPolicyFixtureSchema.parse({
          policyId: "synthetic:policy:" + row.id,
          policyKey: row.key,
          version: version.version,
          layer: version.layer,
          priority: version.priority,
          scope: scopeSchema.parse(version.scope),
          fixtureStatus: "TEST_ONLY",
          rule: {
            type: document.content.type,
            categoryId: document.content.categoryId,
            expectedOutcome: document.content.expectedOutcome,
          },
        });
      }),
    );
    const builtIn = await new LocalSyntheticPolicyFixtureSource().list();
    if (rows.length > 32 || builtIn.length + active.length > 32)
      throw new Error("Synthetic policy fixture limit exceeded");
    return [...builtIn, ...active];
  }
}
