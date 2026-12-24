import { z } from "zod";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import { sourceSystemIdSchema } from "../../domain-contracts/domain/contracts.js";
import type { IdentityAccessAudit } from "../application/identity-resolution.js";

const eventSchema = z
  .object({
    requestRef: z
      .string()
      .regex(/^synthetic:identity-request:[a-z0-9][a-z0-9-]{0,63}$/),
    sourceSystem: sourceSystemIdSchema,
    purposeRef: z.string().regex(/^purpose:[a-z0-9][a-z0-9.-]{0,63}$/),
    outcome: z.enum([
      "DENIED",
      "AUTHORIZATION_UNAVAILABLE",
      "AUTHORIZED",
      "RESOLVED",
      "NOT_FOUND",
      "STALE",
      "UNAVAILABLE",
    ]),
  })
  .strict();

/** Local synthetic test adapter. Never bound to the production identity module. */
export class PrismaSyntheticIdentityAudit implements IdentityAccessAudit {
  constructor(private readonly prisma: PrismaService) {}

  async append(
    input: Parameters<IdentityAccessAudit["append"]>[0],
  ): Promise<void> {
    const event = eventSchema.parse(input);
    await this.prisma.syntheticIdentityAccessAudit.create({ data: event });
  }
}
