import { DurableObject } from "cloudflare:workers";
import type { UploadLinkStore } from "@redmine-ts/mcp";

/** One object per link: its storage calls do not interleave, so get-then-delete is atomic. */
export class UploadLink extends DurableObject {
  async put(record: string, ttlSeconds: number): Promise<void> {
    const until = Date.now() + ttlSeconds * 1000;
    await this.ctx.storage.put({ record, until });
    await this.ctx.storage.setAlarm(until);
  }
  async take(): Promise<string | undefined> {
    const record = await this.ctx.storage.get<string>("record");
    const until = await this.ctx.storage.get<number>("until");
    await this.ctx.storage.deleteAll();
    return until !== undefined && until > Date.now() ? record : undefined;
  }
  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

export function uploadLinkStore(links: DurableObjectNamespace<UploadLink>): UploadLinkStore {
  return {
    put: (key, record, ttlSeconds) => links.get(links.idFromName(key)).put(record, ttlSeconds),
    take: (key) => links.get(links.idFromName(key)).take(),
  };
}
