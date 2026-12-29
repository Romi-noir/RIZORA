# RIZORA — Google Play release checklist

This is the working release procedure for the Android package. It is not a declaration that Play Console has been submitted or approved.

## App build facts

- RIZORA Application ID: `com.rizora.app`
- NOIR Application ID: `com.rizora.noir`
- Both Android variants share the same web-first RIZORA service; NOIR opens the assistant workspace.
- Current Android target/compile API: 36
- Current default versionCode: 1
- Current default versionName: 1.0
- Production website: https://rizora.com.ng
- Privacy policy: https://rizora.com.ng/privacy
- External account deletion: https://rizora.com.ng/delete-account

Before a release, confirm the application ID matches the app record in Play Console and choose a versionCode strictly higher than the last version uploaded to that app.

## Signing setup — one time

Use the existing upload key if Play App Signing has already been enabled for this application. Do not generate a new key and replace an existing upload key without checking the Play Console signing page first.

If this is the first upload and no upload key exists, create and back up the upload keystore on a trusted local computer. Keep the file and both passwords private. Do not commit the keystore, paste it into chat, upload it to Render, or place it in the app repository.

Add these four values under GitHub repository **Settings → Secrets and variables → Actions → New repository secret**:

| Secret name | Value |
|---|---|
| `RIZORA_ANDROID_KEYSTORE_BASE64` | Base64 encoding of the upload keystore file |
| `RIZORA_ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `RIZORA_ANDROID_KEY_ALIAS` | Upload-key alias |
| `RIZORA_ANDROID_KEY_PASSWORD` | Upload-key password |

Optional repository variables:
- `RIZORA_ANDROID_VERSION_CODE`
- `RIZORA_ANDROID_VERSION_NAME`

The signed workflow accepts explicit `version_code` and `version_name` inputs and takes precedence over the optional variables. The versionCode must be higher than the latest version already uploaded to Play Console.

## Build the signed bundle

1. Open the repository's Actions tab.
2. Select **RIZORA branch validation**.
3. Choose **Run workflow** on the `main` branch.
4. Enter the next versionCode and versionName.
5. The **Signed Android App Bundle for Play** job checks the four secrets, creates the keystore only in the temporary GitHub runner directory, builds and verifies both the RIZORA and NOIR AABs, uploads the artifact named `rizora-noir-android-release-signed`, and removes the temporary keystore file.
6. Download that artifact and upload each AAB to its matching Play Console app (RIZORA and NOIR) on the internal testing track first.

The ordinary Android validation job deliberately remains unsigned. A successful unsigned build proves packaging only; it is not a Play upload artifact.

## Play Console declarations

Complete these in the actual Play Console account. These choices depend on the owner's policies, product settings and provider disclosures; do not guess them from code alone.

- [ ] Confirm app name, package ID, developer name, default language and category.
- [ ] Enable/confirm Play App Signing and check the upload certificate matches the signing key used by CI.
- [ ] Add the privacy policy URL above.
- [ ] Add the account deletion URL above in the Data safety account-deletion section.
- [ ] Complete every Data safety question after checking the companion inventory document and all current provider/SDK disclosures.
- [ ] Complete the content-rating questionnaire.
- [ ] Declare whether the app contains ads based on the final shipped experience and monetisation configuration.
- [ ] Complete target-audience and child-safety declarations accurately.
- [ ] Complete app-access instructions and provide a stable reviewer account/credentials through Play Console's secure app-access form, not in source control or chat.
- [ ] Add the store icon, feature graphic, phone screenshots and any required tablet screenshots.
- [ ] Review the store listing text and privacy/contact details.
- [ ] Upload the signed AAB to internal testing, add testers and resolve pre-launch report issues.
- [ ] Test login, sign-up, deletion, reporting/blocking, messaging, media upload, camera/microphone permissions, network failure and offline/reconnect behavior on real Android devices.
- [ ] Promote only after the internal track, policy declarations and device QA are complete.

## Account deletion test protocol

Use a dedicated disposable test account, not an owner's or customer's account.

1. Verify the account has a working email address and can receive RIZORA's deletion confirmation email.
2. Add representative test posts, comments, messages, one finalized upload and one unfinished upload.
3. Start deletion from in-app Account Controls and confirm the one-time email code.
4. Verify the account cannot sign in, its profile/content/messages are no longer served, and owned/pending media has been removed from its storage provider.
5. Repeat using the public deletion page while signed out.
6. Confirm a failed email or storage-provider operation returns an error and does not claim successful deletion.
7. Verify retained payment/audit records no longer expose the deleted user's direct identifiers, and are retained only for the disclosed legal/security reasons.
8. Record the test date, build version, test-account ID in the test environment only, and outcome. Do not include real user personal data in the evidence.

## Remaining owner-controlled actions

A signed key must be created or confirmed by the app owner and entered into protected GitHub Actions secrets. Play Console access and declarations require the owner's Google account. Real device QA requires physical devices. Those are deliberately not substituted with fabricated green checks.
