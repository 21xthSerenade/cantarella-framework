# Releasing

Cantarella is published to npm as `cantarella-framework`. Users install and update with:

```bash
npm install -g cantarella-framework
canta update core
```

## Automated publishing from GitHub

Pushing a version tag (for example `v0.7.0`) runs `.github/workflows/publish-npm.yml`, which installs dependencies, runs the tests, and publishes to npm with provenance.

One-time setup by the package owner:

1. Create an npm access token with publish permission for `cantarella-framework`.
2. Add it to the GitHub repository as the `NPM_TOKEN` Actions secret.

After that, a release is: bump the version, update `CHANGELOG.md`, commit, tag `v<version>`, and push the tag.

Generate the GitHub release body from the changelog so users can see what changed since the previous version:

```bash
npm run release:notes -- 0.10.0
```

Paste the output into the GitHub release description. A plain push to `master` does not publish; only version tags do, so work in progress never reaches npm users by accident.

## Manual publishing

```bash
npm login
npm publish --access public
```

Each publish needs a new version number; npm does not allow overwriting a published version.
