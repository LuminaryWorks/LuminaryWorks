import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseDotEnv,
} from "../init-scenario-env.mjs";
import {
  hostedComposeBuildRefusal,
  probeUrls,
  publicBaseUrl,
  renderControlPlaneEnv,
} from "./remote-deploy.mjs";

const example = `# comment
CONTROL_PLANE_BIND_ADDR=127.0.0.1
CONTROL_PLANE_ADMIN_BIND_ADDR=127.0.0.1
IDENTITY_ENDPOINT=http://localhost:3001
IDENTITY_ADMIN_ENDPOINT=http://localhost:3002
AUTH_GATEWAY_PUBLIC_URL=http://localhost:3010
ENTITLEMENT_OIDC_ISSUER=http://identity:3001/oidc
CONTROL_CONSOLE_PUBLIC_URL=
CONTROL_CONSOLE_IDP_ISSUER=
CONTROL_CONSOLE_ENTITLEMENT_BASE_URL=
CONTROL_CONSOLE_AUTH_EXPERIENCE_URL=
ENTITLEMENT_CORS_ORIGINS=
CONTROL_PLANE_DB_ADMIN_PASSWORD=
IDENTITY_DB_PASSWORD=
ENTITLEMENT_DB_PASSWORD=
NOTIFICATION_DB_PASSWORD=
NOTIFICATION_SERVICE_KEY=
NOTIFICATION_SECRET_KEY=
ENTITLEMENT_SERVICE_API_KEY=
ENTITLEMENT_PARTNER_SECRET_PEPPER=
ENTITLEMENT_PARTNER_TOKEN_SECRET=
AI_VAULT_MASTER_KEY=
ENTITLEMENT_GIT_SHA=
POSTGRES_IMAGE=postgres:16-alpine
`;

test("publicBaseUrl accepts host or URL", () => {
  assert.equal(publicBaseUrl("192.168.64.3"), "http://192.168.64.3");
  assert.equal(publicBaseUrl("https://id.example.com/"), "https://id.example.com");
});

test("renderControlPlaneEnv fills LAN URLs and secrets once", () => {
  let n = 0;
  const text = renderControlPlaneEnv(example, {
    publicHost: "192.168.64.3",
    bindAddr: "0.0.0.0",
    generateSecret: () => `sec${n++}`,
    gitSha: "abc123",
  });
  const env = parseDotEnv(text);
  assert.equal(env.CONTROL_PLANE_BIND_ADDR, "0.0.0.0");
  assert.equal(env.IDENTITY_ENDPOINT, "http://192.168.64.3:3001");
  assert.equal(env.IDENTITY_ADMIN_ENDPOINT, "http://127.0.0.1:3002");
  assert.equal(env.AUTH_GATEWAY_PUBLIC_URL, "http://192.168.64.3:3010");
  assert.equal(env.ENTITLEMENT_OIDC_ISSUER, "http://192.168.64.3:3001/oidc");
  assert.equal(env.CONTROL_PLANE_DB_ADMIN_PASSWORD, "sec0");
  assert.equal(env.IDENTITY_DB_PASSWORD, "sec1");
  assert.equal(env.NOTIFICATION_DB_PASSWORD, "sec3");
  assert.equal(env.AI_VAULT_MASTER_KEY, "sec9");
  assert.equal(env.CONTROL_CONSOLE_PUBLIC_URL, "http://192.168.64.3:3050");
  assert.equal(env.ENTITLEMENT_GIT_SHA, "abc123");
  assert.equal(env.POSTGRES_IMAGE, "postgres:16-alpine");
  assert.match(text, /^# comment$/m);
});

test("renderControlPlaneEnv keeps existing secrets", () => {
  const first = renderControlPlaneEnv(example, {
    publicHost: "192.168.64.3",
    generateSecret: () => "keep-me",
  });
  const second = renderControlPlaneEnv(example, {
    publicHost: "10.0.0.8",
    existingText: first,
    generateSecret: () => "new-secret",
  });
  const env = parseDotEnv(second);
  assert.equal(env.IDENTITY_DB_PASSWORD, "keep-me");
  assert.equal(env.IDENTITY_ENDPOINT, "http://10.0.0.8:3001");
});

test("probeUrls expose control-plane contracts on the public host", () => {
  const urls = probeUrls("192.168.64.3");
  assert.equal(
    urls.find((item) => item.name === "identity-oidc-discovery").url,
    "http://192.168.64.3:3001/oidc/.well-known/openid-configuration",
  );
  assert.equal(urls.find((item) => item.name === "entitlement-ready").url, "http://192.168.64.3:3040/ready");
  assert.equal(urls.find((item) => item.name === "control-console-health").url, "http://192.168.64.3:3050/health");
});

test("hosted compose build is refused on GitHub Actions unless packing", () => {
  assert.equal(
    Boolean(
      hostedComposeBuildRefusal({ githubActions: true, pack: false, allowRemoteBuild: false }),
    ),
    true,
  );
  assert.equal(
    hostedComposeBuildRefusal({ githubActions: true, pack: true, allowRemoteBuild: false }),
    null,
  );
  assert.equal(
    hostedComposeBuildRefusal({ githubActions: false, pack: false, allowRemoteBuild: false }),
    null,
  );
});
