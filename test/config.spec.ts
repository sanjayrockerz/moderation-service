import assert from "node:assert/strict";
import test from "node:test";
import { validateEnvironment } from "../src/config/environment.js";

const databaseUrl =
  "postgresql://moderation_app:placeholder@127.0.0.1:54329/moderation_dev?schema=public";

test("validates defaults and a PostgreSQL URL", () => {
  const result = validateEnvironment({ DATABASE_URL: databaseUrl });
  assert.equal(result.NODE_ENV, "development");
  assert.equal(result.APP_HOST, "127.0.0.1");
  assert.equal(result.APP_PORT, 3000);
  assert.equal(result.SYNTHETIC_CASES_ENABLED, false);
  assert.equal(
    validateEnvironment({
      DATABASE_URL: databaseUrl,
      LOCAL_SYNTHETIC_ADMIN_TOKEN: "",
      LOCAL_SYNTHETIC_REVIEWER_TOKEN: "",
      LOCAL_SYNTHETIC_OBSERVER_TOKEN: "",
    }).LOCAL_SYNTHETIC_ADMIN_TOKEN,
    undefined,
  );
});

test("rejects an invalid port without echoing environment values", () => {
  assert.throws(
    () =>
      validateEnvironment({
        DATABASE_URL: databaseUrl,
        APP_PORT: "70000",
        API_TOKEN: "do-not-leak",
      }),
    (error: unknown) =>
      error instanceof Error &&
      error.message.includes("APP_PORT") &&
      !error.message.includes("do-not-leak"),
  );
});

test("rejects non-PostgreSQL URLs", () => {
  assert.throws(
    () => validateEnvironment({ DATABASE_URL: "mysql://localhost/db" }),
    /postgresql protocol/,
  );
});

test("rejects enabling synthetic cases in production", () => {
  assert.throws(
    () =>
      validateEnvironment({
        DATABASE_URL: databaseUrl,
        NODE_ENV: "production",
        SYNTHETIC_CASES_ENABLED: "true",
      }),
    /cannot be enabled in production/,
  );
});

test("synthetic enforcement is disabled by default and cannot be enabled in production", () => {
  assert.equal(
    validateEnvironment({ DATABASE_URL: databaseUrl })
      .SYNTHETIC_ENFORCEMENT_ENABLED,
    false,
  );
  assert.throws(
    () =>
      validateEnvironment({
        DATABASE_URL: databaseUrl,
        NODE_ENV: "production",
        SYNTHETIC_ENFORCEMENT_ENABLED: "true",
      }),
    /cannot be enabled in production/,
  );
});

test("retention and legal-hold configuration cannot be enabled without approved rules", () => {
  assert.throws(
    () =>
      validateEnvironment({
        DATABASE_URL: databaseUrl,
        SYNTHETIC_RETENTION_ENABLED: "true",
      }),
    /remain disabled pending approved rules/,
  );
  assert.throws(
    () =>
      validateEnvironment({
        DATABASE_URL: databaseUrl,
        SYNTHETIC_LEGAL_HOLD_ENABLED: "true",
      }),
    /remain disabled pending approved rules/,
  );
});

test("local synthetic credentials are rejected in production", () => {
  assert.throws(
    () =>
      validateEnvironment({
        DATABASE_URL: databaseUrl,
        NODE_ENV: "production",
        LOCAL_SYNTHETIC_ADMIN_TOKEN: "a".repeat(40),
      }),
    /cannot be enabled in production/,
  );
});

test("enabling synthetic APIs requires distinct local credentials and loopback bind", () => {
  assert.throws(
    () =>
      validateEnvironment({
        DATABASE_URL: databaseUrl,
        SYNTHETIC_CASES_ENABLED: "true",
        LOCAL_SYNTHETIC_ADMIN_TOKEN: "a".repeat(40),
        APP_HOST: "0.0.0.0",
      }),
    /loopback-only bind/,
  );
  assert.throws(
    () =>
      validateEnvironment({
        DATABASE_URL: databaseUrl,
        SYNTHETIC_CASES_ENABLED: "true",
        LOCAL_SYNTHETIC_ADMIN_TOKEN: "a".repeat(40),
        LOCAL_SYNTHETIC_REVIEWER_TOKEN: "a".repeat(40),
      }),
    /credentials must be distinct/,
  );
  assert.equal(
    validateEnvironment({
      DATABASE_URL: databaseUrl,
      SYNTHETIC_CASES_ENABLED: "true",
      LOCAL_SYNTHETIC_ADMIN_TOKEN: "a".repeat(40),
    }).SYNTHETIC_CASES_ENABLED,
    true,
  );
});
