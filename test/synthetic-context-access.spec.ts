import assert from "node:assert/strict";
import test from "node:test";
import {
  SyntheticContextAccess,
  type SyntheticContextAuthorization,
  type SyntheticContextRequest,
  type SyntheticContextSource,
} from "../src/modules/context/application/synthetic-context-access.js";

const request: SyntheticContextRequest = {
  contractVersion: "1.0",
  requestRef: "synthetic:context-request:1",
  purpose: "SYNTHETIC_CASE_REVIEW",
  sourceSystem: "synthetic-test",
  subjectRef: "synthetic:subject:1",
  sourceRef: "synthetic:source:1",
  expectedRevision: "synthetic:revision:1",
  requestedFields: ["subjectRef", "sourceRef", "revision"],
};

function access(options?: {
  authorized?: boolean;
  response?: unknown;
  failAuth?: boolean;
  failSource?: boolean;
}) {
  let sourceCalls = 0;
  const authorization: SyntheticContextAuthorization = {
    async authorize() {
      if (options?.failAuth) throw new Error("authorization detail");
      return options?.authorized ?? true;
    },
  };
  const source: SyntheticContextSource = {
    async read() {
      sourceCalls += 1;
      if (options?.failSource) throw new Error("source detail");
      return (
        options?.response ?? {
          status: "AVAILABLE",
          revision: request.expectedRevision,
          fields: {
            subjectRef: request.subjectRef,
            sourceRef: request.sourceRef,
            revision: request.expectedRevision,
          },
        }
      );
    },
  };
  const service = new SyntheticContextAccess(authorization, source);
  return {
    service,
    retrieve(input: unknown = request) {
      return service.retrieve(input, "synthetic:actor:reviewer-1");
    },
    calls: () => sourceCalls,
  };
}

test("context access returns only requested synthetic references and audit metadata", async () => {
  const fixture = access();
  const response = await fixture.retrieve();
  assert.equal(response.status, "AVAILABLE");
  assert.deepEqual(Object.keys(response.fields).sort(), [
    "revision",
    "sourceRef",
    "subjectRef",
  ]);
  assert.equal(response.audit.callerRef, "synthetic:actor:reviewer-1");
  assert.equal(response.audit.result, "AVAILABLE");
  assert.equal(JSON.stringify(response).includes("messageBody"), false);
});

test("authorization denial and authorization failure fail closed without source access", async () => {
  for (const options of [{ authorized: false }, { failAuth: true }]) {
    const fixture = access(options);
    assert.equal((await fixture.retrieve()).status, "DENIED");
    assert.equal(fixture.calls(), 0);
  }
});

test("invalid, overbroad, duplicate, or unknown-version requests are rejected before access", async () => {
  const fixture = access();
  await assert.rejects(
    fixture.retrieve({ ...request, reportBody: "synthetic body" }),
  );
  await assert.rejects(
    fixture.retrieve({ ...request, contractVersion: "2.0" }),
  );
  await assert.rejects(
    fixture.retrieve({ ...request, requestedFields: ["reportBody"] }),
  );
  await assert.rejects(
    fixture.retrieve({
      ...request,
      requestedFields: ["revision", "revision"],
    }),
  );
  assert.equal(fixture.calls(), 0);
});

test("stale, incomplete, unsupported, and unavailable sources stay distinct and sanitized", async () => {
  const stale = access({
    response: {
      status: "AVAILABLE",
      revision: "synthetic:revision:older",
      fields: { subjectRef: request.subjectRef },
    },
  });
  assert.equal((await stale.retrieve()).status, "STALE");

  const incomplete = access({
    response: {
      status: "AVAILABLE",
      revision: request.expectedRevision,
      fields: { subjectRef: request.subjectRef },
    },
  });
  assert.equal((await incomplete.retrieve()).status, "INCOMPLETE");

  assert.equal(
    (await access({ response: { status: "UNSUPPORTED" } }).retrieve(request))
      .status,
    "UNSUPPORTED",
  );
  const unavailable = await access({ failSource: true }).retrieve(request);
  assert.equal(unavailable.status, "UNAVAILABLE");
  assert.equal(JSON.stringify(unavailable).includes("source detail"), false);
});

test("source references and field revisions must bind to the requested entity", async () => {
  const mismatchedSubject = access({
    response: {
      status: "AVAILABLE",
      revision: request.expectedRevision,
      fields: {
        subjectRef: "synthetic:subject:other",
        sourceRef: request.sourceRef,
        revision: request.expectedRevision,
      },
    },
  });
  assert.equal((await mismatchedSubject.retrieve()).status, "STALE");

  const mismatchedSource = access({
    response: {
      status: "AVAILABLE",
      revision: request.expectedRevision,
      fields: {
        subjectRef: request.subjectRef,
        sourceRef: "synthetic:source:other",
        revision: request.expectedRevision,
      },
    },
  });
  assert.equal((await mismatchedSource.retrieve()).status, "STALE");
});

test("source responses with extra fields or direct content are sanitized as unavailable", async () => {
  const fixture = access({
    response: {
      status: "AVAILABLE",
      revision: request.expectedRevision,
      fields: {
        subjectRef: request.subjectRef,
        messageBody: "synthetic content",
      },
    },
  });
  const response = await fixture.retrieve();
  assert.equal(response.status, "UNAVAILABLE");
  assert.equal(JSON.stringify(response).includes("synthetic content"), false);
});
