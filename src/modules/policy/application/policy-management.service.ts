import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
} from "@nestjs/common";
import { ZodError } from "zod";
import type { SyntheticCasePrincipal } from "../../cases/application/case-authorization.port.js";
import {
  createPolicyInputSchema,
  policyKeySchema,
  policyStatusTransitionInputSchema,
  policyVersionInputSchema,
} from "../domain/policy.js";
import type {
  CreatePolicyInput,
  PolicyKey,
  PolicyVersionInput,
} from "../domain/policy.js";
import type {
  PolicyActivationGate,
  PolicyAuthorizationPort,
} from "./policy-authorization.port.js";
import {
  POLICY_ACTIVATION_GATE,
  POLICY_AUTHORIZATION,
  POLICY_REPOSITORY,
} from "./policy-authorization.port.js";
import type {
  PolicyRecord,
  PolicyRepository,
  PolicyWriteMetadata,
} from "./policy.repository.js";

function parseInput<T>(
  schema: {
    safeParse(
      value: unknown,
    ): { success: true; data: T } | { success: false; error: ZodError };
  },
  input: unknown,
): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw new BadRequestException({
    message: "Policy administration input is invalid",
    fields: parsed.error.issues.map((issue) => issue.path.join(".")),
  });
}

function writeMetadata(
  actorRef: string,
  fields: { reason?: string | undefined; correlationId?: string | undefined },
): PolicyWriteMetadata {
  return {
    actorRef,
    ...(fields.reason ? { reason: fields.reason } : {}),
    ...(fields.correlationId ? { correlationId: fields.correlationId } : {}),
  };
}

@Injectable()
export class PolicyManagementService {
  constructor(
    @Inject(POLICY_REPOSITORY)
    private readonly repository: PolicyRepository,
    @Inject(POLICY_AUTHORIZATION)
    private readonly authorization: PolicyAuthorizationPort,
    @Inject(POLICY_ACTIVATION_GATE)
    private readonly activationGate: PolicyActivationGate,
  ) {}

  async createPolicy(
    input: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<PolicyRecord> {
    const parsed = parseInput<CreatePolicyInput>(
      createPolicyInputSchema,
      input,
    );
    const actor = await this.authorization.authorize(
      "CREATE_POLICY",
      parsed.key,
      principal,
    );
    return this.repository.transaction((unit) =>
      unit.createPolicy(
        parsed.key,
        parsed.initialVersion,
        writeMetadata(actor.actorRef, parsed),
      ),
    );
  }

  async createVersion(
    policyKeyInput: unknown,
    versionInput: unknown,
    metadataInput: unknown = {},
    principal?: SyntheticCasePrincipal,
  ): Promise<PolicyRecord> {
    const policyKey = parseInput<PolicyKey>(policyKeySchema, policyKeyInput);
    const version = parseInput<PolicyVersionInput>(
      policyVersionInputSchema,
      versionInput,
    );
    const metadata = parseInput(
      policyStatusTransitionInputSchema.omit({ nextStatus: true }),
      metadataInput,
    );
    const actor = await this.authorization.authorize(
      "CREATE_VERSION",
      policyKey,
      principal,
    );
    return this.repository.transaction((unit) =>
      unit.createVersion(
        policyKey,
        version,
        writeMetadata(actor.actorRef, metadata),
      ),
    );
  }

  async transitionVersionStatus(
    policyKeyInput: unknown,
    version: number,
    input: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<PolicyRecord> {
    const policyKey = parseInput<PolicyKey>(policyKeySchema, policyKeyInput);
    const parsed = parseInput(policyStatusTransitionInputSchema, input);
    if (parsed.nextStatus === "ACTIVE" && !this.activationGate.isEnabled()) {
      throw new ForbiddenException("Policy activation is disabled");
    }

    const actor = await this.authorization.authorize(
      "TRANSITION_LIFECYCLE",
      policyKey,
      principal,
    );
    return this.repository.transaction((unit) =>
      unit.transitionVersionStatus(
        policyKey,
        version,
        parsed.nextStatus,
        writeMetadata(actor.actorRef, parsed),
      ),
    );
  }

  async findByKey(
    policyKeyInput: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<PolicyRecord | null> {
    const policyKey = parseInput<PolicyKey>(policyKeySchema, policyKeyInput);
    await this.authorization.authorize("READ_POLICY", policyKey, principal);
    return this.repository.findByKey(policyKey);
  }

  /** Atomically switch a draft or restore a retired snapshot as a new version. */
  async switchVersion(
    keyInput: unknown,
    input: {
      version: number;
      expectedActiveVersion: number | null;
      rollback: boolean;
    },
    principal?: SyntheticCasePrincipal,
  ): Promise<PolicyRecord> {
    const key = parseInput<PolicyKey>(policyKeySchema, keyInput);
    if (!this.activationGate.isEnabled())
      throw new ForbiddenException("Policy activation is disabled");
    const actor = await this.authorization.authorize(
      "TRANSITION_LIFECYCLE",
      key,
      principal,
    );
    if (
      !Number.isSafeInteger(input.version) ||
      input.version < 1 ||
      (input.expectedActiveVersion !== null &&
        (!Number.isSafeInteger(input.expectedActiveVersion) ||
          input.expectedActiveVersion < 1))
    ) {
      throw new BadRequestException("Invalid policy version");
    }
    return this.repository.transaction(async (unit) => {
      const policy = await unit.lockAndRead(key);
      const active = policy.versions.find((v) => v.state.status === "ACTIVE");
      if ((active?.version ?? null) !== input.expectedActiveVersion) {
        throw new ConflictException("Active policy version changed");
      }
      const target = policy.versions.find((v) => v.version === input.version);
      if (
        !target ||
        (input.rollback
          ? target.state.status !== "RETIRED"
          : target.state.status !== "DRAFT")
      ) {
        throw new ConflictException("Policy version cannot be switched");
      }
      let next = target.version;
      const metadata = {
        actorRef: actor.actorRef,
        reason: input.rollback
          ? `rollback-to-version:${target.version}`
          : "synthetic-activation",
      };
      if (input.rollback) {
        const created = await unit.createVersion(
          key,
          {
            layer: target.layer,
            priority: target.priority,
            scope: target.scope,
            document: target.document,
          },
          metadata,
        );
        next = created.versions[created.versions.length - 1]!.version;
      }
      if (active)
        await unit.transitionVersionStatus(
          key,
          active.version,
          "RETIRED",
          metadata,
        );
      return unit.transitionVersionStatus(key, next, "ACTIVE", metadata);
    });
  }
}
