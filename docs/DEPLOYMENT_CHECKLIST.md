# Before and after every deployment of the web version

Do not deploy when a line of the first part is open.

## Before
- [ ] `python tools/checks/run.py unit server browser` ends with 0 failed; `docs/TEST_EXCEPTIONS.md` names no accepted failure.
- [ ] `python tools/checks/privacy.py` finds nothing in the commits that go to GitHub.
- [ ] The privacy page is still true: `tests/test_privacy_facts.py` here and `platform/account/tests/test_privacy_page.py` in the website pass, somebody has reviewed the page, and `LEGAL_REVIEWED` is `true` only after that.
- [ ] `TWIN_INTERNAL_URL` and `TWIN_PUBLIC_URL` are set for ArchiTwin Concept; afterwards send one test design to a test project of the Hub and open it there.
- [ ] No AI key and no `SPACIO_ENABLE_CLOUD_AI` in the server's `.env`.
- [ ] The account service is updated first, then ArchiTwin Hub and ArchiTwin Concept (they ask it for plans, refunds and signing out).
- [ ] The log of the account service has no line "PRICE DIFFERS" after its start: Paddle takes what our pages say.
- [ ] ArchiTwin Concept and the Hub's repository are updated together: the image of Concept is built by `platform/deploy/spacio.Dockerfile`, which copies `traces.py` since phase 6.
- [ ] The account service runs as **one** process (as `docker-compose` starts it). Its locks against a double checkout and against a payment during a deletion live in that process.
- [ ] The database of the account service gets its new columns and tables by itself at the first start. Nothing has to be typed; the backup made before the update is the way back.
- [ ] In Paddle, the notification destination sends all `subscription.*` events and `transaction.completed`. The sandbox walk in `platform/account/README.md` was done with a sandbox account.
- [ ] `SERVICE_KEY` was not changed. A new key makes the marks unreadable that stop a second gift of free credits after a deletion.
- [ ] A fresh backup of the server exists and can be opened.
- [ ] Before the update, open a project in a browser tab and leave it open. It is used to check the version notice afterwards.

## After
- [ ] Sign in, open a project, change it, see "Saved".
- [ ] Make a live link: one credit less, not two.
- [ ] The account button shows the balance, its menu the right price; at zero credits the window opens "See the plans"; Sign out works.
- [ ] Invite a second account with "Can view": it opens the project, shows "View only" and cannot save; then switch it to "Can edit".
- [ ] Open "Delete my account" with a test account: the page lists the projects of both apps. Type the word, then sign in again: the account is new and has no free credits.
- [ ] After going back to a backup of Concept or the Hub: `docker compose exec account python -m app.delete_again`, so that accounts deleted since then are deleted again.
- [ ] **Version notice.** `https://<concept>/api/version` gives another word than before the update. Change something in the tab that was left open, go to another tab and come back: "New version" appears within half a minute. Press Reload: the change is there and the notice is gone. (Tested in `tests/browser_new_version_playwright.js` and `tests/test_new_version.py`.)
- [ ] Only at the first update to a version with this notice: tabs from before it cannot show it. Do that update at a quiet hour and tell people who are signed in to reload.
