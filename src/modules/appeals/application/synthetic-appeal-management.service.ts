import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { syntheticAppealActorSchema } from "../domain/synthetic-appeal.js";
import type {
  SyntheticAppealActor,
  SyntheticAppealOutcome,
  SyntheticAppealReceipt,
} from "../domain/synthetic-appeal.js";
import {
  assignIndependentSyntheticReviewer,
  recordSyntheticOwnerReceipt,
  resolveSyntheticAppeal,
  submitSyntheticAppeal,
} from "../domain/synthetic-appeal.js";
import type {
  SyntheticAppealRepository,
  SyntheticAppealVersion,
} from "./synthetic-appeal.repository.js";
import { SYNTHETIC_APPEAL_REPOSITORY } from "./synthetic-appeal.repository.js";

@Injectable()
export class SyntheticAppealManagementService {
  constructor(
    @Inject(SYNTHETIC_APPEAL_REPOSITORY)
    private readonly repository: SyntheticAppealRepository,
  ) {}

  async submit(
    input: unknown,
    actor: unknown,
  ): Promise<SyntheticAppealVersion> {
    return this.repository.create(submitSyntheticAppeal(input, actor));
  }

  async get(
    appealId: string,
    actorInput: unknown,
  ): Promise<SyntheticAppealVersion> {
    const actor = this.parseActor(actorInput);
    const current = await this.repository.get(appealId);
    if (!current) throw new NotFoundException("Synthetic appeal was not found");
    const canRead =
      actor.actorRef === current.appeal.appellantRef ||
      actor.actorRef === current.appeal.assignedReviewerRef;
    if (!canRead)
      throw new ForbiddenException("Synthetic appeal access denied");
    return current;
  }

  async assign(
    appealId: string,
    reviewerRef: string,
    actor: unknown,
  ): Promise<SyntheticAppealVersion> {
    this.requireRole(actor, "SYNTHETIC_APPEAL_COORDINATOR");
    const current = await this.requireAppeal(appealId);
    const next = assignIndependentSyntheticReviewer(
      current.appeal,
      reviewerRef,
      actor,
    );
    return this.repository.append(appealId, current.revision, next);
  }

  async resolve(
    appealId: string,
    outcome: SyntheticAppealOutcome,
    actor: unknown,
  ): Promise<SyntheticAppealVersion> {
    this.requireRole(actor, "SYNTHETIC_APPEAL_REVIEWER");
    const current = await this.requireAppeal(appealId);
    const next = resolveSyntheticAppeal(current.appeal, outcome, actor);
    return this.repository.append(appealId, current.revision, next);
  }

  async recordReceipt(
    appealId: string,
    receipt: SyntheticAppealReceipt,
    actor: unknown,
  ): Promise<SyntheticAppealVersion> {
    this.requireRole(actor, "SYNTHETIC_SOURCE_OWNER");
    const current = await this.requireAppeal(appealId);
    const next = recordSyntheticOwnerReceipt(current.appeal, receipt, actor);
    if (next === current.appeal) return current;
    return this.repository.append(appealId, current.revision, next);
  }

  private async requireAppeal(
    appealId: string,
  ): Promise<SyntheticAppealVersion> {
    const current = await this.repository.get(appealId);
    if (!current) throw new NotFoundException("Synthetic appeal was not found");
    return current;
  }

  private parseActor(value: unknown): SyntheticAppealActor {
    return syntheticAppealActorSchema.parse(value);
  }

  private requireRole(
    value: unknown,
    role: SyntheticAppealActor["role"],
  ): void {
    if (this.parseActor(value).role !== role)
      throw new ForbiddenException("Synthetic appeal operation denied");
  }
}
