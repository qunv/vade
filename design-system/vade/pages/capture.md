# Popup & Smart Capture — Page contract

Inherits [DESIGN.md](../../../DESIGN.md) and the [implementation reference](../MASTER.md). Current verification: [UI_REVAMP_QA.md](../../../docs/product-design/UI_REVAMP_QA.md).

- Popup starts with a focused capture field, optional sense/meaning/note and one Save action; Study/Library are quiet shortcuts.
- App/popup sign-in and optional Google/Apple SSO retain their existing account/security flow and busy/error behavior.
- Signed-out app and popup always offer Create account below Sign in, with a return path. Signup collects name/email/password and returns to Sign in with email retained, password cleared and a success message. Duplicate/invalid/offline errors stay in the form; signup never stores credentials or implies an authenticated session.
- If an old worker cannot handle a request from the updated UI, show a localized reload notice with an explicit Reload Vade action. Do not automatically reload, retry signup, persist the password or clear local settings/outboxes.
- Preview failure never blocks Save; persist to the existing outbox before reporting local success. Distinguish duplicate, saved, pending and failure.
- Smart Capture stays in an isolated shadow root with paper/ink semantic tokens, system font and shared theme preference. Do not expose extension font files to host pages or add web-accessible resources/permissions for styling.
- Bubble stays within viewport edges; preserve outside-dismiss, keyboard selection, Escape/return focus and host-page event resilience.
- Privacy controls operate before capture/outbox writes. Save does not begin FSRS. Session tokens stay in session storage.
- Cases: sign-in, ready/preview, saved, preview failure, pending offline, retry; real Chrome runtime/resilience and `qa.spec.ts` verify contracts.
