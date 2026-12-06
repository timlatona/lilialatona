# One site, many wish lists (design for #20)

Status: proposal, nothing built yet. Updated after Tim's answers: Cynthia's site stays where it is (no data move, no redirect). The goal is now the ability to create lists for other people.

## Goal
Lilia's wish list and Cynthia's wish list run from one codebase and one Firebase project, so every feature we build (ranking, reveal, Only mine, ...) reaches both automatically. Tim creates lists; each list has its own owner, family and surprise rules.

## Decisions made
- Family access is per list.
- Only Tim creates new lists.
- Cynthia's site (cynthiamarias.com, her own Firebase project) stays as it is. Moving her later stays possible but is not part of this work.
- Re-sign-in for a new list's family is fine (they sign in once at the new address).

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

### 4. Cynthia (optional, later)
Nothing to do now. If she ever wants to move: export her database JSON, import it under `lists/cynthia/`, and redirect her domain. Her family would sign in once at the new address.

### 5. Creating a list
Version one: I give you a small block to paste into the Firebase console (name, owner email, surprise email, birthday). A button inside the site can come later if you make lists often.

## Order of work
1. Move the script into a shared file, loaded from `wishlist/` (no visible change; all tests must stay green).
2. Add the list id and `meta`; prefix paths; update the tests (a second list in the mock).
3. New rules; you paste them; I test with a throwaway list.
4. Create-a-list: the block to paste (or a button later), a first real new list for someone, with its own birthday and countdowns.

Each step is its own pull request. Lilia's page is touched only in steps 1 and 2, and only internally.

## Risks
- The refactor in step 1 touches everything; the 300+ tests are the safety net.
- A rules mistake could expose one list to another list's family. Mitigation: rules tests with two lists in the mock before you paste anything.
- Anyone on both lists needs an entry on each (access is per list). That is fine for a handful of relatives.

## Open
- Who is the first new list for, and when is their birthday? (Only needed at step 4.)
- Cynthia's birthday (March 30) is noted in case she moves later.
