import type { SyntheticAppeal } from "../domain/synthetic-appeal.js";

export interface SyntheticAppealVersion {
  readonly appeal: SyntheticAppeal;
  readonly revision: number;
}

export const SYNTHETIC_APPEAL_REPOSITORY = Symbol(
  "SYNTHETIC_APPEAL_REPOSITORY",
);

export interface SyntheticAppealRepository {
  create(appeal: SyntheticAppeal): Promise<SyntheticAppealVersion>;
  get(appealId: string): Promise<SyntheticAppealVersion | null>;
  append(
    appealId: string,
    expectedRevision: number,
    next: SyntheticAppeal,
  ): Promise<SyntheticAppealVersion>;
}

export class SyntheticAppealConflictError extends Error {
  constructor(message = "Synthetic appeal revision conflict") {
    super(message);
  }
}
