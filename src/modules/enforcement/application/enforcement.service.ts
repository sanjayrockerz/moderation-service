import {
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { z } from "zod";
import {
  ENFORCEMENT_AUTHORIZATION,
  ENFORCEMENT_EXECUTION_GATE,
  ENFORCEMENT_REPOSITORY,
  EnforcementAuthorizationDeniedError,
  SYNTHETIC_ADAPTER_REGISTRY,
  type EnforcementAuthorizationPort,
  type SyntheticEnforcementAdapterRegistry,
  type SyntheticEnforcementExecutionGate,
} from "./enforcement-ports.js";
import type {
  EnforcementAction,
  EnforcementMetricsSnapshot,
  EnforcementOperationRecord,
  EnforcementRepository,
} from "./enforcement.repository.js";
import {
  syntheticEnforcementOperationCreateSchema,
  syntheticEnforcementReceiptSchema,
  syntheticOperationKeySchema,
  type SyntheticEnforcementOperationCreate,
  type SyntheticEnforcementReceiptInput,
  type SyntheticOperationKey,
} from "../domain/operation.js";

const retryInputSchema = z.object({ retryAt: z.coerce.date() }).strict();

// Bounds the local simulator only. An unknown result remains in progress.
export async function withSyntheticAdapterDeadline<T>(
  work: Promise<T>,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Synthetic adapter timeout")),
          1000,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

@Injectable()
export class EnforcementService {
  constructor(
    @Inject(ENFORCEMENT_REPOSITORY)
    private readonly repository: EnforcementRepository,
    @Inject(ENFORCEMENT_AUTHORIZATION)
    private readonly authorization: EnforcementAuthorizationPort,
    @Inject(ENFORCEMENT_EXECUTION_GATE)
    private readonly gate: SyntheticEnforcementExecutionGate,
    @Inject(SYNTHETIC_ADAPTER_REGISTRY)
    private readonly adapters: SyntheticEnforcementAdapterRegistry,
  ) {}

  async create(raw: unknown): Promise<EnforcementOperationRecord> {
    const input: SyntheticEnforcementOperationCreate =
      syntheticEnforcementOperationCreateSchema.parse(raw);
    const actor = await this.authorize("ISSUE_OPERATION", input.idempotencyKey);
    return this.repository.create(input, actor);
  }

  async get(rawKey: unknown): Promise<EnforcementOperationRecord | null> {
    const key = syntheticOperationKeySchema.parse(rawKey);
    return this.repository.get(
      key,
      await this.authorize("READ_OPERATION", key),
    );
  }

  async execute(rawKey: unknown): Promise<EnforcementOperationRecord> {
    const key = syntheticOperationKeySchema.parse(rawKey);
    const actor = await this.authorize("EXECUTE_OPERATION", key);
    if (!this.gate.isEnabled())
      throw new ServiceUnavailableException("Synthetic execution is disabled");
    const current = await this.repository.getForAdapter(key);
    if (!current)
      throw new ServiceUnavailableException("Operation unavailable");
    const running = await this.repository.beginAttempt(key, actor, new Date());
    const adapter = this.adapters.forDomain(running.domain);
    let receipt: SyntheticEnforcementReceiptInput;
    try {
      receipt = syntheticEnforcementReceiptSchema.parse(
        await withSyntheticAdapterDeadline(
          adapter.apply(running, running.attemptCount),
        ),
      );
    } catch {
      // An adapter exception does not prove that the domain side had no effect.
      // Keep the durable attempt in progress so only reconciliation can resolve it.
      throw new ServiceUnavailableException(
        "Synthetic adapter outcome is unknown; reconcile the operation",
      );
    }
    this.assertReceiptMatches(receipt, running);
    const receiptActor = await this.authorize("RECEIVE_ADAPTER_RECEIPT", key);
    return this.repository.recordReceipt(receipt, receiptActor);
  }

  async receiveAdapterReceipt(
    raw: unknown,
  ): Promise<EnforcementOperationRecord> {
    const receipt = syntheticEnforcementReceiptSchema.parse(raw);
    const actor = await this.authorize(
      "RECEIVE_ADAPTER_RECEIPT",
      receipt.idempotencyKey,
    );
    const operation = await this.repository.getForAdapter(
      receipt.idempotencyKey,
    );
    if (!operation)
      throw new ServiceUnavailableException("Operation unavailable");
    this.assertReceiptMatches(receipt, operation);
    return this.repository.recordReceipt(receipt, actor);
  }

  async scheduleRetry(
    rawKey: unknown,
    raw: unknown,
  ): Promise<EnforcementOperationRecord> {
    const key = syntheticOperationKeySchema.parse(rawKey);
    const { retryAt } = retryInputSchema.parse(raw);
    return this.repository.scheduleRetry(
      key,
      retryAt,
      await this.authorize("SCHEDULE_RETRY", key),
      new Date(),
    );
  }

  async supersede(
    rawKey: unknown,
    rawSuccessorKey: unknown,
  ): Promise<EnforcementOperationRecord> {
    const key = syntheticOperationKeySchema.parse(rawKey);
    const successorKey = syntheticOperationKeySchema.parse(rawSuccessorKey);
    return this.repository.supersede(
      key,
      successorKey,
      await this.authorize("SUPERSEDE_OPERATION", key),
    );
  }

  async reconcile(rawKey: unknown): Promise<EnforcementOperationRecord> {
    const key = syntheticOperationKeySchema.parse(rawKey);
    const actor = await this.authorize("RECONCILE_OPERATION", key);
    if (!this.gate.isEnabled())
      throw new ServiceUnavailableException("Synthetic execution is disabled");
    const noted = await this.repository.noteReconciliation(key, actor);
    const adapter = this.adapters.forDomain(noted.domain);
    let receipt: SyntheticEnforcementReceiptInput | null;
    try {
      receipt = await withSyntheticAdapterDeadline(
        adapter.reconcile(noted, noted.attemptCount),
      );
    } catch {
      throw new ServiceUnavailableException(
        "Synthetic reconciliation is unavailable",
      );
    }
    if (!receipt) return noted;
    const valid = syntheticEnforcementReceiptSchema.parse(receipt);
    this.assertReceiptMatches(valid, noted);
    return this.repository.recordReceipt(
      valid,
      await this.authorize("RECEIVE_ADAPTER_RECEIPT", key),
    );
  }

  async metrics(): Promise<EnforcementMetricsSnapshot> {
    await this.authorize("READ_METRICS");
    return this.repository.metrics(new Date());
  }

  private async authorize(
    action: EnforcementAction,
    key?: SyntheticOperationKey,
  ): Promise<string> {
    try {
      return (await this.authorization.authorize(action, key)).actorReference;
    } catch (error) {
      if (!(error instanceof EnforcementAuthorizationDeniedError)) throw error;
      if (key) await this.repository.recordAuthorizationDenial(key, action);
      throw new ForbiddenException("Synthetic enforcement access denied");
    }
  }

  private assertReceiptMatches(
    receipt: SyntheticEnforcementReceiptInput,
    operation: EnforcementOperationRecord,
  ): void {
    if (
      receipt.idempotencyKey !== operation.idempotencyKey ||
      receipt.adapterDomain !== operation.domain ||
      receipt.attemptNumber > operation.attemptCount
    ) {
      throw new ServiceUnavailableException(
        "Adapter receipt does not match the operation",
      );
    }
  }
}
