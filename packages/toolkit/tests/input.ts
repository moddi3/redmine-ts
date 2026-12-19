import type { AddressInfo } from "node:net";

export function asInput<T>(value: unknown): T {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- tests pass inputs the types refuse
  return value as T;
}

export function portOf(server: { address(): AddressInfo | string | null }): number {
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("the server is not listening on a TCP port");
  }
  return address.port;
}
