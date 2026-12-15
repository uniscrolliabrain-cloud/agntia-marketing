# AG8 — Installation handoff (candidate)

Source tested: 68dc1fa0cdcc5c0d8b3f34ec0007173bc98f019e.
CI: https://github.com/uniscrolliabrain-cloud/agntia-marketing/actions/runs/49113503400
Both verify and database succeeded, including pack:sdk, typecheck and npm test.
verify:pack is not part of that run.

## Reproducible private artifact
From a clean checkout of the exact approved source:
```sh
npm ci
npm run verify:pack
sha256sum dist/npm/agntia-contracts-0.1.0.tgz dist/npm/agntia-sdk-0.1.0.tgz
```
Do not publish. Transfer both tarballs through an approved private build channel.
The parent uses pnpm and must record both dependencies and the lockfile in its
campaign branch. Pin actual artifact digests, not just package version 0.1.0.
The existing package version is shared with older builds; SHA is mandatory.

## C8 boundary
The only candidate operation is marketing_segment_audience. Import
segmentAuthorizedSnapshot from @agntia/sdk and inject it into the parent's
createMarketingCapabilityPackage. The parent's trusted composition supplies
the snapshot resolver, fresh authority check and artifact verifier. No tenant
activation or default permission is granted by installing the package.
The SDK receives a bounded projection, not a local CRM, and does not send,
persist, schedule or spend. Existing HTTP tools remain outside this C8 package.
The parent owns claim, approval, tenant binding, receipt and durable state.

## Remaining
Actual tarball transfer, pnpm installation, verified artifact pin,
trusted parent resolver, governed runner test and receipt are NOT VERIFIED.
Never use a test stub or manifest-only pin as production evidence.
