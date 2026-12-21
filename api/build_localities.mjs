import { writeFileSync } from "node:fs";
import { localities } from "./worker/src/localities.js";

writeFileSync(new URL("v1/localities.json", import.meta.url), JSON.stringify(localities, null, 2) + "\n");
