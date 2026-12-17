import type {
  createRedmineMcpHandler,
  createRedmineMcpServer,
  Observation,
  RedmineMcpHandlerOptions,
  RedmineMcpOptions,
} from "../../src/index.ts";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const equal = <A, B>(proof: Equal<A, B>) => proof;

export function signatures() {
  equal<Parameters<typeof createRedmineMcpServer>[1], RedmineMcpOptions | undefined>(true);
  equal<RedmineMcpOptions["observe"], ((observation: Observation) => void) | undefined>(true);
  equal<Parameters<typeof createRedmineMcpHandler>[0], RedmineMcpHandlerOptions>(true);
}
