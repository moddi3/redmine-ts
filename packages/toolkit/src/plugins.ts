/** The Redmine plugins the tools have typed support for. See https://github.com/moddi3/redmine-ts/blob/main/docs/mcp/plugins.md. */
export const PLUGINS = ["checklists"] as const;

export type Plugin = (typeof PLUGINS)[number];

function isPlugin(name: string): name is Plugin {
  return PLUGINS.some((plugin) => plugin === name);
}

export function checkPlugins(plugins: ReadonlyArray<string> | undefined): void {
  const unknown = plugins?.find((name) => !isPlugin(name));
  if (unknown !== undefined) {
    throw new TypeError(`plugins names "${unknown}"; the plugins are ${PLUGINS.join(", ")}`);
  }
}
