# Update prompt: design

Approved 2026-12-24.

## Intent
When Google Play has a newer Budgy than the one installed, the app says so on opening. The user picks **Update** or **Later**.

## Behaviour
- **Check:** on app open and on return to the app, ask Google Play through Android's in-app updates feature.
- **Message:** an alert, "Update available", with Later and Update. English and Arabic.
- **Update:** opens Budgy's Google Play page.
- **Later:** closes the message. It comes back after 1 day, or sooner if an even newer build is out.
- **Timing:** only once the app is unlocked and no welcome or What's new deck is open. Never two at once.
- **Silent cases:** not Android, no connection, not installed from Play, or any failed check.

## Non-goals
Forced updates, downloading inside the app, iOS, any change to the release steps.

## Approaches
1. **Ask Google Play, own alert, open the Play page (picked).** Nothing to do per release, works for closed testers. Adds `@capawesome/capacitor-app-update` 8.x (matches Capacitor 8).
2. **Latest version number on our own server.** Must be updated every release, and could announce a build before Play offers it.
3. **Google's own in-app update screen.** Saves a tap, but adds a second Google prompt after ours.

## Limits
- Shows only for builds released after the first one that contains it.
- A full test needs a Play-installed copy with a newer build available; before that, Play's answer is simulated.

## Left to the builder
File layout, storage key names, exact wording.
