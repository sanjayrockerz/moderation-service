import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import type { RequestWithSyntheticPrincipal } from "../../cases/http/local-synthetic-auth.js";
import { LocalSyntheticCaseAuthGuard } from "../../cases/http/local-synthetic-auth.js";
import { PolicyManagementService } from "../application/policy-management.service.js";
import {
  policyKeySchema,
  policyLayerSchema,
  PolicyNotFoundError,
} from "../domain/policy.js";
import { planPolicyPrecedence } from "../domain/policy-precedence.js";

const keySchema = policyKeySchema.regex(
  /^synthetic\.test\.[a-z0-9][a-z0-9._-]{0,95}$/,
);
const versionInput = z
  .object({
    layer: policyLayerSchema,
    priority: z.number().int().min(0).max(100),
  })
  .strict();
const createInput = z
  .object({ key: keySchema, version: versionInput })
  .strict();
const switchInput = z
  .object({
    version: z.number().int().positive(),
    expectedActiveVersion: z.number().int().positive().nullable(),
    rollback: z.boolean(),
  })
  .strict();
const precedenceInput = z
  .object({ keys: z.array(keySchema).min(1).max(32) })
  .strict();

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new BadRequestException("Invalid synthetic policy request");
  return result.data;
}

function fixtureVersion(input: z.infer<typeof versionInput>) {
  return {
    ...input,
    scope: {
      serviceId: "synthetic-test",
      subjectKinds: ["COLLECTIVE_ENTITY"],
      environment: "test",
    },
    document: {
      schemaVersion: "v1",
      content: {
        fixtureStatus: "TEST_ONLY",
        type: "FINDING_OUTCOME",
        categoryId: "synthetic:test:fixture-finding",
        expectedOutcome: "PRESENT",
      },
    },
  };
}

/** Loopback-only synthetic administration. No arbitrary policy documents are accepted. */
@Controller("internal/synthetic/policies")
@UseGuards(LocalSyntheticCaseAuthGuard)
export class SyntheticPolicyAdminController {
  constructor(
    @Inject(PolicyManagementService)
    private readonly policies: PolicyManagementService,
  ) {}

  private async safe<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof PolicyNotFoundError)
        throw new NotFoundException("Synthetic policy not found");
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2002"
      )
        throw new ConflictException("Synthetic policy already exists");
      throw error;
    }
  }

  @Post()
  create(@Body() body: unknown, @Req() request: RequestWithSyntheticPrincipal) {
    const input = parse(createInput, body);
    return this.safe(() =>
      this.policies.createPolicy(
        {
          key: input.key,
          initialVersion: fixtureVersion(input.version),
        },
        request.syntheticCasePrincipal,
      ),
    );
  }

  @Post("precedence")
  @HttpCode(200)
  async precedence(
    @Body() body: unknown,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    const input = parse(precedenceInput, body);
    if (new Set(input.keys).size !== input.keys.length)
      throw new BadRequestException("Duplicate policy key");
    const policies = await Promise.all(
      input.keys.map((key) =>
        this.policies.findByKey(key, request.syntheticCasePrincipal),
      ),
    );
    if (policies.some((policy) => !policy))
      throw new NotFoundException("Synthetic policy not found");
    return planPolicyPrecedence(
      {
        serviceId: "synthetic-test",
        subjectKind: "COLLECTIVE_ENTITY",
        environment: "test",
      },
      policies.flatMap((policy) =>
        policy!.versions.map((v) => ({
          policyId: policy!.id,
          policyKey: policy!.key,
          version: v.version,
          layer: v.layer,
          priority: v.priority,
          scope: v.scope,
          status: v.state.status,
        })),
      ),
    );
  }

  @Get(":key")
  get(
    @Param("key") key: string,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    return this.safe(async () => {
      const policy = await this.policies.findByKey(
        parse(keySchema, key),
        request.syntheticCasePrincipal,
      );
      if (!policy) throw new NotFoundException("Synthetic policy not found");
      return policy;
    });
  }

  @Post(":key/versions")
  createVersion(
    @Param("key") key: string,
    @Body() body: unknown,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    return this.safe(() =>
      this.policies.createVersion(
        parse(keySchema, key),
        fixtureVersion(parse(versionInput, body)),
        {},
        request.syntheticCasePrincipal,
      ),
    );
  }

  @Post(":key/switch")
  @HttpCode(200)
  switchVersion(
    @Param("key") key: string,
    @Body() body: unknown,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    return this.safe(() =>
      this.policies.switchVersion(
        parse(keySchema, key),
        parse(switchInput, body),
        request.syntheticCasePrincipal,
      ),
    );
  }
}
