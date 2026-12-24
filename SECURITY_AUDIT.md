# BPHC Cab Pool — Adversarial Security Audit & Hardening Report

**Target:** `BPHC Cab Pool` Frontend (`src/`, `public/`, `index.html`), Edge Function (`supabase/functions/send-push/index.ts`), and Live Supabase Postgres Backend (`axwmfvbecwczeabpwigk`)  
**Migration Applied:** `032_redteam_security_hardening` ([supabase/security_hardening.sql](supabase/security_hardening.sql))

---

## Executive Summary

We performed a red-team penetration audit across 6 attack surfaces assuming an attacker has full source code knowledge and can send arbitrary direct PostgREST API calls using a compromised or malicious `@hyderabad.bits-pilani.ac.in` JWT, or send unauthenticated traffic to Edge Functions and frontend endpoints.

All identified loopholes have been remediated in Postgres, `send-push`, the local J.A.R.V.I.S. AI parser, and browser Content Security Policy (`index.html`), while preserving all app functionality (Google Identity Services sign-in, batch sorting, gender-exclusive rides, private 1-on-1 chat, Web Push, email fallback, 2-hour post-expiry purge, and `/BPHC-Cab-Pool/` GitHub Pages base path).

---

## Findings & Remediations by Severity

### HIGH-01 — Global Daily Email Quota Exhaustion (Gmail/Apps Script 100/day DoS)
- **Attack Surface:** Notification / Email Webhook (`pg_net` → Google Apps Script).
- **Exploit Scenario:** Per-user request/post rate limits existed (`5` requests/day, `3` active rides), but multiple colluding accounts could coordinate requests, acceptances, and chat messages across accounts without push subscriptions to burn through the shared 100 emails/day Google Apps Script limit and silence legitimate email notifications for all campus students.
- **Fix Applied:**
  - Created internal-only `public.email_dispatch_audit` table (RLS enabled, zero policies, `REVOKE ALL FROM PUBLIC, anon, authenticated`).
  - Added `public.try_consume_daily_email_quota(integer DEFAULT 90)` (`SECURITY DEFINER`, `SET search_path = ''`, advisory-locked per IST day, `REVOKE ALL` from `PUBLIC, anon, authenticated`) inside `notify_new_ride_request()`, `notify_request_accepted()`, and `notify_on_ride_message()`.
  - Updated `purge_expired_rides()` to prune `email_dispatch_audit` entries older than 7 days.

### HIGH-02 — Incomplete HTML Attribute Escaping & Control-Character Injection in Notification Emails
- **Attack Surface:** Email `htmlBody` and plaintext email bodies built in Postgres triggers (`notify_new_ride_request`, `notify_request_accepted`, `notify_on_ride_message`).
- **Exploit Scenario:** Previous escaping handled `&`, `<`, and `>`, leaving `"` and `'` unescaped in HTML and leaving `\r`/`\n` control characters unstripped in plaintext subjects/bodies (allowing multi-line spoofing inside email copy).
- **Fix Applied:**
  - Added `public.escape_html(text)` (`IMMUTABLE`, `SET search_path = ''`, `REVOKE ALL` from `PUBLIC, anon, authenticated`) escaping `&`, `<`, `>`, `"`, and `'`.
  - Normalized every user-controlled string (`display_name`, `requester_name`, `origin`, `destination`, `intro_note`, etc.) with `regexp_replace(..., '[[:cntrl:]]+', ' ', 'g')` and passed all HTML-interpolated fields through `public.escape_html(...)`.

### HIGH-03 — ReDoS & Unbounded Input in J.A.R.V.I.S. Natural-Language Ride Parser
- **Attack Surface:** Client-side NLP parser (`src/assistant/rideParser.ts`) and TF-IDF classifier (`src/assistant/classifier.ts`).
- **Exploit Scenario:** `parseRideUtterance()` used `/\b(?:from\s+)?([a-z0-9\s/().-]+?)\s+(?:to|->|se)\s+([a-z0-9\s/().-]+?)(?:\s+(?:on|at|...)\b|$)/i`, where nested whitespace/optional groups could trigger backtracking on crafted multi-kilobyte strings pasted into the J.A.R.V.I.S. chat box.
- **Fix Applied:**
  - Replaced `fromToMatch` in [src/assistant/rideParser.ts](src/assistant/rideParser.ts) with `extractRoutePairLinear()`, which splits linearly around `' -> '`, `' to '`, and `' se '` with bounded 80-char slices and zero nested quantifiers.
  - Enforced a hard `400`-character input cap (`MAX_ASSISTANT_INPUT_CHARS` / `MAX_PARSER_INPUT_CHARS`) across `classifyMessage()`, `normalizeText()`, and every exported parser in `rideParser.ts`.

### MEDIUM-01 — `SECURITY DEFINER` `search_path` Hygiene & Internal Secret Revocations
- **Attack Surface:** Postgres `SECURITY DEFINER` trigger functions and `public.private_email_config`.
- **Exploit Scenario:** `notify_*` functions included `pg_catalog` at the end of `search_path` without `pg_temp` explicitly positioned last, and newly created trigger/helper functions inherit default `PUBLIC` `EXECUTE` unless explicitly revoked.
- **Fix Applied:**
  - Explicitly ran `REVOKE ALL ON TABLE public.private_email_config FROM PUBLIC, anon, authenticated;` alongside RLS.
  - Standardized `SET search_path TO 'pg_catalog', 'public', 'net', 'extensions', 'pg_temp'` on `notify_new_ride_request`, `notify_request_accepted`, `notify_on_ride_message`, `notify_admin_bug_report`, and `notify_push_on_ride_request`.
  - Explicitly revoked `EXECUTE` from `PUBLIC, anon, authenticated` on `escape_html`, `try_consume_daily_email_quota`, all `notify_*` triggers, `enforce_*` triggers, and `purge_expired_rides`.

### MEDIUM-02 — Push Endpoint URL Userinfo / Port Spoofing & Unvalidated Edge Function UUIDs
- **Attack Surface:** `public.push_subscriptions` and `supabase/functions/send-push/index.ts`.
- **Exploit Scenario:** A push endpoint containing `@` userinfo (e.g., `https://attacker@fcm.googleapis.com/...`) or an explicit custom port could confuse naive URL parsers, and non-UUID event IDs sent to `send-push` caused unnecessary Postgres lookups before failing.
- **Fix Applied:**
  - Tightened `push_subscriptions_https_host_check` and `enforce_push_subscription_rules()` to reject `@` (`endpoint !~ '@'`), disallow explicit `:port`, and cap stored push subscriptions at `5` per user (pruning oldest).
  - Updated [supabase/functions/send-push/index.ts](supabase/functions/send-push/index.ts) `isAllowedPushEndpoint()` to require `!parsed.username && !parsed.password && parsed.port === ''`, and added `isValidUuid()` validation returning HTTP `400` on malformed IDs.

### MEDIUM-03 — Feedback Spam Limits & Missing Content Security Policy (`index.html`)
- **Attack Surface:** `public.bug_reports`, `public.feature_suggestions`, and browser XSS/injection surface.
- **Exploit Scenario:** Bug/suggestion caps of `10/day` were higher than necessary, students could not audit their own submitted bug reports if desired, and `index.html` lacked a `<meta http-equiv="Content-Security-Policy">` defense-in-depth layer.
- **Fix Applied:**
  - Reduced per-user daily caps in `enforce_bug_report_rules()` and `enforce_feature_suggestion_rules()` from `10` to `5` per 24 hours.
  - Updated `bug_reports` `SELECT` policy so students can read only their own rows (`auth.uid() = user_id AND is_campus_student()`) while `is_bug_admin()` retains sole access to view all, `UPDATE`, and `DELETE`.
  - Added `<meta http-equiv="Content-Security-Policy" ...>` to [index.html](index.html) restricting scripts to `'self'` + Google GSI (`https://accounts.google.com/gsi/client`), connections to `'self'` + `*.supabase.co` + `accounts.google.com`, `object-src 'none'`, `base-uri 'self'`, and `form-action 'self'`.

---

## Verified Existing Protections (Confirmed Intact)

- **Auth & Domain Gate:** `is_campus_student()` and `is_bug_admin()` require `app_metadata ->> 'provider' = 'google'`, `user_metadata ->> 'email_verified' = true`, non-anonymous `auth.uid()`, and exact `@hyderabad.bits-pilani.ac.in` match. Zero `anon` table grants or `anon` RPC execute permissions exist.
- **Immutable Identity & Gender Isolation:** `profiles` triggers lock `gender`, `user_id`, `email`, `program_code`, and `admission_year`; `rides` RLS filters `Female Only` / `Male Only` server-side; `create_ride` derives `display_name` from `profiles`, bounds `seats_available` (`1..8`), `flexibility_mins` (`15..360`), and max 3-month future date.
- **Private Chat & Auto-Expiry:** `ride_messages` RLS strictly restricts `SELECT`/`INSERT` to accepted participants of non-hidden rides within 2 hours after ride expiry; `purge_expired_rides()` deletes expired rides and cascades requests/messages.
- **Client & Service Worker Hygiene:** Static secret/XSS scan across `src/`, `public/*.js`, and `index.html` found 0 occurrences of `service_role`, private VAPID/webhook secrets, admin email strings, `signInWithOAuth`, `dangerouslySetInnerHTML`, `document.write`, or `eval`. `public/push-sw.js` constrains `notificationclick` navigation strictly to `self.location.origin` + `/BPHC-Cab-Pool/`.

---

## Supabase Security Advisor Notes (Remaining Platform Lints)

Running Supabase Security Advisor after `032_redteam_security_hardening` and deploying `send-push` (v6) showed zero RLS errors:
1. **`rls_enabled_no_policy` (`INFO`, 5 tables):** `private_email_config`, `chat_email_cooldowns`, `ride_post_audit`, `ride_request_audit`, and `email_dispatch_audit` intentionally have RLS enabled with zero client policies and zero privileges for `PUBLIC`, `anon`, and `authenticated`.
2. **`authenticated_security_definer_function_executable` (`WARN`, 2 functions):** `create_ride(...)` and `is_bug_admin()` are intentional client RPCs called by authenticated campus users with internal JWT/identity checks.
3. **`extension_in_public` (`pg_net`):** `pg_net` has `extrelocatable = false` in PostgreSQL, so it remains in `public`.
4. **`auth_leaked_password_protection`:** Optional Supabase Dashboard Auth toggle (password auth is unused because login uses Google OAuth / `signInWithIdToken` only).

---

## Live Deployment & Verification Status

- **Supabase SQL Migration:** `032_redteam_security_hardening` is applied live on project `axwmfvbecwczeabpwigk`.
- **Supabase Edge Function:** `send-push` is deployed live at **version 6** (`ACTIVE`, `verify_jwt: false`) via Supabase MCP.
- **Internal Config Secrets:** All 4 keys in `public.private_email_config` (`apps_script_secret`, `apps_script_url`, `push_function_url`, `push_webhook_secret`) are confirmed `CONFIGURED` (zero placeholder values).
- **Remaining Action (GitHub Pages):** Commit and push your local repo changes to `main` whenever you are ready to publish the updated frontend build.
