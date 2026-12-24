import type { Prisma } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import {
  ActivePolicyVersionConflictError,
  assertPolicyTransition,
  PolicyNotFoundError,
} from "../domain/policy.js";
import type {
  PolicyKey,
  PolicyLifecycleStatus,
  PolicyVersionInput,
} from "../domain/policy.js";
import type {
  PolicyRecord,
  PolicyRepository,
  PolicyUnitOfWork,
  PolicyVersionRecord,
  PolicyWriteMetadata,
} from "../application/policy.repository.js";

const policyInclude = {
  versions: {
    include: { state: true },
    orderBy: { version: "asc" },
  },
  auditEvents: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.PolicyDefinitionInclude;

type DatabasePolicy = Prisma.PolicyDefinitionGetPayload<{
  include: typeof policyInclude;
}>;

function mapVersion(
  version: DatabasePolicy["versions"][number],
): PolicyVersionRecord {
  if (!version.state) {
    throw new Error("Policy version is missing its lifecycle state row");
  }
  return {
    id: version.id,
    policyId: version.policyId,
    version: version.version,
    layer: version.layer,
    priority: version.priority,
    scope: version.scope as unknown as PolicyVersionRecord["scope"],
    document: version.document as unknown as PolicyVersionRecord["document"],
    createdAt: version.createdAt,
    state: {
      status: version.state.status,
      revision: version.state.revision,
      updatedAt: version.state.updatedAt,
    },
  };
}

function mapPolicy(policy: DatabasePolicy): PolicyRecord {
  return {
    id: policy.id,
    key: policy.key as PolicyKey,
    createdAt: policy.createdAt,
    versions: policy.versions.map(mapVersion),
    auditEvents: policy.auditEvents.map((event) => ({
      id: event.id,
      policyId: event.policyId,
      policyVersionId: event.policyVersionId,
      action: event.action,
      actorRef: event.actorRef,
      fromStatus: event.fromStatus,
      toStatus: event.toStatus,
      reason: event.reason,
      correlationId: event.correlationId,
      createdAt: event.createdAt,
    })),
  };
}

export class PrismaPolicyRepository implements PolicyRepository {
  constructor(private readonly prisma: PrismaService) {}

  transaction<T>(work: (unit: PolicyUnitOfWork) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((transaction) =>
      work(new PrismaPolicyUnitOfWork(transaction)),
    );
  }

  async findByKey(key: PolicyKey): Promise<PolicyRecord | null> {
    const policy = await this.prisma.policyDefinition.findUnique({
      where: { key },
      include: policyInclude,
    });
    return policy ? mapPolicy(policy) : null;
  }
}

class PrismaPolicyUnitOfWork implements PolicyUnitOfWork {
  constructor(private readonly tx: Prisma.TransactionClient) {}

  async lockAndRead(key: PolicyKey): Promise<PolicyRecord> {
    const policy = await this.findPolicyRow(key);
    await this.lockPolicy(policy.id);
    return this.readById(policy.id);
  }

  async createPolicy(
    key: PolicyKey,
    initialVersion: PolicyVersionInput,
    metadata: PolicyWriteMetadata,
  ): Promise<PolicyRecord> {
    const policy = await this.tx.policyDefinition.create({ data: { key } });
    const version = await this.createVersionRow(policy.id, 1, initialVersion);
    await this.tx.policyVersionState.create({
      data: {
        policyId: policy.id,
        policyVersionId: version.id,
        status: "DRAFT",
      },
    });
    await this.tx.policyAuditEvent.create({
      data: {
        policyId: policy.id,
        action: "POLICY_CREATED",
        actorRef: metadata.actorRef,
        reason: metadata.reason ?? null,
        correlationId: metadata.correlationId ?? null,
      },
    });
    await this.tx.policyAuditEvent.create({
      data: {
        policyId: policy.id,
        policyVersionId: version.id,
        action: "VERSION_CREATED",
        actorRef: metadata.actorRef,
        toStatus: "DRAFT",
        reason: metadata.reason ?? null,
        correlationId: metadata.correlationId ?? null,
      },
    });
    return this.readById(policy.id);
  }

  async createVersion(
    key: PolicyKey,
    input: PolicyVersionInput,
    metadata: PolicyWriteMetadata,
  ): Promise<PolicyRecord> {
    const policy = await this.findPolicyRow(key);
    await this.lockPolicy(policy.id);
    const versionNumber = await this.tx.policyVersion.aggregate({
      where: { policyId: policy.id },
      _max: { version: true },
    });
    const version = await this.createVersionRow(
      policy.id,
      (versionNumber._max.version ?? 0) + 1,
      input,
    );
    await this.tx.policyVersionState.create({
      data: {
        policyId: policy.id,
        policyVersionId: version.id,
        status: "DRAFT",
      },
    });
    await this.tx.policyAuditEvent.create({
      data: {
        policyId: policy.id,
        policyVersionId: version.id,
        action: "VERSION_CREATED",
        actorRef: metadata.actorRef,
        toStatus: "DRAFT",
        reason: metadata.reason ?? null,
        correlationId: metadata.correlationId ?? null,
      },
    });
    return this.readById(policy.id);
  }

  async transitionVersionStatus(
    key: PolicyKey,
    versionNumber: number,
    nextStatus: PolicyLifecycleStatus,
    metadata: PolicyWriteMetadata,
  ): Promise<PolicyRecord> {
    const policy = await this.findPolicyRow(key);
    await this.lockPolicy(policy.id);
    const version = await this.tx.policyVersion.findFirst({
      where: { policyId: policy.id, version: versionNumber },
      include: { state: true },
    });
    if (!version?.state) throw new PolicyNotFoundError(key, versionNumber);

    assertPolicyTransition(version.state.status, nextStatus);
    if (nextStatus === "ACTIVE") {
      const activeVersion = await this.tx.policyVersionState.findFirst({
        where: {
          policyId: policy.id,
          status: "ACTIVE",
          policyVersionId: { not: version.id },
        },
      });
      if (activeVersion) throw new ActivePolicyVersionConflictError();
    }

    await this.tx.policyVersionState.update({
      where: { policyVersionId: version.id },
      data: { status: nextStatus, revision: { increment: 1 } },
    });
    await this.tx.policyAuditEvent.create({
      data: {
        policyId: policy.id,
        policyVersionId: version.id,
        action: "STATUS_CHANGED",
        actorRef: metadata.actorRef,
        fromStatus: version.state.status,
        toStatus: nextStatus,
        reason: metadata.reason ?? null,
        correlationId: metadata.correlationId ?? null,
      },
    });
    return this.readById(policy.id);
  }

  private async createVersionRow(
    policyId: string,
    version: number,
    input: PolicyVersionInput,
  ) {
    return this.tx.policyVersion.create({
      data: {
        policyId,
        version,
        layer: input.layer,
        priority: input.priority,
        scope: input.scope as Prisma.InputJsonValue,
        document: input.document as Prisma.InputJsonValue,
      },
    });
  }

  private async findPolicyRow(key: PolicyKey) {
    const policy = await this.tx.policyDefinition.findUnique({
      where: { key },
    });
    if (!policy) throw new PolicyNotFoundError(key);
    return policy;
  }

  private async lockPolicy(policyId: string): Promise<void> {
    await this.tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM policy_definition WHERE id = ${policyId}::uuid FOR UPDATE
    `;
  }

  private async readById(policyId: string): Promise<PolicyRecord> {
    const policy = await this.tx.policyDefinition.findUnique({
      where: { id: policyId },
      include: policyInclude,
    });
    if (!policy) throw new Error("Policy disappeared in transaction");
    return mapPolicy(policy);
  }
}
