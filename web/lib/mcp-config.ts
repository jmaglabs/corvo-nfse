/** MCP endpoint agents connect to: this installation's API, unless NEXT_PUBLIC_MCP_URL overrides it. */
export const mcpServerUrl = (apiOrigin: string) => process.env.NEXT_PUBLIC_MCP_URL || `${apiOrigin}/mcp`;
