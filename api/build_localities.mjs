import { discoveryContract } from "./worker/src/discovery-contract.js";
import { spots } from "./worker/src/spots.js";
import { writeFileSync } from "node:fs";
import { localities } from "./worker/src/localities.js";

writeFileSync(new URL("v1/localities.json", import.meta.url), JSON.stringify(localities, null, 2) + "\n");
writeFileSync(new URL("v1/spots.json", import.meta.url), JSON.stringify({results: spots}, null, 2) + "\n");
writeFileSync(new URL("v1/openapi.json", import.meta.url), JSON.stringify(discoveryContract, null, 2) + "\n");
