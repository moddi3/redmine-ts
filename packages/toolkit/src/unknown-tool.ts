const BRAND = Symbol.for("@redmine-ts/toolkit/UnknownToolError");

export class UnknownToolError extends TypeError {
  override readonly name = "UnknownToolError";
  readonly tool: string;

  constructor(tool: string) {
    super(`Unknown tool: ${tool}`);
    this.tool = tool;
    Object.defineProperty(this, BRAND, { value: true });
  }

  /** Works across copies of this package, where `instanceof` fails. */
  static is(error: unknown): error is UnknownToolError {
    return typeof error === "object" && error !== null && BRAND in error;
  }
}
