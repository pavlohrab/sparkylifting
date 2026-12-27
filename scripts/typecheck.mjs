/**
 * `tsc` with one rule of its own for `src/sparkyfitness/`. Its files are copies that stay as
 * they are, and SparkyFitness writes them without `exactOptionalPropertyTypes`.
 */
import ts from "typescript";

const COPIES = "/src/sparkyfitness/";

/** The errors of the whole project with these options on top of tsconfig.json. */
function errors(options) {
  const host = {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
      throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
    },
  };
  const config = ts.getParsedCommandLineOfConfigFile("tsconfig.json", options, host);
  const program = ts.createProgram(config.fileNames, config.options);
  return [...config.errors, ...ts.getPreEmitDiagnostics(program)];
}

const isCopy = (diagnostic) => diagnostic.file?.fileName.includes(COPIES) ?? false;

const found = [
  ...errors({}).filter((diagnostic) => !isCopy(diagnostic)),
  ...errors({ exactOptionalPropertyTypes: false }).filter(isCopy),
];
if (found.length > 0) {
  const host = {
    getCurrentDirectory: () => process.cwd(),
    getCanonicalFileName: (name) => name,
    getNewLine: () => "\n",
  };
  process.stdout.write(ts.formatDiagnostics(found, host));
  process.exitCode = 1;
}
