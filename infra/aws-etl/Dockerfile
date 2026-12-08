# The ETL image for stages 1 to 4 of the ingestion engine.
#
# There is no dependency install step here, and that is not an oversight:
# engine/download, engine/harmonise and engine/catalogue import only node:
# builtins and two files from shared/. So the image carries no node_modules,
# cannot drift from package-lock.json, and has nothing in it to audit beyond
# Node itself and the AWS CLI.
FROM node:22.8.0-bookworm-slim

# AWS CLI v2, for copying the artifact up. Debian ships v1 under the same
# package name, so take the official installer instead.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl unzip \
 && curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o /tmp/awscli.zip \
 && unzip -q /tmp/awscli.zip -d /tmp \
 && /tmp/aws/install \
 && rm -rf /tmp/awscli.zip /tmp/aws \
 && apt-get purge -y --auto-remove unzip \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /opt/amrnet

# package.json comes along for its "type": "module" — without it Node reads
# the engine's ESM as CommonJS and every import fails.
COPY package.json ./package.json
COPY shared ./shared
COPY engine ./engine
COPY scripts/etl-run.js ./scripts/etl-run.js
COPY infra/aws-etl/entrypoint.sh /usr/local/bin/etl
RUN chmod +x /usr/local/bin/etl

USER node
ENTRYPOINT ["/usr/local/bin/etl"]
