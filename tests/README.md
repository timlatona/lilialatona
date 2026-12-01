# Tests

End-to-end checks for the wish list. They open the real page in a headless Chromium and click through it as Lilia, Tim, a family member and a stranger would, against a **stand-in for Firebase** (`tests/mock/`) that applies the same kind of permission rules as the real database. Nothing touches the real database or the real Google sign-in.

```
npm install
npx playwright install chromium
npm test
```

It takes about two minutes. It prints `PASS`/`FAIL` for each check and exits with an error if any fail. Screenshots from a few steps are saved to `tests/.out/` (not committed).

## What the stand-in does
- `mock/firebase-auth.js`: signs in whoever the test says (`mockUser` in the page's localStorage), no Google.
- `mock/firebase-database.js`: an in-memory database kept in localStorage, enforcing who can read and write what (owners, listed family, strangers).
- `mock/firebase-app.js`: a stub.

## When something changes
- **Rules in `firebase/database.rules.json` change:** update `mock/firebase-database.js` to match, or the tests will not notice a rules mistake.
- **A new screen or feature:** add checks to the end of `wishlist.test.js` before the final "no page errors" check. Helpers at the top (`as(user)`, `ok(condition, message)`) do most of the work.
- **A check fails only sometimes:** the tests wait for the page with short fixed pauses. Raise the pause, not the test's patience, and say why in a comment.
