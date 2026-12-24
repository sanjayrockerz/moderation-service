import { Injectable } from "@nestjs/common";
import type {
  EnforcementAction,
  EnforcementMetricsSnapshot,
  EnforcementOperationRecord,
} from "./enforcement.repository.js";
import type {
  SyntheticEnforcementDomain,
  SyntheticEnforcementReceiptInput,
  SyntheticOperationKey,
} from "../domain/operation.js";

export const ENFORCEMENT_REPOSITORY = Symbol("ENFORCEMENT_REPOSITORY");
export const ENFORCEMENT_AUTHORIZATION = Symbol("ENFORCEMENT_AUTHORIZATION");
export const ENFORCEMENT_EXECUTION_GATE = Symbol("ENFORCEMENT_EXECUTION_GATE");
export const SYNTHETIC_ADAPTER_REGISTRY = Symbol("SYNTHETIC_ADAPTER_REGISTRY");

export class EnforcementAuthorizationDeniedError extends Error {
  constructor() {
    super("Synthetic enforcement access denied");
    this.name = "EnforcementAuthorizationDeniedError";
  }
}

export interface EnforcementAuthorizationPort {
  authorize(
    action: EnforcementAction,
    key?: SyntheticOperationKey,
  ): Promise<{ readonly actorReference: string }>;
}

export interface SyntheticEnforcementExecutionGate {
  isEnabled(): boolean;
}

export interface SyntheticEnforcementAdapter {
  readonly kind: "SYNTHETIC_TEST";
  readonly domain: SyntheticEnforcementDomain;
  apply(
    operation: EnforcementOperationRecord,
    attemptNumber: number,
  ): Promise<SyntheticEnforcementReceiptInput>;
  reconcile(
    operation: EnforcementOperationRecord,
    attemptNumber: number,
  ): Promise<SyntheticEnforcementReceiptInput | null>;
}

export interface SyntheticEnforcementAdapterRegistry {
  forDomain(domain: SyntheticEnforcementDomain): SyntheticEnforcementAdapter;
}

export interface EnforcementMetricsPort {
  snapshot(now?: Date): Promise<EnforcementMetricsSnapshot>;
}

@Injectable()
export class DenyAllEnforcementAuthorization implements EnforcementAuthorizationPort {
  async authorize(): Promise<never> {
    throw new EnforcementAuthorizationDeniedError();
  }
}

export class SyntheticAdapterRegistry implements SyntheticEnforcementAdapterRegistry {
  private readonly adapters: ReadonlyMap<
    SyntheticEnforcementDomain,
    SyntheticEnforcementAdapter
  >;

  constructor(adapters: readonly SyntheticEnforcementAdapter[]) {
    const entries = adapters.map((adapter) => {
      if (adapter.kind !== "SYNTHETIC_TEST") {
        throw new Error(
          "Only synthetic enforcement adapters may be registered",
        );
      }
      return [adapter.domain, adapter] as const;
    });
    if (new Set(entries.map(([domain]) => domain)).size !== entries.length) {
      throw new Error(
        "A synthetic adapter is already registered for this domain",
      );
    }
    this.adapters = new Map(entries);
  }

  forDomain(domain: SyntheticEnforcementDomain): SyntheticEnforcementAdapter {
    const adapter = this.adapters.get(domain);
    if (!adapter) throw new Error("No synthetic adapter for operation domain");
    if (adapter.kind !== "SYNTHETIC_TEST") {
      throw new Error("External adapters cannot execute synthetic operations");
    }
    return adapter;
  }
}

/** Test double: records inert review markers in memory, never calls a service. */
export class ScriptedSyntheticDomainAdapter implements SyntheticEnforcementAdapter {
  readonly kind = "SYNTHETIC_TEST" as const;
  private readonly generations = new Map<string, number>();
  private readonly scriptedOutcomes: Array<
    "APPLIED" | "PARTIALLY_APPLIED" | "FAILED"
  > = [];
  private readonly receipts = new Map<
    string,
    SyntheticEnforcementReceiptInput
  >();

  constructor(
    readonly domain: SyntheticEnforcementDomain,
    private readonly markerName: "chat-review" | "community-review",
  ) {}

  seedTarget(targetReference: string, generation: number): void {
    this.generations.set(targetReference, generation);
  }

  queueOutcome(outcome: "APPLIED" | "PARTIALLY_APPLIED" | "FAILED"): void {
    this.scriptedOutcomes.push(outcome);
  }

  async apply(
    operation: EnforcementOperationRecord,
    attemptNumber: number,
  ): Promise<SyntheticEnforcementReceiptInput> {
    if (operation.domain !== this.domain) {
      throw new Error("Synthetic adapter domain mismatch");
    }
    const receiptKey = this.receiptKey(operation.idempotencyKey, attemptNumber);
    const prior = this.receipts.get(receiptKey);
    if (prior) return prior;

    const current = this.generations.get(operation.targetReference);
    if (current === undefined) {
      throw new Error("Synthetic target fixture was not seeded");
    }
    if (current !== operation.expectedGeneration) {
      return this.store({
        receiptKey,
        idempotencyKey: operation.idempotencyKey,
        attemptNumber,
        adapterDomain: this.domain,
        outcome: "STALE",
        observedGeneration: current,
        effectReference: null,
      });
    }

    const requested = this.scriptedOutcomes.shift() ?? "APPLIED";
    if (requested === "PARTIALLY_APPLIED") {
      return this.store({
        receiptKey,
        idempotencyKey: operation.idempotencyKey,
        attemptNumber,
        adapterDomain: this.domain,
        outcome: requested,
        observedGeneration: current,
        effectReference: `synthetic:effect:${this.markerName}:attempt-${attemptNumber}`,
      });
    }
    if (requested === "FAILED") {
      return this.store({
        receiptKey,
        idempotencyKey: operation.idempotencyKey,
        attemptNumber,
        adapterDomain: this.domain,
        outcome: requested,
        observedGeneration: current,
        effectReference: null,
      });
    }

    const nextGeneration = current + 1;
    this.generations.set(operation.targetReference, nextGeneration);
    return this.store({
      receiptKey,
      idempotencyKey: operation.idempotencyKey,
      attemptNumber,
      adapterDomain: this.domain,
      outcome: "APPLIED",
      observedGeneration: nextGeneration,
      effectReference: `synthetic:effect:${this.markerName}:attempt-${attemptNumber}`,
    });
  }

  async reconcile(
    operation: EnforcementOperationRecord,
    attemptNumber: number,
  ): Promise<SyntheticEnforcementReceiptInput | null> {
    return (
      this.receipts.get(
        this.receiptKey(operation.idempotencyKey, attemptNumber),
      ) ?? null
    );
  }

  private receiptKey(key: SyntheticOperationKey, attempt: number): string {
    return `synthetic:receipt:${key.slice("synthetic:enforcement:".length)}:${attempt}`;
  }

  private store(
    receipt: SyntheticEnforcementReceiptInput,
  ): SyntheticEnforcementReceiptInput {
    this.receipts.set(receipt.receiptKey, receipt);
    return receipt;
  }
}
