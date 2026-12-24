import { Client } from "pg";

/** Refuses database smokes against shared development or any remote database. */
export function assertDisposableDatabaseUrl(value: string | undefined): string {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Database smoke is disabled in production");
  }
  if (!value) throw new Error("DATABASE_URL is required for database smoke");
  let url: URL;
  let driver: Client;
  try {
    url = new URL(value);
    // Use node-postgres' own parser so the safety decision reflects the
    // effective host, port, database, and user PrismaPg will connect with.
    driver = new Client({ connectionString: value });
  } catch {
    throw new Error("Database smoke requires a valid local database URL");
  }

  const localHost = ["localhost", "127.0.0.1", "::1"].includes(driver.host);
  const database = driver.database ?? "";
  const queryEntries = [...url.searchParams.entries()];
  const schemaEntries = queryEntries.filter(([key]) => key === "schema");
  const queryIsSafe =
    queryEntries.length === schemaEntries.length &&
    schemaEntries.length <= 1 &&
    schemaEntries.every(([, schema]) => schema === "public");
  const hasStartupOptions = Boolean(process.env.PGOPTIONS?.trim());

  if (
    url.protocol !== "postgresql:" ||
    url.hash !== "" ||
    !localHost ||
    !url.port ||
    driver.port !== Number(url.port) ||
    driver.user !== "moderation_app" ||
    !/^moderation_[a-z0-9_]*(?:validation|smoke|test)(?:_[a-z0-9]+)*$/i.test(
      database,
    ) ||
    !queryIsSafe ||
    hasStartupOptions
  ) {
    throw new Error(
      "Database smoke only accepts an explicit local moderation_app target in a dedicated moderation_*_validation, _smoke, or _test database with public schema settings",
    );
  }
  return value;
}
