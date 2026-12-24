import { createHmac } from "node:crypto";
import { z } from "zod";
import { sourceSystemIdSchema } from "../../src/modules/domain-contracts/domain/contracts.js";

// Fixture generation only. This is not an identity resolver or production key scheme.
export function syntheticFixturePseudonym(
  source: string,
  fixture: string,
  key: Buffer,
): string {
  sourceSystemIdSchema.parse(source);
  z.string()
    .regex(/^synthetic:identity-fixture:[a-z0-9][a-z0-9-]{0,63}$/)
    .parse(fixture);
  if (key.length < 32) throw new Error("Synthetic fixture key is too short");
  const digest = createHmac("sha256", key)
    .update(JSON.stringify([source, fixture]))
    .digest("hex");
  return `opaque:${source}:${digest}`;
}
