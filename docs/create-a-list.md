# Creating a wish list for someone

Each list has its own address, `lilialatona.com/<name>` (letters, numbers and dashes, 2 to 30 characters), and its own owners, family and items. Only Tim (latona@gmail.com) can create a list. Lilia's list is the original and stays at `lilialatona.com/wishlist`.

## One-time setup (done once, not per list)
1. Open the Firebase console for the **buzr-71cd8** project, Realtime Database, **Rules**.
2. Paste the contents of `firebase/database.rules.compact.json` (the no-spaces copy, easiest on a phone) over the existing rules and **Publish**. It keeps all of Lilia's rules and adds a `lists` section.

## For each new list
1. In the Firebase console, Realtime Database, **Data**: add a child named `lists`, and inside it a child named after the list (for example `tim`).
2. On that list's node, use the three-dot menu, **Import JSON**, and choose a file like the one below, saved as `meta.json`. Make sure it lands at `lists/<name>/meta`. (Or add the fields by hand.)
3. Open `lilialatona.com/<name>`, sign in, and use "Who can see the list" at the bottom to add family.

## What goes in `meta`
Emails are written with a comma instead of each dot (`name@gmail,com`), exactly as typed in the person's Google account.
- `name`, `obj`, `poss`: the person's name and how to refer to them in sentences ("Show him...", "his birthday"). Use `them` and `their` if you prefer.
- `owners`: can add and edit wishes and manage who sees the list.
- `organizers`: see who is picking what and press Reveal. Never the list's own person.
- `surpriseFor`: the list's own person, who never sees who is picking what.
- `organizerLabel`: what the list's person calls the organizer ("Ask Cynthia to reveal...").
- `birthday`: month is 0 to 11 (January is 0), so March 21 is `{ "month": 2, "day": 21 }`.

## Example: Tim's list (`lilialatona.com/tim`)
```json
{
  "name": "Tim",
  "obj": "him",
  "poss": "his",
  "organizerLabel": "Cynthia",
  "surpriseFor": "latona@gmail.com",
  "owners": {
    "latona@gmail,com": true,
    "cynthiamarias@gmail,com": true,
    "cynthia,marias@gmail,com": true
  },
  "organizers": {
    "cynthiamarias@gmail,com": true,
    "cynthia,marias@gmail,com": true
  },
  "birthday": { "month": 2, "day": 21 }
}
```
Use whichever Gmail spelling each person really signs in with; list both if unsure.

## Good to know
- The page hides who is picking what from the list's own person, but the database does not (as with Lilia's list), so don't hand the console to them.
- A list's wishes, people and settings are separate from every other list's; being on one list gives no access to another.
- Lilia's one-time photo and deck imports only exist on her list.
