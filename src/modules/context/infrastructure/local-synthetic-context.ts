import { Inject, Injectable } from "@nestjs/common";
import { ServiceIdentityService } from "../../service-auth/service-identity.js";
import type {
  SyntheticContextAuthorization,
  SyntheticContextRequest,
  SyntheticContextSource,
} from "../application/synthetic-context-access.js";

@Injectable()
export class LocalSyntheticContextAuthorization implements SyntheticContextAuthorization {
  constructor(
    @Inject(ServiceIdentityService)
    private readonly identities: ServiceIdentityService,
  ) {}
  async authorize(
    input: Parameters<SyntheticContextAuthorization["authorize"]>[0],
  ): Promise<boolean> {
    return (
      this.identities.permitsSyntheticContext(input.callerRef) &&
      input.purpose === "SYNTHETIC_CASE_REVIEW" &&
      input.sourceSystem === "synthetic-test" &&
      input.requestedFields.every((field) =>
        ["subjectRef", "sourceRef", "revision"].includes(field),
      )
    );
  }
}

/** Echoes only validated synthetic references. It never reads a source service. */
export class LocalSyntheticReferenceSource implements SyntheticContextSource {
  async read(input: SyntheticContextRequest): Promise<unknown> {
    return {
      status: "AVAILABLE",
      revision: input.expectedRevision,
      fields: {
        subjectRef: input.subjectRef,
        sourceRef: input.sourceRef,
        revision: input.expectedRevision,
      },
    };
  }
}
