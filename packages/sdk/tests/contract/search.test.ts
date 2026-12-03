import { expect, it } from "vite-plus/test";
import { clientFor, describeServers } from "./helpers.ts";

describeServers("search", (server) => {
  const admin = clientFor(server);

  it("a query with no usable tokens returns no results and total_count 0, where Redmine sends null", async () => {
    const raw = await fetch(new URL("search.json?q=a", `${server.baseUrl}/`), {
      headers: { "X-Redmine-API-Key": server.adminKey },
    });
    expect(await raw.json()).toMatchObject({ results: [], total_count: null });

    const page = await admin.search.list({ q: "a" }).page();

    expect(page).toMatchObject({ items: [], total_count: 0 });
  });
});
