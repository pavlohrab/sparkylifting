/** Assisted exercises: the weight is help. The catalog marks them only by id. */
export const isHelp = (catalogId: string | null): boolean => !!catalogId?.includes("assisted-");
