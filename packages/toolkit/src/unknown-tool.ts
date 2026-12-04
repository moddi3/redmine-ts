const BRAND = Symbol.for("@redmine-ts/toolkit/UnknownToolError");

/** What `call` throws for a name that is not a tool of this package. */
export class UnknownToolError extends TypeError {
  override readonly name = "UnknownToolError";
  readonly tool: string;

  constructor(tool: string) {
    super(`Unknown tool: ${tool}`);
    this.tool = tool;
    Object.defineProperty(this, BRAND, { value: true });
  }

  /** Recognises the error from any copy of this package, as `instanceof` cannot. */
  static is(error: unknown): error is UnknownToolError {
    return typeof error === "object" && error !== null && BRAND in error;
  }
}
