# Firefox releases

The [CI workflow](../.github/workflows/ci.yml) runs on pushes and pull requests. Only a push to `master` or a manual CI dispatch on `master` can publish to the existing Mozilla Add-ons (AMO) listing. Publishing runs only after the `lint` job passes lint, type checking, unit tests, browser builds, and Playwright tests.

## Credentials

In GitHub Settings → Secrets and variables → Actions, configure these **repository secrets**, not public variables:

- `JWT_ISSUER`: the API key/issuer from [Mozilla’s API credentials page](https://addons.mozilla.org/developers/addon/api/key/).
- `JWT_SECRET`: the corresponding API secret.

The workflow verifies the credentials with a read-only Mozilla API request and passes them directly to WXT. Missing or rejected credentials fail the job; there is no fallback credential pair. Credentials are never printed. The Firefox add-on ID is `{4402e563-bfc0-4d5e-b4db-51c65836e661}`; the workflow does not create a new listing.

## Versioning and release verification

Each release uses `0.<GitHub run number>.<run attempt>`, so pushes and reruns have distinct AMO versions without automated commits. Keep the workflow’s run counter intact. If replacing the workflow or switching to a higher manual version series, update the versioning scheme first. Avoid rerunning old jobs after a newer version has shipped.

WXT uploads the extension and its source archive to the `listed` channel. A final authenticated GET verifies the exact AMO version and attached sources. Missing credentials, rejected uploads, or failed verification fail the job. A successful submission does not bypass Mozilla review or mean the update is already public.

See also [Mozilla reviewer build instructions](mozilla-review.md) and the [WXT publishing guide](https://wxt.dev/guide/essentials/publishing.html).
