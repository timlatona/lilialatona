# Lists for other people

Everyone signs in at `lilialatona.com/wishlist`. The page shows their own list first, and a menu under the heading switches to any other list they're on. (`lilialatona.com/<short name>` also works as a shareable link.)

## One-time setup
1. Firebase console, **buzr-71cd8** project, Realtime Database, **Rules**.
2. Paste the contents of `firebase/database.rules.compact.json` (no spaces, easiest on a phone) and **Publish**. It keeps all of Lilia's rules and adds `lists` and `memberships`.
3. Sign in to the wish list as latona@gmail.com, scroll to **New list**, and press **Show Lilia's list in her family's menus** (do this again if you add family for Lilia later).

## Creating a list
At the bottom of the page, under **New list** (only you see it): their name, a short name, pronoun, birthday, their Google email, who the organizers are, and what they call them. Press **Create list**.

Then switch to the new list in the menu and add people under **Who can see the list**. Being on one list gives no access to another, and only owners see who is on a list.

## Good to know
- The person a list is for never sees who is picking what on it. The database itself doesn't hide it (same as Lilia's list), so don't give them the Firebase console.
- Organizers see the picks and can Reveal. The person the list is for can't be their own organizer.
- Lilia's one-time photo and deck imports exist only on her list.
