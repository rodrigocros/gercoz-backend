import { defineRailway, github, project, service } from "railway/iac";

export default defineRailway(() => {
  const gercozApi = service("gercoz-api", {
    source: github("rodrigocros/gercoz-backend", { branch: "main" }),
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    healthcheck: "/health",
    healthcheckTimeout: 300,
    replicas: { "ams": 1 },
    deploy: { restartPolicyMaxRetries: 5 },
    domains: [{ domain: "api.my-buh.com", port: 3001 }],
  });

  return project("gercoz", {
    variables: { managed: false },
    resources: [gercozApi],
  });
});
