# One site, many wish lists (design for #20)

Status: proposal, nothing built yet. Needs Tim's OK on the decisions at the bottom.

## Goal
Lilia's wish list and Cynthia's wish list run from one codebase and one Firebase project, so every feature we build (ranking, reveal, Only mine, ...) reaches both automatically. Tim creates lists; each list has its own owner, family and surprise rules.

## Decisions already made
- Cynthia's data moves into Lilia's Firebase project (copied, not moved; her old project keeps running until we've checked the copy).
- One site, one address per list.
- Only Tim creates new lists.

## What changes

### 1. Where the data lives
- Lilia's list stays exactly where it is (`items/`, `profile/`, `access/`). Nothing of hers is migrated, so there is no risk to it.
- Every other list lives under `lists/<id>/` with the same shape: `lists/cynthia/items`, `lists/cynthia/profile`, `lists/cynthia/access`, plus `lists/cynthia/meta`.
- `meta` holds what is hard-coded today: the list's name, who owns it, which email is the surprise person (the one who must not see claims), her birthday and the occasions for the countdowns, and the accent color.
- The page asks one question at startup, "which list am I?", and prefixes every database path with `lists/<id>/` (or nothing for Lilia). The rest of the page code does not change.

### 2. Addresses
- `lilialatona.com/wishlist` keeps working, unchanged, for Lilia.
- Cynthia's list is `lilialatona.com/cynthia`. Later lists are `lilialatona.com/<name>`.
- `cynthiamarias.com` becomes a redirect to that address. Easiest is a Cloudflare redirect rule (you already have the account), so her old repo can be retired.
- Each list folder is a tiny page that says "I am list X" and loads the shared app. To make that possible, the big inline script moves out of `wishlist/index.html` into one shared file. This is the biggest piece of work (a refactor, no visible change), and the tests cover it.

### 3. Database rules
- A new `lists/$list` block, alongside the current rules, which stay untouched.
- Owners and family come from the list's own `meta/owners` and `access/emails` instead of hard-coded email addresses.
- Same safety rule as today: exact email strings only, with every spelling listed (e.g. both of Cynthia's Gmail addresses), never "normalize the dots".
- Tim is an owner of every list by default.
- This needs one more paste of rules into the Firebase console (I'll supply the no-space version). Until it is pasted, new lists will not load.
- As today, hiding claims from the surprise person is done by the page, not by the rules.

### 4. Moving Cynthia's data
1. Export her Realtime Database from her project as JSON.
2. Import it under `lists/cynthia/` in Lilia's project.
3. Her family signs in again at the new address (accounts are per project, so this is unavoidable and takes one tap each).
4. Caveat: claims are tied to the claimer's old account id, so a claim made in the old project would show as "someone else's" after the move. Her list is new and nearly empty, so I expect none or very few. I'll check the count before moving and re-enter any by hand.
5. Run both in parallel for a few days, then switch the redirect on and archive the old project.

### 5. Creating a list
Version one: I give you a small block to paste into the Firebase console (name, owner email, surprise email, birthday). A button inside the site can come later if you make lists often.

## Order of work
1. Move the script into a shared file, load it from `wishlist/` (no visible change; all tests must stay green).
2. Add the list id and `meta`; prefix paths; update the tests (a second list in the mock).
3. New rules; you paste them; I test with a throwaway list.
4. Bring Cynthia's list up to Lilia's features (this happens for free once she is on the shared code).
5. Copy her data, parallel run, then redirect `cynthiamarias.com`.

Each step is its own pull request. Lilia's page is touched only in steps 1 and 2, and only internally.

## Risks
- The refactor in step 1 touches everything; the 300+ tests are the safety net.
- A rules mistake could expose one list to another list's family. Mitigation: rules tests with two lists in the mock before you paste anything.
- Anyone on both lists needs an entry on each (access is per list). That is fine for a handful of relatives.

## Questions for Tim
1. Cynthia's birthday and anything she wants counted down (Christmas, anniversary?).
2. Should "family" be per list (recommended), or one shared family across all lists?
3. Is a one-time re-sign-in for her family acceptable?
4. OK to use a Cloudflare redirect for `cynthiamarias.com`?
