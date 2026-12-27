# RIZORA — Play Data Safety inventory (draft for owner verification)

**Do not paste this document directly into Play Console without checking it against the exact release build and every service provider's current collection/sharing disclosures.** Google makes the developer responsible for accurate declarations.

## Data categories visible in the current application source

| Data category | Observed product use | Declaration review |
|---|---|---|
| Account identifiers and contact details | Account username/public username, display name, email, optional phone number, verification state and linked sign-in identity | Confirm which fields are mandatory/optional and all account-creation/login methods in the final build. |
| User-generated content | Profile text/images, posts, comments, stories, uploaded photos/videos/audio/documents and creator studio output | Confirm retention, public/private visibility, moderation copies and all file-storage destinations. |
| Messages and communications | Direct and group messages, group membership and message read/reaction metadata | Declare message collection and sharing accurately; distinguish recipient-visible content from internal processing. |
| App activity and creator interaction | Content publishing, engagement, referrals, creator growth/momentum events, feature usage and media upload allowance/usage records | Confirm whether these are used for analytics, recommendations, fraud/security, product functionality or advertising. |
| Financial information and purchase history | Payment reference, amount/currency, selected plan, transaction status and internal entitlement/subscription history | Review payment-provider disclosures. The current local subscription records are marked non-auto-renewing; confirm current checkout configuration. Do not imply that payment-provider data is not collected. |
| Authentication and security data | Login/session state, verification codes/challenges, password/authentication state, CSRF and security/session records | Confirm the exact fields retained by RIZORA and each authentication provider. |
| Media/device permissions | Camera and microphone permissions are declared for user-created media and live/media features | Permissions alone do not describe what data is collected. Check actual runtime behavior and Play's permission declarations. |

## Sharing and processing checks

Before answering Data Safety, verify all processors, SDKs, embedded browser scripts and service providers in the shipped Android and web experiences. For each one, establish:
- which data types it receives;
- whether data is collected by the app, transmitted off-device, or shared with another entity;
- purpose (app functionality, account management, analytics, security, advertising, payments, support or AI processing);
- retention/deletion behavior;
- encryption in transit and, where claimed, encryption at rest;
- whether the provider uses data for its own purposes or only processes it on the app's instructions.

Public posts and profile information are intentionally visible according to their audience settings. Direct messages are delivered to their conversation participants. Do not classify private conversation content as public content.

The Android manifest currently declares Internet, camera and microphone permissions, with camera/microphone hardware features optional. Re-check the final merged manifest after the signed release build and review any permissions introduced by dependencies or plugins.

## Deletion and retention behavior

The app now exposes both an in-app deletion route and a public web route at https://rizora.com.ng/delete-account. A request requires email verification. The deletion handler removes local account/profile records, authored content and conversation data, sessions, notifications, finalized account-owned media and pending media upload sessions. It requests removal of linked sign-in-provider identity and stored media. If a provider or filesystem cleanup cannot be verified, it returns an error instead of claiming completion.

Limited payment, transaction, audit, moderation, fraud-prevention, security and backup records may be retained where legally required or permitted. Their direct user identifiers should be removed or anonymised where appropriate. Confirm statutory retention periods and backup expiry with the relevant providers and legal adviser before finalizing the public policy and Play declarations.

## Owner verification required

- [ ] Compare this inventory with the exact Android release build and merged manifest.
- [ ] Review every analytics, advertising, AI, payment, authentication, email and media provider's current Data Safety guidance.
- [ ] Confirm whether advertising IDs, device IDs, diagnostics, crash data, precise/coarse location, contacts or any other device data are collected by any dependency.
- [ ] Confirm whether content is used to personalize ads, profile creators, moderate content or train/improve services.
- [ ] Confirm data sharing and deletion behavior for every processor and third party.
- [ ] Confirm encryption/security statements from the hosting and service providers.
- [ ] Ensure the completed Play Data Safety answers match the public Privacy Policy.
- [ ] Recheck this inventory whenever a provider, SDK, app permission or data flow changes.
