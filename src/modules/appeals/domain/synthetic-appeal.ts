import { z } from "zod";

const syntheticRef = z
  .string()
  .regex(/^synthetic:[a-z0-9][a-z0-9:._/-]{0,120}$/);
const syntheticActorRef = z
  .string()
  .regex(/^synthetic:actor:[a-z0-9][a-z0-9-]{0,80}$/);

export const syntheticAppealCreateSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    appealId: syntheticRef.regex(/^synthetic:appeal:/),
    decisionId: syntheticRef.regex(/^synthetic:decision:/),
    requestRef: syntheticRef,
    appellantRef: syntheticActorRef,
    originalReviewerRef: syntheticActorRef,
  })
  .strict();

export const syntheticAppealActorSchema = z
  .object({
    actorRef: syntheticActorRef,
    role: z.enum([
      "SYNTHETIC_APPELLANT",
      "SYNTHETIC_APPEAL_COORDINATOR",
      "SYNTHETIC_APPEAL_REVIEWER",
      "SYNTHETIC_SOURCE_OWNER",
    ]),
  })
  .strict();

export const syntheticAppealOutcomeSchema = z.enum([
  "UPHELD",
  "MODIFIED",
  "REVERSED",
  "REMANDED",
]);

export const syntheticAppealReceiptSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    requestRef: syntheticRef,
    receiptRef: syntheticRef,
    outcome: z.enum(["ACKNOWLEDGED", "REJECTED", "PARTIAL", "UNAVAILABLE"]),
  })
  .strict();

export const syntheticAppealSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    appealId: syntheticRef.regex(/^synthetic:appeal:/),
    decisionId: syntheticRef.regex(/^synthetic:decision:/),
    requestRef: syntheticRef,
    appellantRef: syntheticActorRef,
    originalReviewerRef: syntheticActorRef,
    assignedReviewerRef: syntheticActorRef.nullable(),
    status: z.enum(["SUBMITTED", "UNDER_REVIEW", "RESOLVED"]),
    outcome: syntheticAppealOutcomeSchema.nullable(),
    correctiveRequest: z
      .object({
        contractVersion: z.literal("1.0"),
        requestRef: syntheticRef,
        status: z.enum([
          "PENDING",
          "ACKNOWLEDGED",
          "REJECTED",
          "PARTIAL",
          "UNAVAILABLE",
        ]),
        receiptRef: syntheticRef.nullable(),
      })
      .strict()
      .nullable(),
    audit: z
      .array(
        z
          .object({
            sequence: z.number().int().positive(),
            action: z.enum([
              "APPEAL_SUBMITTED",
              "INDEPENDENT_REVIEW_ASSIGNED",
              "APPEAL_RESOLVED",
              "CORRECTIVE_REQUEST_RECORDED",
              "OWNER_RECEIPT_RECORDED",
            ]),
            actorRef: syntheticActorRef,
            outcome: z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/),
          })
          .strict(),
      )
      .min(1),
    syntheticOnly: z.literal(true),
  })
  .strict()
  .superRefine((appeal, context) => {
    if (
      appeal.audit[0]?.sequence !== 1 ||
      appeal.audit[0]?.action !== "APPEAL_SUBMITTED" ||
      appeal.audit[0]?.actorRef !== appeal.appellantRef
    ) {
      context.addIssue({
        code: "custom",
        path: ["audit"],
        message: "appeal history must start with its synthetic submission",
      });
    }
    appeal.audit.forEach((event, index) => {
      if (event.sequence !== index + 1) {
        context.addIssue({
          code: "custom",
          path: ["audit", index, "sequence"],
          message: "appeal history sequence must be contiguous",
        });
      }
    });
    if (
      appeal.assignedReviewerRef &&
      (appeal.assignedReviewerRef === appeal.appellantRef ||
        appeal.assignedReviewerRef === appeal.originalReviewerRef)
    ) {
      context.addIssue({
        code: "custom",
        path: ["assignedReviewerRef"],
        message: "appeal reviewer must be independent in test scope",
      });
    }
    if (
      appeal.status === "SUBMITTED" &&
      (appeal.assignedReviewerRef !== null ||
        appeal.outcome !== null ||
        appeal.correctiveRequest !== null ||
        appeal.audit.length !== 1)
    ) {
      context.addIssue({
        code: "custom",
        path: ["status"],
        message: "submitted appeal has inconsistent lifecycle data",
      });
    }
    if (
      appeal.status === "UNDER_REVIEW" &&
      (!appeal.assignedReviewerRef ||
        appeal.outcome !== null ||
        appeal.correctiveRequest !== null ||
        appeal.audit.at(-1)?.action !== "INDEPENDENT_REVIEW_ASSIGNED")
    ) {
      context.addIssue({
        code: "custom",
        path: ["status"],
        message: "under-review appeal has inconsistent lifecycle data",
      });
    }
    if (appeal.status === "RESOLVED") {
      const correctionRequired = appeal.outcome !== "UPHELD";
      if (
        appeal.outcome === null ||
        correctionRequired !== (appeal.correctiveRequest !== null) ||
        !appeal.audit.some((event) => event.action === "APPEAL_RESOLVED") ||
        (appeal.correctiveRequest !== null &&
          !appeal.audit.some(
            (event) => event.action === "CORRECTIVE_REQUEST_RECORDED",
          )) ||
        (appeal.correctiveRequest !== null &&
          appeal.correctiveRequest.status !== "PENDING" &&
          !appeal.audit.some(
            (event) => event.action === "OWNER_RECEIPT_RECORDED",
          ))
      ) {
        context.addIssue({
          code: "custom",
          path: ["status"],
          message:
            "resolved appeal has inconsistent outcome or receipt history",
        });
      }
    }
  });

export type SyntheticAppeal = z.infer<typeof syntheticAppealSchema>;
export type SyntheticAppealActor = z.infer<typeof syntheticAppealActorSchema>;
export type SyntheticAppealOutcome = z.infer<
  typeof syntheticAppealOutcomeSchema
>;
export type SyntheticAppealReceipt = z.infer<
  typeof syntheticAppealReceiptSchema
>;

function parseActor(value: unknown): SyntheticAppealActor {
  return syntheticAppealActorSchema.parse(value);
}

function append(
  appeal: SyntheticAppeal,
  action: SyntheticAppeal["audit"][number]["action"],
  actorRef: string,
  outcome: string,
): SyntheticAppeal["audit"] {
  return [
    ...appeal.audit,
    { sequence: appeal.audit.length + 1, action, actorRef, outcome },
  ];
}

function freezeAppeal(appeal: SyntheticAppeal): SyntheticAppeal {
  for (const event of appeal.audit) Object.freeze(event);
  Object.freeze(appeal.audit);
  if (appeal.correctiveRequest) Object.freeze(appeal.correctiveRequest);
  return Object.freeze(appeal);
}

export function submitSyntheticAppeal(
  input: unknown,
  actorInput: unknown,
): SyntheticAppeal {
  const request = syntheticAppealCreateSchema.parse(input);
  const actor = parseActor(actorInput);
  if (
    actor.role !== "SYNTHETIC_APPELLANT" ||
    actor.actorRef !== request.appellantRef ||
    request.appellantRef === request.originalReviewerRef
  ) {
    throw new Error("Synthetic appeal submission is not authorized");
  }
  return freezeAppeal(
    syntheticAppealSchema.parse({
      ...request,
      assignedReviewerRef: null,
      status: "SUBMITTED",
      outcome: null,
      correctiveRequest: null,
      audit: [
        {
          sequence: 1,
          action: "APPEAL_SUBMITTED",
          actorRef: actor.actorRef,
          outcome: "ACCEPTED_TEST_ONLY",
        },
      ],
      syntheticOnly: true,
    }),
  );
}

export function assignIndependentSyntheticReviewer(
  appealInput: unknown,
  reviewerRefInput: unknown,
  actorInput: unknown,
): SyntheticAppeal {
  const appeal = syntheticAppealSchema.parse(appealInput);
  const reviewerRef = syntheticActorRef.parse(reviewerRefInput);
  const actor = parseActor(actorInput);
  if (
    appeal.status !== "SUBMITTED" ||
    actor.role !== "SYNTHETIC_APPEAL_COORDINATOR" ||
    actor.actorRef === reviewerRef ||
    reviewerRef === appeal.appellantRef ||
    reviewerRef === appeal.originalReviewerRef
  ) {
    throw new Error("Independent synthetic appeal reviewer assignment denied");
  }
  return freezeAppeal(
    syntheticAppealSchema.parse({
      ...appeal,
      assignedReviewerRef: reviewerRef,
      status: "UNDER_REVIEW",
      audit: append(
        appeal,
        "INDEPENDENT_REVIEW_ASSIGNED",
        actor.actorRef,
        "ASSIGNED_TEST_ONLY",
      ),
    }),
  );
}

export function resolveSyntheticAppeal(
  appealInput: unknown,
  outcomeInput: unknown,
  actorInput: unknown,
): SyntheticAppeal {
  const appeal = syntheticAppealSchema.parse(appealInput);
  const outcome = syntheticAppealOutcomeSchema.parse(outcomeInput);
  const actor = parseActor(actorInput);
  if (
    appeal.status !== "UNDER_REVIEW" ||
    actor.role !== "SYNTHETIC_APPEAL_REVIEWER" ||
    actor.actorRef !== appeal.assignedReviewerRef ||
    actor.actorRef === appeal.appellantRef ||
    actor.actorRef === appeal.originalReviewerRef
  ) {
    throw new Error("Independent synthetic appeal resolution denied");
  }
  const corrected = outcome !== "UPHELD";
  const resolved = {
    ...appeal,
    status: "RESOLVED",
    outcome,
    correctiveRequest: corrected
      ? {
          contractVersion: "1.0",
          requestRef: `synthetic:correction:${appeal.appealId.slice("synthetic:appeal:".length)}`,
          status: "PENDING",
          receiptRef: null,
        }
      : null,
    audit: append(appeal, "APPEAL_RESOLVED", actor.actorRef, outcome),
  };
  return corrected
    ? freezeAppeal(
        syntheticAppealSchema.parse({
          ...resolved,
          audit: append(
            resolved as SyntheticAppeal,
            "CORRECTIVE_REQUEST_RECORDED",
            actor.actorRef,
            "PENDING_OWNER_RECEIPT",
          ),
        }),
      )
    : freezeAppeal(syntheticAppealSchema.parse(resolved));
}

export function recordSyntheticOwnerReceipt(
  appealInput: unknown,
  receiptInput: unknown,
  actorInput: unknown,
): SyntheticAppeal {
  const appeal = syntheticAppealSchema.parse(appealInput);
  const receipt = syntheticAppealReceiptSchema.parse(receiptInput);
  const actor = parseActor(actorInput);
  const request = appeal.correctiveRequest;
  if (
    actor.role !== "SYNTHETIC_SOURCE_OWNER" ||
    appeal.status !== "RESOLVED" ||
    !request ||
    request.requestRef !== receipt.requestRef
  ) {
    throw new Error("Synthetic owner receipt does not match a pending request");
  }
  if (request.status !== "PENDING") {
    if (
      request.receiptRef === receipt.receiptRef &&
      request.status === receipt.outcome
    ) {
      return appeal;
    }
    throw new Error("Synthetic corrective request already has a receipt");
  }
  return freezeAppeal(
    syntheticAppealSchema.parse({
      ...appeal,
      correctiveRequest: {
        ...request,
        status: receipt.outcome,
        receiptRef: receipt.receiptRef,
      },
      audit: append(
        appeal,
        "OWNER_RECEIPT_RECORDED",
        actor.actorRef,
        receipt.outcome,
      ),
    }),
  );
}
