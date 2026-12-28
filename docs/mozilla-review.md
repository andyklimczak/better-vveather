# Mozilla source-code review

The submitted `*-sources.zip` includes the release version in `package.json` and `package-lock.json`. Use Node.js 22 and npm. Extract the archive into an empty directory, then run these commands from the extracted project root:

```sh
npm ci
npm run build:firefox
```

The built extension is in `.output/firefox-mv2`. To generate the installable ZIP and a source ZIP locally, run `npm run zip:firefox` from the same directory. Both archives are written to `.output/`.

No credentials, `.env` file, private packages, or external code generation are needed to rebuild. Publishing credentials are provided only to the CI submission step, after packaging.
