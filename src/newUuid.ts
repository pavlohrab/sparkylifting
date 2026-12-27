// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/utils/ids.ts
// Copyright and license: see LICENSE. Changes: the comment.
import * as Crypto from "expo-crypto";

/** A new RFC 4122 version 4 UUID. */
export function newUuid(): string {
  return Crypto.randomUUID();
}
