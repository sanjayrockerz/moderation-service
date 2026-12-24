import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ZodError } from "zod";
import {
  syntheticCaseCreateSchema,
  syntheticCaseKeySchema,
  syntheticCaseSubjectSchema,
  syntheticEvidenceReferenceSchema,
  syntheticReferenceSchema,
  syntheticCaseRelationSchema,
  syntheticSourceReferenceSchema,
} from "../domain/case.js";
import type {
  SyntheticCaseCreate,
  SyntheticCaseKey,
  SyntheticCaseSubject,
  SyntheticEvidenceReference,
  SyntheticSourceReference,
} from "../domain/case.js";
import {
  CASE_AUTHORIZATION,
  CASE_FOUNDATION_GATE,
  CASE_REPOSITORY,
  CaseAuthorizationDeniedError,
} from "./case-authorization.port.js";
import type {
  CaseAuthorizationPort,
  SyntheticCaseFoundationGate,
  SyntheticCasePrincipal,
} from "./case-authorization.port.js";
import type {
  CaseAction,
  CaseRepository,
  SyntheticCaseRecord,
} from "./case.repository.js";

function parseInput<T>(
  schema: {
    safeParse(
      value: unknown,
    ): { success: true; data: T } | { success: false; error: ZodError };
  },
  value: unknown,
): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new BadRequestException({
    message: "Synthetic case input is invalid",
    fields: parsed.error.issues.map((issue) => issue.path.join(".")),
  });
}

@Injectable()
export class CaseManagementService {
  constructor(
    @Inject(CASE_REPOSITORY)
    private readonly repository: CaseRepository,
    @Inject(CASE_AUTHORIZATION)
    private readonly authorization: CaseAuthorizationPort,
    @Inject(CASE_FOUNDATION_GATE)
    private readonly gate: SyntheticCaseFoundationGate,
  ) {}

  async assertCanCreate(
    caseKeyInput: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<void> {
    const caseKey = parseInput<SyntheticCaseKey>(
      syntheticCaseKeySchema,
      caseKeyInput,
    );
    await this.authorize("CREATE_CASE", caseKey, principal);
  }

  async create(
    input: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<SyntheticCaseRecord> {
    const parsed = parseInput<SyntheticCaseCreate>(
      syntheticCaseCreateSchema,
      input,
    );
    const actor = await this.authorize(
      "CREATE_CASE",
      parsed.caseKey,
      principal,
    );
    return this.repository.transaction((unit) => unit.create(parsed, actor));
  }

  async get(
    caseKeyInput: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<SyntheticCaseRecord | null> {
    const caseKey = parseInput<SyntheticCaseKey>(
      syntheticCaseKeySchema,
      caseKeyInput,
    );
    const actor = await this.authorize("READ_CASE", caseKey, principal);
    // Ordinary case readers do not inherit evidence-reference access.
    let includeEvidence = false;
    try {
      await this.authorization.authorize(
        "READ_EVIDENCE_REFERENCE",
        caseKey,
        principal,
      );
      includeEvidence = true;
    } catch (error) {
      if (!(error instanceof CaseAuthorizationDeniedError)) throw error;
    }
    return this.repository.transaction((unit) =>
      unit.get(caseKey, actor, includeEvidence),
    );
  }

  async readEvidenceReferences(
    caseKeyInput: unknown,
    principal?: SyntheticCasePrincipal,
  ) {
    const caseKey = this.parseCaseKey(caseKeyInput);
    const actor = await this.authorize(
      "READ_EVIDENCE_REFERENCE",
      caseKey,
      principal,
    );
    const record = await this.repository.transaction((unit) =>
      unit.get(caseKey, actor, true),
    );
    return record?.evidenceReferences ?? null;
  }

  async associateSubject(
    caseKeyInput: unknown,
    subjectInput: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<SyntheticCaseRecord> {
    const caseKey = this.parseCaseKey(caseKeyInput);
    const subject = parseInput<SyntheticCaseSubject>(
      syntheticCaseSubjectSchema,
      subjectInput,
    );
    const actor = await this.authorize("ASSOCIATE_SUBJECT", caseKey, principal);
    return this.repository.transaction((unit) =>
      unit.associateSubject(caseKey, subject, actor),
    );
  }

  async associateSourceReference(
    caseKeyInput: unknown,
    sourceInput: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<SyntheticCaseRecord> {
    const caseKey = this.parseCaseKey(caseKeyInput);
    const source = parseInput<SyntheticSourceReference>(
      syntheticSourceReferenceSchema,
      sourceInput,
    );
    const actor = await this.authorize("ASSOCIATE_SOURCE", caseKey, principal);
    return this.repository.transaction((unit) =>
      unit.associateSource(caseKey, source, actor),
    );
  }

  async assign(
    caseKeyInput: unknown,
    assigneeInput: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<SyntheticCaseRecord> {
    const caseKey = this.parseCaseKey(caseKeyInput);
    const assigneeRef = parseInput<string>(
      syntheticReferenceSchema,
      assigneeInput,
    );
    const actor = await this.authorize("ASSIGN_CASE", caseKey, principal);
    return this.repository.transaction((unit) =>
      unit.assign(caseKey, assigneeRef, actor),
    );
  }

  async close(
    caseKeyInput: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<SyntheticCaseRecord> {
    const caseKey = this.parseCaseKey(caseKeyInput);
    const actor = await this.authorize("CLOSE_CASE", caseKey, principal);
    return this.repository.transaction((unit) => unit.close(caseKey, actor));
  }

  async reopen(
    caseKeyInput: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<SyntheticCaseRecord> {
    const caseKey = this.parseCaseKey(caseKeyInput);
    const actor = await this.authorize("REOPEN_CASE", caseKey, principal);
    return this.repository.transaction((unit) => unit.reopen(caseKey, actor));
  }

  async relate(
    caseKeyInput: unknown,
    input: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<SyntheticCaseRecord> {
    const caseKey = this.parseCaseKey(caseKeyInput);
    const payload = parseInput(syntheticCaseRelationSchema, input);
    if (payload.relatedCaseKey === caseKey) {
      throw new BadRequestException("A case cannot be related to itself");
    }
    const actor = await this.authorize("RELATE_CASE", caseKey, principal);
    return this.repository.transaction((unit) =>
      unit.relate(caseKey, payload.relatedCaseKey, payload.relation, actor),
    );
  }

  async addEvidenceReference(
    caseKeyInput: unknown,
    referenceInput: unknown,
    principal?: SyntheticCasePrincipal,
  ): Promise<SyntheticCaseRecord> {
    const caseKey = this.parseCaseKey(caseKeyInput);
    const reference = parseInput<SyntheticEvidenceReference>(
      syntheticEvidenceReferenceSchema,
      referenceInput,
    );
    const actor = await this.authorize(
      "ADD_EVIDENCE_REFERENCE",
      caseKey,
      principal,
    );
    return this.repository.transaction((unit) =>
      unit.addEvidenceReference(caseKey, reference, actor),
    );
  }

  private parseCaseKey(value: unknown): SyntheticCaseKey {
    return parseInput<SyntheticCaseKey>(syntheticCaseKeySchema, value);
  }

  private async authorize(
    action: CaseAction,
    caseKey: SyntheticCaseKey,
    principal?: SyntheticCasePrincipal,
  ): Promise<{ actorRef: string }> {
    if (!this.gate.isEnabled()) {
      await this.recordDenial(caseKey, action);
      throw new ForbiddenException("Synthetic case foundation is disabled");
    }
    try {
      const actor = await this.authorization.authorize(
        action,
        caseKey,
        principal,
      );
      const actorRef = parseInput<string>(
        syntheticReferenceSchema,
        actor.actorRef,
      );
      return { actorRef };
    } catch (error) {
      if (
        !(error instanceof CaseAuthorizationDeniedError) &&
        !(error instanceof BadRequestException)
      ) {
        throw error;
      }
      await this.recordDenial(caseKey, action);
      throw new ForbiddenException("Synthetic case access denied");
    }
  }

  private async recordDenial(
    caseKey: SyntheticCaseKey,
    attemptedAction: CaseAction,
  ): Promise<void> {
    if (!this.gate.canRecordSyntheticAudit()) return;
    try {
      await this.repository.recordAuthorizationDenial(caseKey, attemptedAction);
    } catch {
      throw new ServiceUnavailableException(
        "Case authorization denial could not be audited",
      );
    }
  }
}
