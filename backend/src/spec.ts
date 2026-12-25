import swagger from "swagger-ui-express";
import type { Express } from "express";

const routes: Record<string, string> = {
  health: "Database health",
  "users/me": "Current signer",
  contracts: "Public ABI and deployment addresses",
  escrows: "Latest agreements, 25 per page",
  "escrows/{id}": "Authoritative on-chain agreement",
  "escrows/{id}/history": "Indexed events in ledger order",
  "network/nodes": "Node health",
  "network/validators": "QBFT membership",
  "network/blocks": "Recent blocks",
  "network/transactions/{hash}": "Transaction and receipt",
  "network/stats": "Ledger and index height",
};
export function docs(app: Express) {
  const paths: Record<string, object> = {};
  for (const [path, summary] of Object.entries(routes)) {
    const parameters = Array.from(path.matchAll(/\{(\w+)\}/g), (m) => ({
      in: "path",
      name: m[1],
      required: true,
      schema: { type: "string" },
    }));
    const query =
      path === "escrows"
        ? ["page"]
        : path === "network/blocks"
          ? ["end", "limit"]
          : [];
    paths["/" + path] = {
      get: {
        summary,
        parameters: [
          ...parameters,
          ...query.map((name) => ({
            in: "query",
            name,
            schema: { type: "integer" },
          })),
        ],
        security: path === "users/me" ? [{ bearer: [] }] : [],
        responses: { "200": { description: "Success" } },
      },
    };
  }
  for (const [action, fields] of Object.entries({
    nonce: ["address"],
    verify: ["id", "signature"],
    logout: [],
  })) {
    paths["/auth/" + action] = {
      post: {
        security: fields.length ? [] : [{ bearer: [] }],
        requestBody: fields.length
          ? {
              required: true,
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: fields,
                    properties: Object.fromEntries(
                      fields.map((k) => [k, { type: "string" }]),
                    ),
                  },
                },
              },
            }
          : undefined,
        responses: {
          [fields.length ? "200" : "204"]: { description: "Success" },
          "401": { description: "Unauthorized" },
        },
      },
    };
  }
  const evidencePath = "/escrows/{id}/evidence";
  const parameter = (name: string) => ({
    name,
    in: "path",
    required: true,
    schema: { type: "string" },
  });
  const read = {
    security: [{ bearer: [] }],
    parameters: [parameter("id")],
    responses: { "200": { description: "Participant evidence" } },
  };
  paths[evidencePath] = {
    get: read,
    post: {
      ...read,
      requestBody: {
        required: true,
        content: Object.fromEntries(
          ["text/plain", "application/pdf", "image/png"].map((m) => [
            m,
            { schema: { type: "string", format: "binary" } },
          ]),
        ),
      },
      responses: {
        "201": { description: "Encrypted evidence stored" },
        "409": { description: "Missing or duplicate commitment" },
      },
    },
  };
  paths[evidencePath + "/{file}"] = {
    get: { ...read, parameters: [parameter("id"), parameter("file")] },
  };
  const spec = {
    openapi: "3.0.3",
    info: { title: "TrustLock", version: "0.1.0" },
    servers: [{ url: "/api" }],
    components: {
      securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
    },
    paths,
  };
  app.get("/api/openapi.json", (_, res) => res.json(spec));
  app.use("/api/docs", swagger.serve, swagger.setup(spec));
}
