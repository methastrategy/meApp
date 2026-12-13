# Code signing policy

Windows release signing requires an approved code-signing certificate. The signed release workflow requires a configured SignPath organization and policy.

If accepted, free code signing will be provided by [SignPath.io](https://signpath.io/), with the certificate provided by [SignPath Foundation](https://signpath.org/).

- Committers and reviewers are maintained by [methastrategy](https://github.com/methastrategy). The repository owner is responsible for approving signing requests. GitHub and SignPath accounts used for signing must have multifactor authentication.
- Only the Windows NSIS installer built from this public repository is in scope. The signing configuration targets `mecraft.exe` and checks its PE product name and version.
- File processing is local. The Launcher contacts the meApps catalog, release and update endpoints for downloads and updates. Optional sign-in uses Supabase Auth and the user's selected provider. Users can keep using local features without signing in. See the [Supabase privacy policy](https://supabase.com/privacy) and [Google privacy policy](https://policies.google.com/privacy) for those services.

## Configure the SignPath project

1. Connect the public repository to the SignPath GitHub.com Trusted Build System. Set up the Foundation-backed policy with manual approval and import the [NSIS artifact configuration](../.github/signpath/windows-installer.xml). The ZIP submitted to SignPath contains the installer at its root.
2. Configure the GitHub Actions secret `SIGNPATH_API_TOKEN` with submitter-only access. Set the variables `SIGNPATH_ORGANIZATION_ID`, `SIGNPATH_PROJECT_SLUG`, `SIGNPATH_SIGNING_POLICY_SLUG`, and `SIGNPATH_ARTIFACT_CONFIGURATION_SLUG` from the approved project. Set `MECRAFT_SIGNING_THUMBPRINT` from the certificate shown in the approved signing policy.
3. Set `MECRAFT_UPDATER_PRIVATE_KEY` and `MECRAFT_UPDATER_PRIVATE_KEY_PASSWORD` to the updater credentials matching the public key configured in `src-tauri/tauri.conf.json`. The runner that calls SignPath receives no updater credentials.
4. Run [Build signed Launcher preview](../../.github/workflows/launcher-windows.yml) on `main` with `mode=signed`, then approve the specific request in SignPath. The second job verifies the brokered Authenticode signature, signs the final bytes with the existing updater key, tests installation and upgrades, and uploads a short-lived release candidate. The workflow has read-only contents permission and does not publish a GitHub Release or write to a website feed.

Use standard GitHub-hosted Windows runners and keep Actions storage within the included allowance. The preview files are retained for one day. Publish the verified installer and its Tauri signature from the candidate under the launcher-vVERSION tag in this repository. After verifying the public asset, commit the exact stable.json and stable.json.sig pair to the portal together with the updated installer catalog.

## Release handoff

The current Windows downloads and stable update files still point to the legacy release. This repository has no configured release certificate, and the original Tauri private key is unavailable. The changes in this branch prepare the workflow and publication checks without publishing an installer or changing the update feed.

To resume, provision a trusted Windows code-signing certificate and establish a new Tauri key pair with a secure backup. Configure the new public key in the Launcher and store the private key and password as GitHub Actions secrets. Existing installations need a one-time manual install of the new signed release to start trusting that key. Test that manual upgrade from both published baselines before announcing the release. Verify the published catalog and feed using the exact signed files from the candidate.
