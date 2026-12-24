import { z } from "zod";
import {
  assessmentContractSchema,
  domainExtensionSchema,
  type AssessmentContract,
  type DomainExtension,
  type SourceSystemId,
} from "./contracts.js";

export class DomainExtensionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainExtensionValidationError";
  }
}

export class DomainExtensionRegistry {
  private readonly schemas = new Map<
    string,
    { ownerSystem: SourceSystemId; schema: z.ZodType }
  >();

  constructor(private readonly allowlistedOwners: readonly SourceSystemId[]) {
    this.allowlistedOwners = Object.freeze([...new Set(allowlistedOwners)]);
  }

  register<TSchema extends z.ZodType>(
    ownerSystem: SourceSystemId,
    namespace: string,
    schemaVersion: string,
    schema: TSchema,
  ): void {
    const parsed = domainExtensionSchema.safeParse({
      ownerSystem,
      namespace,
      schemaVersion,
      payload: {},
    });
    if (!parsed.success) {
      throw new DomainExtensionValidationError(
        "Invalid domain extension schema identity",
      );
    }
    if (!this.allowlistedOwners.includes(ownerSystem)) {
      throw new DomainExtensionValidationError(
        "Domain extension owner is not allowlisted",
      );
    }

    const key = this.key(namespace, schemaVersion);
    if (this.schemas.has(key)) {
      throw new DomainExtensionValidationError(
        "A validator is already registered for this domain extension",
      );
    }
    this.schemas.set(key, { ownerSystem, schema });
  }

  validate(extension: DomainExtension): DomainExtension {
    const registration = this.schemas.get(
      this.key(extension.namespace, extension.schemaVersion),
    );
    if (!registration) {
      throw new DomainExtensionValidationError(
        "No approved validator is registered for this domain extension",
      );
    }
    if (extension.ownerSystem !== registration.ownerSystem) {
      throw new DomainExtensionValidationError(
        "Domain extension owner does not match its registration",
      );
    }

    const parsed = registration.schema.safeParse(extension.payload);
    const jsonPayload = parsed.success
      ? domainExtensionSchema.shape.payload.safeParse(parsed.data)
      : null;
    if (!parsed.success || !jsonPayload?.success) {
      const issues = parsed.success
        ? "validator output must remain a JSON object"
        : parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
      throw new DomainExtensionValidationError(
        `Domain extension payload is invalid${issues ? `: ${issues}` : ""}`,
      );
    }
    return {
      ...extension,
      payload: jsonPayload.data,
    };
  }

  validateAssessment(value: unknown): AssessmentContract {
    const assessment = assessmentContractSchema.parse(value);
    return {
      ...assessment,
      extensions: assessment.extensions.map((extension) =>
        this.validate(extension),
      ),
    };
  }

  private key(namespace: string, schemaVersion: string): string {
    return `${namespace}@${schemaVersion}`;
  }
}
