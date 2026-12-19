import base from "./playwright.config";

const flowsConfig = {
  ...base,
  testMatch: "flows.spec.ts",
};

export default flowsConfig;
