# syntax=docker/dockerfile:1

# Redmine with RedmineUP Checklists Light and issue_templates, for testing plugin REST behaviour.
#
# NEVER PUSH OR PUBLISH THIS IMAGE. RedmineUP releases the Ruby code of Checklists under the GPL, but
# its stylesheets and JavaScript under the RedmineUP Proprietary Use License, which forbids
# redistributing them in any form (plugins/redmine_checklists/doc/LICENSE). Build and run it locally only.
# docker/plugins/compose.yaml names it redmine-ts-plugins-local, and no workflow builds or pushes it.

ARG REDMINE_VERSION
FROM redmine:${REDMINE_VERSION}

LABEL org.opencontainers.image.description="Local test fixture with proprietary RedmineUP assets. Never push or publish."

# Checklists Light 4.1.0 (tag v4.1.0) from the public mirror at github.com/jirutka/redmine_checklists.
ADD --checksum=sha256:e81954a97b7c32ce9a9fd01f7214b5484dba691b8694dbffbf99b9f973b86b92 \
  https://github.com/jirutka/redmine_checklists/archive/907190a8453677546288f3534c5ef81801169b50.tar.gz \
  /tmp/redmine_checklists.tar.gz
# issue_templates 1.2.3 (tag v1.2.3).
ADD --checksum=sha256:04673b53eeb096025408298f34de264c5b97c686105c89206760afb8a23357bc \
  https://github.com/agileware-jp/redmine_issue_templates/archive/af6e84013bc095a05739070ccfb932158204b1c1.tar.gz \
  /tmp/redmine_issue_templates.tar.gz

# Checklists' Gemfile asks for any redmineup, so the build pins the version it was tested with.
# Redmine's Gemfile picks database gems from config/database.yml, which the entrypoint writes on start
# with the sqlite3 adapter. Installing against the same adapter keeps the entrypoint's
# `bundle check` passing, so the container starts without reaching rubygems.org.
RUN set -eux; \
  for plugin in redmine_checklists redmine_issue_templates; do \
    mkdir "plugins/$plugin"; \
    tar -xzf "/tmp/$plugin.tar.gz" -C "plugins/$plugin" --strip-components=1; \
    rm "/tmp/$plugin.tar.gz"; \
  done; \
  echo "gem 'redmineup', '1.1.19'" > plugins/redmine_checklists/Gemfile; \
  printf '%s:\n  adapter: sqlite3\n' "$RAILS_ENV" > config/database.yml; \
  bundle install; \
  rm config/database.yml

# The image's entrypoint runs the plugins' migrations on start when this is set.
ENV REDMINE_PLUGINS_MIGRATE=1
