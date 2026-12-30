FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33 AS install
ARG VERSION
RUN test -n "$VERSION" || { echo "pass --build-arg VERSION=<a released @redmine-ts/mcp version>" >&2; exit 1; } \
  && npm install --global --prefix /opt/redmine-mcp --omit=dev --no-audit --no-fund "@redmine-ts/mcp@$VERSION"

FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33
ARG VERSION
LABEL org.opencontainers.image.title="redmine-mcp" \
  org.opencontainers.image.description="MCP server for Redmine, @redmine-ts/mcp" \
  org.opencontainers.image.source="https://github.com/moddi3/redmine-ts" \
  org.opencontainers.image.licenses="MIT" \
  org.opencontainers.image.version="$VERSION" \
  io.modelcontextprotocol.server.name="io.github.moddi3/redmine-ts"
COPY --from=install /opt/redmine-mcp /opt/redmine-mcp
ENV NODE_ENV=production
USER node
EXPOSE 3737
ENTRYPOINT ["/opt/redmine-mcp/bin/redmine-mcp"]
CMD ["--http", "--host", "0.0.0.0"]
