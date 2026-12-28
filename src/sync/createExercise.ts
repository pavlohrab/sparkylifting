import { File } from "expo-file-system";
import { cacheDirectory, copyAsync } from "expo-file-system/legacy";

import { OUR_SOURCE, type ServerExercise } from "../core/match";
import { request, type Server } from "./http";
import { type LiftingExercisePayload, toServerExercise } from "./serverTypes";

/** A picture takes longer than the 30 seconds of the other requests. */
const UPLOAD_TIMEOUT_MS = 60_000;

/** In a release APK a bundled picture has only a name, and a form can't send that. */
async function fileOf(animationUri: string, id: string): Promise<File> {
  if (animationUri.startsWith("file://")) return new File(animationUri);
  const copy = `${cacheDirectory}upload-${id}.webp`;
  await copyAsync({ from: animationUri, to: copy });
  return new File(copy);
}

// From SparkyFitness v1.14.1 (cb7c3f260), SparkyFitnessMobile/src/lifting/api/createExercise.ts
// Copyright and license: see LICENSE. Changes: our `request`, an animation can be missing or have
// no file address, never shared, and an answer without an id is an error.
export async function createExercise(
  payload: LiftingExercisePayload,
  animationUri: string | null,
  /** The saved one when left out. */
  server?: Server,
): Promise<ServerExercise> {
  const form = new FormData();
  // The text field goes first: multer reads fields in the order they arrive.
  form.append(
    "exerciseData",
    JSON.stringify({
      ...payload,
      source: OUR_SOURCE,
      is_custom: true,
      shared_with_public: false,
    }),
  );
  if (animationUri !== null) form.append("images", await fileOf(animationUri, payload.source_id));

  const row = await request<{ id?: unknown } | null | undefined>("/api/exercises/", {
    method: "POST",
    body: form,
    timeoutMs: UPLOAD_TIMEOUT_MS,
    server,
  });
  if (typeof row?.id !== "string") throw new Error("The new exercise has no id");
  return toServerExercise(row);
}
