import assert from "node:assert/strict";
import test from "node:test";
import { Client } from "pg";
import { assertDisposableDatabaseUrl } from "../scripts/assert-disposable-database.js";

const safeUrl =
  "postgresql://moderation_app:placeholder@localhost:54329/moderation_m07_validation";

test("database smokes validate the effective node-postgres target", () => {
  const acceptedUrl = `${safeUrl}?schema=public`;
  const acceptedTarget = new Client({ connectionString: acceptedUrl });
  assert.equal(acceptedTarget.host, "localhost");
  assert.equal(acceptedTarget.port, 54329);
  assert.equal(acceptedTarget.user, "moderation_app");
  assert.equal(acceptedTarget.database, "moderation_m07_validation");
  assert.equal(assertDisposableDatabaseUrl(acceptedUrl), acceptedUrl);

  const uniquelySuffixedUrl = safeUrl.replace(
    "moderation_m07_validation",
    "moderation_m9_validation_20261216_ab12cd34",
  );
  assert.equal(
    assertDisposableDatabaseUrl(uniquelySuffixedUrl),
    uniquelySuffixedUrl,
  );

  const overriddenTarget = new Client({
    connectionString: `${safeUrl}?host=remote.example.com`,
  });
  assert.equal(overriddenTarget.host, "remote.example.com");
  assert.throws(
    () => assertDisposableDatabaseUrl(`${safeUrl}?host=remote.example.com`),
    /explicit local moderation_app target/i,
  );
});

test("database smokes reject nonlocal, wrong-role, or development targets", () => {
  for (const rejectedUrl of [
    "postgresql://moderation_app:x@db.example.com:5432/moderation_m07_validation",
    "postgresql://moderation_app:x@localhost:5432/moderation_dev",
    "postgresql://admin:x@localhost:5432/moderation_m07_validation",
  ]) {
    assert.throws(
      () => assertDisposableDatabaseUrl(rejectedUrl),
      /explicit local moderation_app target/i,
    );
  }
});

test("database smokes reject URL target overrides and unsupported connection options", () => {
  for (const query of [
    "host=remote.example.com",
    "hostaddr=203.0.113.8",
    "port=5432",
    "user=postgres",
    "password=privileged-placeholder",
    "db=moderation_dev",
    "database=moderation_dev",
    "service=production",
    "servicefile=%2Ftmp%2Fpg_service.conf",
    "options=-c%20search_path=other_schema",
    "replication=database",
    "sslmode=no-verify",
    "schema=private",
    "schema=public&schema=other",
  ]) {
    assert.throws(
      () => assertDisposableDatabaseUrl(`${safeUrl}?${query}`),
      /explicit local moderation_app target/i,
      `must reject unsafe or unsupported query ${query.split("=")[0]}`,
    );
  }
  assert.throws(
    () =>
      assertDisposableDatabaseUrl(
        "postgresql://moderation_app:placeholder@localhost/moderation_m07_validation",
      ),
    /explicit local moderation_app target/i,
    "must require an explicit local endpoint port",
  );
  assert.throws(
    () =>
      assertDisposableDatabaseUrl(
        `${safeUrl}#postgresql://otherhost/otherdatabase`,
      ),
    /explicit local moderation_app target/i,
    "must reject fragments that a URL parser may discard",
  );
});

test("database smokes reject PGOPTIONS that can change startup role or schema", () => {
  const previous = process.env.PGOPTIONS;
  process.env.PGOPTIONS = "-c search_path=other_schema";
  try {
    assert.throws(
      () => assertDisposableDatabaseUrl(safeUrl),
      /explicit local moderation_app target/i,
    );
  } finally {
    if (previous === undefined) delete process.env.PGOPTIONS;
    else process.env.PGOPTIONS = previous;
  }
});

test("database smokes fail closed in production without echoing a URL", () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    assert.throws(
      () => assertDisposableDatabaseUrl(safeUrl),
      /disabled in production/,
    );
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});
