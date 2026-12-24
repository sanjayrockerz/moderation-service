import { Inject, Injectable } from "@nestjs/common";
import { z } from "zod";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";

const operationRef = z
  .string()
  .regex(/^synthetic:transport-operation:[a-z0-9][a-z0-9-]{0,70}$/);
const instanceRef = z
  .string()
  .regex(/^synthetic:transport-instance:[a-z0-9][a-z0-9-]{0,70}$/);
const generation = z.number().int().positive().max(2_147_483_647);
export const syntheticTransportReceiptSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    syntheticOnly: z.literal(true),
    operationRef,
    generation,
    instanceRef,
    outcome: z.enum(["DELIVERED", "UNAVAILABLE"]),
  })
  .strict();
export const syntheticTransportExpectationSchema = z
  .object({
    operationRef,
    generation,
    owner: z.enum(["chat", "community", "messaging"]),
    instances: z
      .array(instanceRef)
      .min(1)
      .max(32)
      .refine((items) => new Set(items).size === items.length),
  })
  .strict();

/** Test-only owner expectation ledger. Transport receipts never mutate owner state. */
@Injectable()
export class SyntheticTransportReceipts {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  // Internal fixture registration only. No HTTP registration or domain execution route.
  async registerFixture(input: unknown) {
    const expected = syntheticTransportExpectationSchema.parse(input);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${expected.operationRef}, 0))) AS l`;
      const existing = await tx.syntheticTransportExpectation.findUnique({
        where: { operationRef: expected.operationRef },
      });
      if (existing) {
        if (
          existing.generation > expected.generation ||
          existing.owner !== expected.owner ||
          (existing.generation === expected.generation &&
            JSON.stringify(existing.instances) !==
              JSON.stringify(expected.instances))
        )
          throw new Error("Expectation conflict");
        if (existing.generation < expected.generation) {
          await tx.syntheticTransportExpectation.update({
            where: { operationRef: expected.operationRef },
            data: {
              generation: expected.generation,
              instances: expected.instances,
            },
          });
        }
        return;
      }
      await tx.syntheticTransportExpectation.create({ data: expected });
    });
  }

  async receive(input: unknown) {
    const parsed = syntheticTransportReceiptSchema.safeParse(input);
    if (!parsed.success)
      return { status: "INVALID", syntheticOnly: true } as const;
    const receipt = parsed.data;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${receipt.operationRef}, 0))) AS l`;
      const expected = await tx.syntheticTransportExpectation.findUnique({
        where: { operationRef: receipt.operationRef },
      });
      if (!expected || !expected.instances.includes(receipt.instanceRef))
        return { status: "DENIED", syntheticOnly: true } as const;
      if (receipt.generation !== expected.generation)
        return { status: "STALE", syntheticOnly: true } as const;
      const key = {
        operationRef_generation_instanceRef_outcome: {
          operationRef: receipt.operationRef,
          generation: receipt.generation,
          instanceRef: receipt.instanceRef,
          outcome: receipt.outcome,
        },
      };
      const previous = await tx.syntheticTransportReceipt.findUnique({
        where: key,
      });
      const deliveredBefore = await tx.syntheticTransportReceipt.findUnique({
        where: {
          operationRef_generation_instanceRef_outcome: {
            operationRef: receipt.operationRef,
            generation: receipt.generation,
            instanceRef: receipt.instanceRef,
            outcome: "DELIVERED",
          },
        },
      });
      if (deliveredBefore && receipt.outcome === "UNAVAILABLE")
        return { status: "STALE", syntheticOnly: true } as const;
      if (!previous)
        await tx.syntheticTransportReceipt.create({
          data: {
            operationRef: receipt.operationRef,
            generation: receipt.generation,
            instanceRef: receipt.instanceRef,
            outcome: receipt.outcome,
          },
        });
      const delivered = await tx.syntheticTransportReceipt.count({
        where: {
          operationRef: receipt.operationRef,
          generation: receipt.generation,
          outcome: "DELIVERED",
        },
      });
      return {
        status: previous ? "DUPLICATE" : "RECORDED",
        transportStatus:
          delivered === expected.instances.length
            ? "DELIVERED"
            : delivered
              ? "PARTIAL"
              : "PENDING",
        syntheticOnly: true,
      } as const;
    });
  }
}
