# The image of a released version: it installs @redmine-ts/mcp@$VERSION from npm.
# docker build --build-arg VERSION=0.10.0 -t redmine-mcp packages/mcp

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS install
ARG VERSION
RUN test -n "$VERSION" || { echo "pass --build-arg VERSION=<a released @redmine-ts/mcp version>" >&2; exit 1; } \
  && npm install --global --prefix /opt/redmine-mcp --omit=dev --no-audit --no-fund "@redmine-ts/mcp@$VERSION"

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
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
