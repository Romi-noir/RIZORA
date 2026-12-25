# RIZORA Growth Playbook
## Product-growth implementation specification

**Product promise:** Your all-in-one Creator OS that helps creators grow, connect, create, and access opportunities.  
**Brand line:** CREATE. CONNECT. GROW.

**Primary activation action:** A new creator successfully publishes their first post on RIZORA.

This specification defines the product experience, growth loops, measurement, safeguards, and release criteria needed to turn that promise into a repeatable creator-growth system. It is intentionally independent of any particular technology stack or service provider.

---

## 1. Product-growth objective

RIZORA should help a creator move through one connected journey:

1. **Create:** publish useful original work and use creator tools to improve it.
2. **Connect:** discover relevant people, build relationships, and participate in the community.
3. **Grow:** understand what is working, run experiments, and complete meaningful growth missions.
4. **Access opportunities:** discover relevant campaigns, collaborations, and creator opportunities with clear terms.

The product should make the next useful action obvious. It should not overwhelm new users with every feature at once.

### North-star and supporting outcomes

- **North-star metric — Weekly Active Creators (WAC):** unique creator accounts that publish at least one original post in a rolling seven-day period. Exclude deleted, suspended, fraudulent, and test accounts.
- **Activation metric:** the percentage of eligible new accounts that successfully publish their first post within seven days of signup. Report the 24-hour rate separately.
- **Time to First Publish (TTFP):** median elapsed time between completed signup and the first successful post publication.
- **Quality guardrails:** publish failure rate, spam/report rate, account-abuse rate, creator support complaints, and early creator churn.

Do not optimize for raw signups, empty profile creation, low-quality engagement, or referral volume without activated creators.

---

## 2. The first-session activation journey

### Desired result

A new user should understand what RIZORA is, see a relevant path for their creator type, and publish a first post without needing to configure every profile field or connect an external account.

### First-session flow

**Step 1 — Welcome and creator type**

Show the product promise and ask the user to select a primary creator lane:

- Musician or music creator
- Skit maker or video creator
- Designer or visual creator
- Writer or educator
- Brand or business
- Other creator

The choice personalizes examples and recommendations. It must not lock the user out of other tools or opportunities.

**Step 2 — Minimum profile setup**

Ask only for the information needed to make the first post feel personal and attributable, such as a display name and creator category. Allow optional profile image and biography completion later. Keep progress visible and provide a clear skip path for optional fields.

**Step 3 — Guided first post**

Open the composer directly. Give the user a simple choice to add media or create a text-led post, then enter a caption or description, preview, and publish.

Requirements:

- The primary action must be clearly labelled **Publish**.
- Explain audience and visibility before publishing.
- Preserve the draft if the user navigates away or the publish attempt fails.
- Show upload or publish progress and a useful recovery action on failure.
- Do not count a draft, failed upload, or queued-but-not-published item as activation.
- Do not force external social connections, paid upgrades, referrals, or campaign applications before the first post.

**Step 4 — First-win confirmation**

After successful publication, show a clear success state:

- “Your first post is live.”
- A direct link to view the published post.
- A share action that the user chooses to use.
- One relevant next step: complete the profile, follow relevant creators, explore a mission, or view creator tools.

Do not show a wall of unrelated tasks immediately after the win.

**Step 5 — Resume path**

If a user exits before publishing, preserve their progress and return them to the unfinished step on their next visit. Use a single helpful reminder, with notification preferences respected. Do not repeatedly interrupt the user.

### Activation definition

A creator is activated only when all of the following are true:

- Signup is complete.
- The account is eligible and not a test, suspended, or known fraudulent account.
- At least one original post has a confirmed successful publication state.
- The post is not immediately removed as spam or policy-violating content.

Track first publication time and the source path that led to the composer. A later edit to an existing post does not count as a second first publication.

---

## 3. Onboarding personalization

Use the creator lane to tailor examples, suggested actions, and discovery—not to create separate products.

Examples:

| Creator lane | Useful first-session prompt | Suggested next action |
|---|---|---|
| Musician | Share a track preview, studio clip, or release update | Explore music tools or music-focused missions |
| Skit/video creator | Publish a short clip or behind-the-scenes post | Explore video creation and relevant creators |
| Designer | Share a design, process, or portfolio piece | Explore creative briefs and design communities |
| Writer/educator | Publish a useful idea, short lesson, or thread-style post | Find topic-relevant creators and discussions |
| Brand/business | Introduce the brand or share a product/story update | Review brand opportunities and campaign guidance |
| Other creator | Share what they make and who it is for | Explore relevant discovery recommendations |

Personalization must remain editable in settings. A creator may change lanes or select more than one interest after onboarding.

---

## 4. The recurring growth loop

The product should create a repeatable loop based on meaningful creator progress:

**Publish → Discover → Connect → Learn → Improve → Publish again**

### Publish

Make creation and publishing reliable across supported devices. Offer relevant formats and creator tools without hiding the basic post flow behind advanced features.

### Discover

Recommend creators, posts, communities, and opportunities using declared interests and meaningful on-platform activity. Explain why a recommendation is relevant when practical.

Avoid empty recommendation panels. When there is not enough signal, provide useful categories and a clear way to explore.

### Connect

Support intentional follows, comments, messages, collaborations, and community participation. Do not encourage follow-for-follow exchanges, comment spam, or forced contact imports.

### Learn

Give creators understandable feedback about their content and growth. Separate confirmed platform analytics from estimates, imported data, and AI-generated suggestions.

### Improve

Offer one or two next actions based on the creator's goals and recent activity. Keep recommendations actionable, specific, and optional.

### Publish again

Make it easy to turn an insight into another post, experiment, or creative project. A repeat publication is the key behavior for durable creator retention.

---

## 5. Growth missions

Missions should translate creator goals into small, achievable actions. They should reward genuine effort and learning, not spam.

### Mission categories

- **Create:** publish an original post, share a work-in-progress, or complete a creator project.
- **Improve:** update a post with a clearer description, test a different format, or review a content insight.
- **Connect:** participate constructively in a relevant creator conversation or collaborate with another creator.
- **Learn:** complete a short platform tutorial or review a creator-growth lesson.
- **Opportunity:** complete a campaign profile or submit an eligible application.

### Mission card requirements

Every mission must clearly display:

- The goal and why it may help.
- The exact steps required.
- Eligibility and any prerequisites.
- Whether progress is automatic or requires review.
- The completion evidence required.
- The reward, if any, and all relevant terms before acceptance.
- The expiry or completion window, where applicable.
- The current status: available, in progress, submitted, approved, rejected, or completed.

A mission must never display a reward that has not been approved and configured. If there is no reward, say so plainly. Never imply that every mission pays cash.

### Mission quality rules

- Do not reward repetitive low-effort posts, fake engagement, copied content, or follow-for-follow behavior.
- Avoid tasks that require creators to disclose private information.
- Do not require a third-party social connection unless the task genuinely depends on it and the connection is supported.
- Make review criteria transparent.
- Provide a reason and appeal or support path when a submitted mission is rejected.
- Cap repeatable tasks where unlimited repetition would encourage abuse.

---

## 6. Creator referrals and invitations

Referrals should begin after a creator receives value—not as a barrier during signup.

### Recommended referral moment

Show a small invitation prompt after the creator's first successful post or after another meaningful milestone. Explain that inviting relevant creators helps build a useful community.

### Referral journey

1. A signed-in creator opens their invitation area.
2. RIZORA provides a shareable invitation link or code.
3. The creator chooses whether and where to share it.
4. The invitee opens the link and sees a clear explanation of RIZORA.
5. The invitee completes signup and publishes their first post.
6. The referral is attributed only after the required qualifying event is verified.
7. Any eligible reward is shown with its status and terms.

### Referral integrity

- Do not award a referral for a click or signup alone if the program requires an activated creator.
- Detect self-referrals, duplicate accounts, disposable-account patterns, scripted signups, and suspicious device or activity clusters using proportionate fraud controls.
- Do not use invasive contact-book access as a default.
- Do not expose a user's private invitation history to other users.
- Provide a way to report a missing or incorrectly attributed referral.

### Commercial and legal decisions still requiring approval

Before enabling any monetary or redeemable referral reward, approve and publish: qualifying actions, eligibility, reward value, country availability, limits, expiry, reversal rules, payout timing, minimum withdrawal rules, taxes or fees where applicable, and support/appeal handling. Until these are approved, keep reward values unpublished and do not promise a payout.

---

## 7. Campaigns and creator opportunities

Opportunities are a core reason for creators to return, but listings must be trustworthy and specific.

### Opportunity categories

Support relevant opportunities for musicians, skit makers and video creators, designers, writers, educators, and brands. The creator lane should improve relevance, not restrict eligibility without a clear reason.

### Required opportunity information

Do not publish an opportunity card until its owner has supplied and approved:

- Verified organizer or brand identity.
- Opportunity description and intended outcome.
- Deliverables, content format, and quantity.
- Eligibility criteria and required audience or skills.
- Application deadline and delivery timeline.
- Compensation or reward, including whether it is paid, gifted, or unpaid.
- Payment method, timing, conditions, and any fees where relevant.
- Usage rights, content licensing, exclusivity, and disclosure requirements.
- Selection process and contact/support route.

Never imply that an application guarantees selection, payment, or brand endorsement.

### Creator application statuses

Use clear statuses such as draft, submitted, under review, shortlisted, selected, not selected, withdrawn, completed, and payment pending/paid where relevant.

Creators should be able to see what they agreed to before submitting. Any material change to deliverables, rights, or compensation requires renewed creator acceptance.

---

## 8. NOIR creator coaching

NOIR should help creators make better decisions and turn insights into action.

### Useful inputs

Ask only for the inputs needed for the requested task, such as:

- Creator lane and topic.
- Goal: reach, consistency, community, portfolio, release, or opportunity discovery.
- Target audience.
- Preferred voice and content style.
- A draft, idea, or post the creator wants to improve.
- Relevant performance metrics, only when the creator provides them or a supported connection has successfully supplied them.

### Useful outputs

A coaching session should return practical deliverables, for example:

- A clear diagnosis of the current content challenge.
- Three prioritized actions, not an overwhelming list.
- Post ideas, scripts, captions, or creative outlines.
- A simple experiment with a hypothesis and success measure.
- A short publishing checklist.
- A follow-up question only when a missing detail materially changes the recommendation.

### Trust rules

- Label generated ideas and predictions as suggestions, not facts.
- Do not fabricate analytics, audience demographics, connected accounts, or performance history.
- Distinguish user-provided numbers, verified platform data, imported data, and estimates.
- Never promise virality, a guaranteed follower increase, a campaign selection, or earnings.
- Give creators control over whether their content is used in a coaching session.

---

## 9. Creator analytics

Analytics should answer three questions: what happened, what may have caused it, and what the creator can try next.

### Core metrics

Where the product can reliably measure them, show:

- Post views or impressions, with the definition made clear.
- Reach, if reliably available and distinct from impressions.
- Likes, comments, shares, and saves where those actions exist.
- Profile visits and follower change.
- Post publication and engagement trends.
- Mission and opportunity progress.
- Content performance by format or topic when the sample size is meaningful.

Do not display an empty metric as zero if the metric is not supported. Show “Not available” or explain the measurement limitation.

### Data provenance

Every analytics surface must make clear whether information is:

- Measured directly by RIZORA.
- Imported from a connected account after a successful sync.
- Supplied manually by the creator.
- Estimated or generated as guidance.

External account integration must never be represented as connected until the creator has completed the supported authorization flow and a successful data sync has occurred. Show the last successful sync time and a reconnect or retry action when appropriate.

### Insight format

Prefer a concise pattern:

- **Observation:** the verified change or result.
- **Context:** the relevant post, format, audience, or period.
- **Next experiment:** one action to test.
- **Measure:** the result that would indicate improvement.

Avoid unsupported causal statements such as claiming a hashtag caused a performance increase without evidence.

---

## 10. Measurement and event definitions

Record a consistent product journey so growth decisions are based on actual behavior.

### Core event catalogue

Use stable, documented event names and avoid putting personal content, passwords, access tokens, private messages, or other sensitive material in event payloads.

| Event | Meaning |
|---|---|
| signup_started | User intentionally begins account creation |
| signup_completed | Account creation succeeds |
| onboarding_lane_selected | Creator selects a primary lane |
| composer_opened | User opens the post composer |
| post_draft_saved | A draft is successfully preserved |
| post_publish_started | User begins a publication attempt |
| post_publish_succeeded | Platform confirms publication |
| post_publish_failed | Publication fails, with a safe failure category |
| creator_followed | A user successfully follows a creator |
| mission_viewed | User opens a mission detail |
| mission_accepted | User accepts mission terms |
| mission_submitted | User submits completion evidence |
| mission_approved | Mission review is approved |
| referral_link_created | Creator obtains an invitation link or code |
| referral_signup_attributed | Invitee signup is attributed |
| referral_creator_activated | Referred creator publishes their first post |
| opportunity_viewed | User opens an opportunity |
| opportunity_applied | Application is successfully submitted |
| coaching_session_started | Creator begins a NOIR session |
| coaching_action_saved | Creator saves a suggested action |
| creator_returned | Creator returns after a defined inactivity period |

### Event payload principles

Where applicable, include a pseudonymous account identifier, event time, session identifier, device class, creator lane, entry source, object identifier, and a safe outcome code. Use consistent attribution windows and document changes.

Do not record full captions, private messages, media binaries, personal contact details, authentication secrets, or raw third-party credentials in growth analytics. Apply data minimization, access controls, retention limits, and deletion requirements.

### Funnel reporting

Report the following separately:

1. Landing-page visit → signup started.
2. Signup started → signup completed.
3. Signup completed → composer opened.
4. Composer opened → publication started.
5. Publication started → publication succeeded.
6. Signup completed → first successful publication within 24 hours.
7. Signup completed → first successful publication within seven days.
8. First publication → second meaningful creator action.
9. First publication → creator returns and publishes again within 7/30 days.
10. Invitation sent → referred signup → referred creator activation.

Segment results by creator lane, device class, acquisition source, and signup cohort when sample sizes are sufficient. Avoid publishing tiny segments that could identify individuals.

---

## 11. Retention and lifecycle messaging

Messaging should be timely, useful, and respectful.

### Lifecycle stages

- **New, not yet published:** help resume the composer or draft.
- **Newly activated:** suggest one relevant creator connection or tool.
- **Early returning creator:** recommend a repeatable publishing habit or one experiment.
- **Consistent creator:** surface meaningful analytics and relevant opportunities.
- **At-risk creator:** offer a useful reason to return, not guilt or fake urgency.
- **Dormant creator:** send only permitted, preference-aware re-engagement communication.

### Messaging rules

- Respect notification permissions and opt-out preferences.
- Avoid repeated reminders for the same unfinished action.
- Do not fabricate urgency, expiring opportunities, popularity, or rewards.
- Let the user control promotional and non-essential messages.
- Deep-link to the exact relevant task, post, or opportunity.
- Measure whether a message leads to a meaningful action, and monitor unsubscribes and complaints.

---

## 12. Community trust, safety, and quality

Healthy growth is more valuable than raw growth.

Minimum controls:

- Reporting and blocking are discoverable from relevant content and profiles.
- Moderation actions have consistent reasons and appropriate escalation paths.
- Spam, impersonation, harassment, scams, copied work, and fake engagement are addressed.
- New-account rate limits and suspicious activity checks protect creators without punishing normal use.
- Campaign organizers and reward claims are subject to verification.
- Users can understand why a post, account, mission, or application was limited.
- Appeals and support requests have a trackable status.
- Referral and mission rewards can be held for review when abuse signals appear, with a clear explanation and review route.

Do not use engagement mechanics that encourage harassment, compulsive use, fake followers, or misleading earnings claims.

---

## 13. Accessibility and device experience

The activation and growth journeys must work on supported small phones, larger phones, tablets, laptops, and desktop screens.

Acceptance requirements:

- No clipped labels, controls, or composer fields at supported viewport sizes.
- Touch targets are comfortably tappable and spaced.
- Navigation does not cover content or block primary actions.
- Text remains readable at common zoom and system text settings.
- Focus states and keyboard navigation work for interactive controls.
- Dialogs, menus, upload progress, and errors are accessible to assistive technology.
- Loading, empty, success, and error states are intentionally designed.
- Media upload supports the supported device picker flows.
- Slow or interrupted connections preserve draft content and provide a retry path.
- Reduced-motion preferences are respected.

The first-post flow is a release-critical path and must be tested on real devices, not only in a desktop emulator.

---

## 14. Growth experiments

Use a disciplined experiment cycle:

1. Identify a measurable creator problem.
2. Write a hypothesis and the expected behavioral change.
3. Define one primary metric and relevant guardrails.
4. Define the eligible audience and experiment duration.
5. Change one major variable at a time where practical.
6. Review results by creator lane and device class.
7. Keep, revise, or revert based on evidence.
8. Record the decision and learning.

### Initial experiment backlog

| Priority | Experiment | Primary measure | Guardrail |
|---|---|---|---|
| P0 | Open the composer immediately after minimum onboarding | First-post activation rate | Publish failure rate |
| P0 | Show a guided first-post checklist | Time to First Publish | Draft abandonment |
| P1 | Personalize the first suggested action by creator lane | Second meaningful action | Dismissal/complaint rate |
| P1 | Show the referral prompt only after first value | Activated referrals per activated creator | Fraud and spam rate |
| P1 | Recommend one relevant mission after a post is live | Mission completion rate | Low-quality post/report rate |
| P2 | Weekly creator recap with one next action | 30-day creator retention | Notification opt-outs |
| P2 | Opportunity matching by creator lane and declared interests | Qualified application rate | Relevance complaints |

Do not claim an experiment succeeded from a small or biased sample. Record sample size, period, and uncertainty.

---

## 15. Rollout sequence

### Phase 0 — Trust and measurement foundation

- Confirm the definition of a successful published post.
- Verify account eligibility and test-account exclusion.
- Add and validate the core funnel events.
- Confirm post-draft preservation and clear publish-failure recovery.
- Establish safety, privacy, and support review paths.
- Baseline the current signup-to-first-post funnel.

**Exit gate:** the funnel is measurable end to end and publication events match actual user-visible post state.

### Phase 1 — First-win experience

- Simplify welcome and creator-lane selection.
- Minimize required profile fields.
- Route new users to the composer.
- Add a first-post checklist and preview.
- Add a reliable success state and resume path.
- Test on phones, tablets, and desktop layouts.

**Exit gate:** a new account can publish a first post with no dead ends, misleading success states, or lost drafts.

### Phase 2 — Repeat creation and connection

- Add creator-specific next-action suggestions.
- Improve relevant creator discovery.
- Introduce a small number of meaningful missions.
- Add a useful first-week recap.
- Monitor retention and content quality.

**Exit gate:** creators can identify a clear next step after their first post and can return to complete it.

### Phase 3 — Referrals and opportunities

- Add invitation links and qualifying-event attribution.
- Add fraud review and referral support handling.
- Publish verified opportunities with complete terms.
- Make application and selection statuses transparent.
- Approve all reward and payout terms before enabling monetary promises.

**Exit gate:** referred activation is measurable, and opportunity listings provide enough information for informed creator decisions.

### Phase 4 — Coaching and deeper analytics

- Add NOIR coaching workflows around a creator goal.
- Add insight cards based only on available, provenance-labelled data.
- Connect analytics to a specific next experiment.
- Review creator trust and usefulness feedback.

**Exit gate:** coaching and analytics do not fabricate data or promise outcomes and lead to measurable creator actions.

---

## 16. Release acceptance checklist

### Activation

- [ ] A new user understands RIZORA's promise before being asked to configure everything.
- [ ] Creator-lane selection is optional to change later and does not restrict unrelated features.
- [ ] The first composer opens without unnecessary setup gates.
- [ ] A successful post is counted only after publication is confirmed.
- [ ] Failed uploads preserve the draft and explain how to retry.
- [ ] The first-win screen links to the live post.
- [ ] An unfinished onboarding journey can be resumed.

### Growth

- [ ] Missions display their steps, terms, evidence, and status clearly.
- [ ] No unapproved reward or payout amount is displayed.
- [ ] Referral attribution is tied to the qualifying event and protected against obvious abuse.
- [ ] Campaign listings disclose compensation, deliverables, rights, and timelines before application.
- [ ] NOIR distinguishes generated recommendations from verified analytics.
- [ ] Analytics identify the source and limitations of each metric.

### Trust and quality

- [ ] Users can report and block abusive accounts or content.
- [ ] Users can control promotional communication.
- [ ] No growth event payload contains secrets or private content.
- [ ] Moderation, referral, and reward disputes have an understandable support route.
- [ ] No fake user counts, testimonials, earnings claims, or performance guarantees appear in growth surfaces.

### Device readiness

- [ ] First-post flow passes phone, tablet, laptop, and desktop testing.
- [ ] Keyboard, focus, zoom, and assistive-technology checks pass.
- [ ] No navigation or floating element obscures the composer or publish action.
- [ ] Draft recovery and retry behavior are tested under interrupted connectivity.

---

## 17. Decisions requiring product-owner approval

Keep these as explicit launch decisions; do not silently invent values or policies:

- Whether signup is open, invite-only, or limited during staged rollout.
- Any subscription prices, plan entitlements, and boost pricing.
- Whether a mission or referral carries a reward, and the approved reward terms.
- Payout methods, eligibility, limits, timing, fees, dispute handling, and regional availability.
- Campaign verification and content-rights policy.
- External analytics connections and exactly which metrics each connection can provide.
- Support contact details and service expectations.
- Privacy, retention, deletion, and consent language.
- Which creator lanes and opportunity categories are available at launch.

---

## 18. Operating principles

1. **Value before virality:** help a creator publish something real before asking them to invite others.
2. **Clarity before incentives:** show requirements and terms before a creator commits.
3. **Evidence before claims:** use verified product events and label estimates.
4. **Quality before volume:** do not trade community trust for empty engagement.
5. **One next step at a time:** keep the interface focused on the creator's current goal.
6. **Creator control:** respect privacy, consent, notification preferences, and creative ownership.
7. **Measure outcomes, not activity theater:** a completed signup, click, or streak is not the same as creator progress.

**The central product promise remains: CREATE. CONNECT. GROW.**
