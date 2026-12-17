# The image of a released version: it installs @redmine-ts/mcp@$VERSION from npm.
# docker build --build-arg VERSION=0.10.0 -t redmine-mcp packages/mcp

FROM node:26-alpine@sha256:df75aada7d777a1df91caffb68473c444bd6c9704280d878e6d66b4f638a58d3 AS install
ARG VERSION
RUN test -n "$VERSION" || { echo "pass --build-arg VERSION=<a released @redmine-ts/mcp version>" >&2; exit 1; } \
  && npm install --global --prefix /opt/redmine-mcp --omit=dev --no-audit --no-fund "@redmine-ts/mcp@$VERSION"

FROM node:26-alpine@sha256:df75aada7d777a1df91caffb68473c444bd6c9704280d878e6d66b4f638a58d3
ARG VERSION
LABEL org.opencontainers.image.title="redmine-mcp" \
  org.opencontainers.image.description="MCP server for Redmine, @redmine-ts/mcp" \
  org.opencontainers.image.source="https://github.com/moddi3/redmine-ts" \
  org.opencontainers.image.licenses="MIT" \
  org.opencontainers.image.version="$VERSION"
COPY --from=install /opt/redmine-mcp /opt/redmine-mcp
ENV NODE_ENV=production
USER node
EXPOSE 3737
ENTRYPOINT ["/opt/redmine-mcp/bin/redmine-mcp"]
CMD ["--http", "--host", "0.0.0.0"]
