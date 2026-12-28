// Puts the file LICENSE into the app, which shows it without internet.
import { readFileSync, writeFileSync } from "node:fs";

const text = readFileSync(new URL("../LICENSE", import.meta.url), "utf8");
writeFileSync(new URL("../src/catalog/license.json", import.meta.url), `${JSON.stringify(text)}\n`);
