# Mind Trace AI — Privacy-First Architecture & Frontend Spec

> Instruction for the AI assistant: You are working on "Mind Trace AI", a mental wellness app.
> Write ALL responses, reports, code comments, documentation and commit messages in Vietnamese.
> Keep code identifiers, file paths and standard technical terms in English.
> Never log, print or commit real personal data. Use synthetic test data only.

---

## 0. Core principles (non-negotiable)

1. **Data minimization.** Collect only what a feature needs. Do not ask for data "in case it is useful later".
2. **Device holds no plaintext personal data.** No Markdown, JSON, CSV or plain text files with personal information on the device.
3. **Server is the source of truth.** Full personal data lives in the backend database only.
4. **External AI never receives direct identifiers.** Every request to an external AI model passes through a Privacy Gateway on the backend (Section 3).
5. **Analytics uses pseudonymous data.** Analysts never see names, phone numbers or emails in analytics views (Section 4).
6. **Consent first.** No analytics processing or AI sharing happens for a user who has not given explicit, separate consent. Consent can be withdrawn at any time.
7. **Warm, calm, simple UI.** No dark neon, no alarm-red for general UI, no clutter (Section 6).

---

## 1. Data classification

| Class                      | Examples                                                                                             | Where it may live                                                                         | May go to external AI?                            | May go to analytics?                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------- |
| **Direct identifier (DI)** | full name, phone, email, national ID (CCCD), exact address, date of birth                            | Server `identity_vault` table only. Encrypted at field level.                             | Never                                             | Never (only as pseudonymous ID)              |
| **Sensitive health (SH)**  | PHQ-9 / GAD-7 scores, journal text, mood check-ins, crisis flags, appointments                       | Server DB, encrypted at field level for journal text. Mobile: encrypted local cache only. | Only after redaction and minimization (Section 3) | Only pseudonymized, aggregated, with consent |
| **Pseudonymous (PS)**      | `subject_id` = HMAC-SHA256(user_id, server_secret), age range, region (province level), mood numbers | Analytics schema                                                                          | Yes, if minimized                                 | Yes, with consent                            |
| **Public**                 | question bank text, app copy, expert public profiles                                                 | Anywhere                                                                                  | Yes                                               | Yes                                          |

Rules:

- The mobile app must not store DI in plain form. Store the auth refresh token in Keychain (iOS) / Keystore (Android) through a secure storage library.
- Local cache of SH data (if needed for offline view) must be encrypted (SQLCipher or encrypted expo-sqlite). The encryption key is stored in secure storage.

---

## 2. Mobile and web storage

### 2.1 React Native (iOS / Android)

- Secure storage: `react-native-keychain` or `expo-secure-store` for tokens and the local encryption key.
- Local DB (optional, for offline read only): SQLCipher-backed storage. Store only what the user already saw.
- No `AsyncStorage` for tokens or SH data. AsyncStorage is not encrypted.
- Clear all local data on logout and on account deletion.
- Disable screenshots / app-switcher preview on journal and screening screens (`FLAG_SECURE` on Android; blur overlay on iOS app switcher).
- Do not send personal data in push notification payloads. Push text is generic (e.g., "Bạn có một nhắc nhở mới").

### 2.2 Web (Next.js)

- Refresh token in HTTP-only, Secure, SameSite=Lax cookie.
- Access token kept in memory only, never in localStorage.
- No SH data in browser storage. Use React Query memory cache with a short `gcTime`.

---

## 3. Privacy Gateway for external AI (backend)

All calls to external AI models (companion, AI analysis, summaries) go through `backend/app/services/privacy_gateway.py`. The mobile app and web never call external AI directly.

### 3.1 Pipeline (in order)

1. **Consent check.** Verify the user has consented to AI processing. If not, return a clear message and a non-AI fallback.
2. **Context selection (minimal retrieval).** Retrieve only the records needed for this question. Use the RAG index built from the user's own SH data, but retrieve by relevance and recency limits (e.g., top 5 entries, last 30 days). Never send the full history.
3. **Pseudonymization.** Replace `user_id` with `subject_id`. Replace names, phone numbers, emails, national IDs, addresses and dates of birth with placeholders (e.g., `[NAME]`, `[PHONE]`) using regex rules plus a Vietnamese-aware NER step.
4. **Redaction check.** Scan the final prompt for residual patterns (phone formats such as `0[3-9]\d{8}`, emails, 12-digit national IDs). If any match, block the request and log an alert without logging the content.
5. **Call provider.** Use a provider with a Data Processing Agreement and zero or minimal data retention for API traffic. Set a request timeout and a token limit.
6. **Post-process.** Remove any echoed identifiers from the response before storing or returning it.
7. **Audit.** Write an audit record: timestamp, `subject_id`, purpose, fields sent (names only, not values), provider, and result status.

### 3.2 Crisis handling

- Crisis keyword detection (self-harm, suicide intent) runs locally in the backend, before any external AI call.
- A positive detection never waits for the external AI. Return the crisis message and contacts immediately.
- Crisis contacts come from `GET /api/v1/app/config`. Verify numbers against official sources before release and record the source and date in `DECISIONS.md`.

### 3.3 What RAG is and is not here

- RAG is used to select relevant context from the user's own data. It is not the privacy control.
- The privacy control is steps 2–4 above. Any change to retrieval must keep these steps.

---

## 4. Backup and analytics pipeline

### 4.1 Consent model

- Two separate consents at onboarding and in Settings:
  1. **Service consent (required):** processing needed to run the app.
  2. **Analytics consent (optional):** pseudonymized analysis to improve the service.
  3. **AI sharing consent (optional or required per feature):** text sent to the AI pipeline.
- Each consent stores: version of the policy text, timestamp, and status. Withdrawal sets status to `revoked` and stops future processing. Existing aggregated statistics are kept only if they cannot be linked back to the user.

### 4.2 Database layout

- `identity_vault` schema: DI fields, encrypted at field level. Access restricted to the auth service only.
- `app` schema: operational data, referenced by `user_id`.
- `analytics` schema: contains only `subject_id`, coarse attributes, and metrics. No DI. Analysts query views, not base tables.
- Backups of the `app` schema are encrypted at rest with a separate key from the field-level key. Backup retention: define in `DECISIONS.md`.

### 4.3 Sync job

- A scheduled job (not inside the request path) builds `analytics` records for users with analytics consent.
- Pseudonymization: `subject_id = HMAC_SHA256(user_id, ANALYTICS_SECRET)`. The secret lives in environment secrets, never in code or the repo.
- Only aggregate-ready fields are copied: age range (5-year bands), province, weekly mood average, check-in count, screening severity band (not raw answers), journal count (not text).
- Small cells: suppress any aggregated group with fewer than 10 subjects in reports.

### 4.4 Access control and audit

- Analyst role: read analytics views only. No access to `identity_vault` or `app`.
- Every access to `app` or `identity_vault` by staff is logged with reason.
- User can request export or deletion. Deletion removes `identity_vault`, `app` records, and their `analytics` rows, and records a deletion log without personal content.

---

## 5. Backend API contract (for mobile and web)

- Prefix: `/api/v1/*`. Mobile and web use the same endpoints.
- Response envelope:
  - Success: `{ "success": true, "data": ..., "meta": { "next_cursor": "...", "has_more": false } }`
  - Error: `{ "success": false, "error": { "code": "...", "message": "...", "request_id": "..." } }`
- Timestamps: UTC ISO-8601. Client formats for local time with `X-Timezone` header.
- Create endpoints accept `Idempotency-Key`.
- Headers received: `X-Client-Version`, `Accept-Language`, `X-Timezone`.
- Pagination: cursor-based on `(created_at, id)`.
- Auth: Bearer for mobile; HTTP-only cookie + CSRF token for web.
- Endpoints added for privacy: `GET /api/v1/me/consents`, `PUT /api/v1/me/consents`, `GET /api/v1/me/data-export`, `DELETE /api/v1/me`.

---

## 6. Frontend design system: "Warm Organic Wellness"

### 6.1 Feeling

Calm, warm, simple, safe. Like a quiet notebook in morning light. The user should feel supported, never judged, never rushed.

### 6.2 Color tokens (shared between React Native and Next.js)

Store tokens in `packages/tokens/colors.ts` and import in both apps.

| Token               | Light     | Dark (evening) |
| ------------------- | --------- | -------------- |
| `bg.canvas`         | `#FAF8F5` | `#181A18`      |
| `bg.surface`        | `#FFFFFF` | `#212421`      |
| `bg.muted`          | `#F3EFE9` | `#2A2E2A`      |
| `primary`           | `#4A6B5D` | `#8FB5A3`      |
| `accent.terracotta` | `#C98A6B` | `#D9A08A`      |
| `accent.blue`       | `#6B8CAE` | `#8FAFCC`      |
| `text.primary`      | `#232925` | `#ECE8E1`      |
| `text.secondary`    | `#646D67` | `#A8B0AA`      |
| `border`            | `#E6E1D8` | `#34392F`      |
| `danger.soft`       | `#B5524A` | `#D9887F`      |

Rules:

- Do not use neon colors, glow, gradients on buttons, or purple/cyan accents.
- Use `danger.soft` only for the crisis banner and critical validation, never for general warnings.
- Body text contrast must meet WCAG AA (4.5:1). Verify every pair and report the ratios.

### 6.3 Typography

- UI: Be Vietnam Pro (must render Vietnamese diacritics correctly).
- Journal and reflection text: Lora.
- Base size 16 (mobile) and 17 (web body). Line height 1.6 for reading text.
- Support Dynamic Type (iOS) and font scaling (Android) up to 200%. Layouts must not break.

### 6.4 Spacing and shape

- Spacing scale: 4, 8, 12, 16, 24, 32, 48.
- Radius: 16 for cards, 12 for inputs, 999 for chips.
- Borders: 1px `border` token. No shadow, or a very soft shadow only on web.
- Max 2–3 content blocks per screen. Generous whitespace.

### 6.5 Motion

- Subtle transitions only (200–250 ms ease-out).
- Respect "Reduce motion" (iOS) and "Remove animations" (Android) settings. Disable non-essential motion when on.

### 6.6 Voice and copy (Vietnamese)

- Use "bạn" for the user. Short sentences. No medical jargon in UI.
- Never say "bạn bị trầm cảm". Say "kết quả cho thấy bạn đang có một số dấu hiệu cần chú ý".
- Always show the disclaimer on screening results: the app does not replace a professional diagnosis.

### 6.7 Navigation

Mobile (bottom tabs, 4 items max):

1. Hôm nay (Dashboard + check-in)
2. Nhật ký
3. Trò chuyện
4. Thêm (includes Sàng lọc, Chuyên gia, Góc chiêm nghiệm, Cài đặt)

Web (sidebar, same 4 items plus the "Thêm" group expanded).

Crisis button: visible on every main screen as a small, persistent "Cần hỗ trợ ngay" link. Tapping it shows emergency contacts from `/app/config`.

### 6.8 Core screens and states

Each screen must have: loading (skeleton, not spinner), empty (gentle message + one action), error (plain Vietnamese, retry button), and success.

- **Welcome:** one-line value proposition, one primary button "Bắt đầu", secondary "Tôi đã có tài khoản".
- **Register:** name, email or phone, password, consent screen with three separate toggles (Section 4.1). Link to privacy policy. No pre-ticked boxes.
- **Login:** email/phone, password, "Quên mật khẩu". Demo login is a secondary button, shown only in non-production builds.
- **Hôm nay:** greeting by first name, today's check-in (5 emoji-free mood levels with words), one gentle suggestion, weekly mood chart with at most 7 points.
- **Nhật ký:** list by date with cursor pagination, editor with serif font, auto-save draft locally (encrypted), explicit save.
- **Sàng lọc:** one question per screen, progress bar, "Bạn có thể bỏ qua câu này" option, result screen with severity band in words and the disclaimer.
- **Trò chuyện:** message list, input at bottom, AI disclosure label ("Trợ lý AI, không phải chuyên gia y tế") always visible at top.
- **Chuyên gia:** cards with photo, specialization, next available slot. Booking flow in 3 steps maximum.
- **Cài đặt:** consents (toggles), data export, delete account, logout.

### 6.9 Accessibility

- Minimum touch target 44x44 pt.
- Every icon-only button has an accessible label in Vietnamese.
- Color is never the only signal (use icon + text for mood levels).
- Test with VoiceOver (iOS), TalkBack (Android), and keyboard navigation on web.

### 6.10 Shared code

- Monorepo layout:
  - `apps/mobile` (React Native, Expo recommended)
  - `apps/web` (Next.js 14 App Router)
  - `packages/tokens` (colors, spacing, typography)
  - `packages/api-client` (typed client for `/api/v1/*`, envelope parsing, token refresh)
  - `packages/copy` (Vietnamese strings, one source for both apps)
- Mobile and web share the API client and the copy. UI components are written separately per platform, styled from the same tokens.

---

## 7. Implementation phases (each phase needs its own review)

### Phase 0 — Decisions and baseline

- Decide: mobile framework (Expo recommended), Redis availability, offline scope, AI provider and its DPA, hosting region.
- Record decisions in `DECISIONS.md`.
- Record current API performance baseline.
- Acceptance: decisions recorded, baseline numbers recorded.

### Phase 1 — Backend privacy foundation

- Split models by domain. Alembic migrations. Async SQLAlchemy.
- Add `identity_vault`, `analytics` schemas. Field-level encryption for DI and journal text.
- Consent tables and endpoints.
- Acceptance: migrations run on a copy of the DB. Tests pass. No DI in `analytics`.

### Phase 2 — Privacy Gateway and AI boundary

- Implement pipeline in Section 3. Unit tests for redaction using synthetic data (Vietnamese names, phone formats, CCCD patterns).
- Crisis detection runs before AI.
- Acceptance: tests show no direct identifiers in outgoing prompts. Audit records written.

### Phase 3 — Analytics sync

- Scheduled job with HMAC pseudonymization and small-cell suppression.
- Acceptance: analyst role cannot query `app` or `identity_vault`. Withdrawal stops sync for that user.

### Phase 4 — Auth and frontend foundation

- Auth endpoints with access/refresh rotation. Secure storage in mobile. Cookie + CSRF on web.
- Tokens package, API client package, copy package.
- Acceptance: login, refresh, logout, and reuse detection work on web and mobile.

### Phase 5 — UI build

- Build screens in Section 6.8 in this order: Welcome, Register (with consents), Login, Hôm nay, Nhật ký, Sàng lọc, Trò chuyện, Chuyên gia, Cài đặt.
- Build the design tokens and core components first (Button, Card, Input, MoodPicker, Chip, CrisisLink).
- Acceptance per screen: loading, empty, error, success states; accessibility labels; contrast checked; works at 200% font size.

### Phase 6 — Verification

- End-to-end: register with consents -> login -> check-in -> journal -> screening -> AI chat (verify gateway logs show no identifiers) -> withdraw analytics -> export data -> delete account.
- Security checks: no tokens in AsyncStorage or localStorage; no personal data in logs; push payloads generic.
- Responsive checks on web at 360, 390, 768, 1280 px.
- Report results in Vietnamese with evidence.

---

## 8. Reporting format

For every task, report in Vietnamese:

1. Files changed (list).
2. Decisions made and where recorded.
3. Test results with real numbers.
4. Privacy checks performed.
5. Open risks and questions that need the owner's decision.

Stop and ask before:

- Sending any data to a new third-party service.
- Changing consent wording.
- Changing data retention or backup periods.
- Changing the AI provider.
- Storing any new category of personal data.
