import { createRedmineMcpHandler } from "@redmine-ts/mcp";
import { grantStore } from "./grant-store.ts";
import type { GrantKey } from "./grant-store.ts";
import { uploadLinkStore } from "./upload-link-store.ts";
import type { UploadLink } from "./upload-link-store.ts";

export { GrantKey } from "./grant-store.ts";
export { UploadLink } from "./upload-link-store.ts";

interface Env {
  AUTH_SECRET: string;
  CLIENT_ID: string;
  CLIENT_SECRET: string;
  GRANTS: DurableObjectNamespace<GrantKey>;
  UPLOAD_LINKS: DurableObjectNamespace<UploadLink>;
}

let handler: ((request: Request) => Promise<Response>) | undefined;

export default {
  fetch(request: Request, env: Env) {
    handler ??= createRedmineMcpHandler({
      baseUrl: "https://tracker.example.com",
      publicUrl: "https://mcp.example.com/mcp",
      access: "no-delete",
      oauth: {
        secret: env.AUTH_SECRET,
        redmineApp: { clientId: env.CLIENT_ID, clientSecret: env.CLIENT_SECRET },
        fetchClientMetadata: (input, init) => fetch(input, init),
        store: grantStore(env.GRANTS),
      },
      uploadLinks: { store: uploadLinkStore(env.UPLOAD_LINKS) },
    });
    return handler(request);
  },
};
