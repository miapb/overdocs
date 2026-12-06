# Builds the hub once and serves it as static files. Repos on GitHub, GitLab or Azure DevOps are read while
# building, so pass a read-only token for private ones as a build secret (github_token, gitlab_token or
# azure_devops_token):
#   docker build --secret id=github_token,env=GITHUB_TOKEN -t my-docs .
FROM node:24-alpine AS build
WORKDIR /hub
COPY package*.json ./
RUN npm ci
COPY . .
RUN --mount=type=secret,id=github_token,required=false \
    --mount=type=secret,id=gitlab_token,required=false \
    --mount=type=secret,id=azure_devops_token,required=false \
    GITHUB_TOKEN="$(cat /run/secrets/github_token 2>/dev/null)" \
    GITLAB_TOKEN="$(cat /run/secrets/gitlab_token 2>/dev/null)" \
    AZURE_DEVOPS_TOKEN="$(cat /run/secrets/azure_devops_token 2>/dev/null)" \
    sh -c 'npx overdocs check && npx overdocs build'

FROM nginx:1-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /hub/dist /usr/share/nginx/html
