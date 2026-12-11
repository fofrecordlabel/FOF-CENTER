import { runCycle } from "../lib/ops/engine";

runCycle()
  .then((result) => {
    console.log(JSON.stringify(result));
  })
  .catch((error) => {
    console.error(error instanceof Error ? error.message : "The operations cycle did not finish.");
    process.exit(1);
  });
