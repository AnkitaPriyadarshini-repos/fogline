import { defineFunction } from "@aws-amplify/backend";

export const riskEvaluator = defineFunction({
  name: "risk-evaluator",
  entry: "./handler.ts",
  timeoutSeconds: 30,
  memoryMB: 256,
});
