import base from "./playwright.config";

const regressionsConfig = {
  ...base,
  testMatch: "regressions.spec.ts",
};

export default regressionsConfig;
