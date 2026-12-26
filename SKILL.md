---
name: MusicAssistant
version: 1.0.0.0
description: "Controls the home Music Assistant server via one CLI (Tools/MusicAssistant.ts): search music sources such as Apple Music, playlists, library, favorites, now playing, playback and speaker groups on home speakers such as Sonos. USE WHEN music assistant, apple music, itunes, play on sonos, play music in the kitchen, speel muziek, zet muziek aan, play in two rooms, group speakers, add to my library, make a playlist and play it at home, my playlists, what's playing at home, pause the music, next track, speaker volume. NOT FOR Spotify account actions (Spotify), music taste or recommendations (Music), generating songs, editing audio (AudioEditor)."
metadata:
  short-description: "Search music, manage playlists and library, and play on home speakers through Music Assistant."
evals:
  pending: "bun test ./skills/MusicAssistant runs against a fake server. Live 2026-12-21 and 2026-12-26 against Music Assistant 2.11.1 with Apple Music and Sonos: status, players, search, playlists, create-playlist, add-tracks and remove-track (on a Music Assistant playlist), playlist-tracks, recent, play, queue, next, pause, volume, group, ungroup, prev, autoplay (reading and setting it), now-playing, saved-tracks, favorite, add-to-library. Owed live: add-tracks to an Apple Music playlist."
---

# MusicAssistant

Searches the principal's music sources and plays on the home speakers through `Tools/MusicAssistant.ts`, a CLI that calls the HTTP API of a Music Assistant server on the home network. Music Assistant holds the logins of the sources (Apple Music and others); this skill holds only a Music Assistant token.

```bash
bun ~/.claude/skills/MusicAssistant/Tools/MusicAssistant.ts <command> [flags]   # --help for the full list
```

## Ideal State

- Every requested change (playlist, library, favorite, playback, volume, speaker group) is made through the CLI by uri or id, and the state read back afterwards matches the request.
- Music plays only on the speaker the principal named or the default in Config.md.
- A missing token, an expired source login and an unavailable speaker are each reported as that cause, with the fix from Setup.md.

## Intent Routing

| Intent | Trigger | File |
|--------|---------|------|
| **Manage** | search, playlists, library, favorites, now playing, play, pause, next, volume, group speakers | `Intents/Manage.md` |

| File | Read when |
|------|-----------|
| `Setup.md` | first-time setup, a refused token, or an expired source login |
| `Tools/` | `MusicAssistant.help.md` is the flag reference (same as `--help`); `MusicAssistant.test.ts` holds the tests |

## Data & Config

`LIFEOS/USER/CUSTOMIZATIONS/SKILLS/MusicAssistant/Config.md` holds the server address (`Server:`), an optional default speaker (`Player:`) and an optional default source (`Source:`). The token is `MUSIC_ASSISTANT_TOKEN` in `~/.claude/.env`; only its name appears here. First-time setup: [Setup.md](Setup.md).

## Gotchas

- **The Apple Music login inside Music Assistant expires after 180 days** and is renewed by hand there, per the Music Assistant docs. The token of this skill is separate and keeps working, so `players` can succeed while `search` fails.
- **Music Assistant cannot create a playlist in Apple Music** (2.11.1: the source lacks the `playlist_create` feature and the server refuses, seen live 2026-12-21). `create-playlist` makes one inside Music Assistant instead: it plays at home but does not show in the Apple Music app. For a list on the phone, the principal makes an empty playlist in the Apple Music app; once it shows in `playlists`, `add-tracks` can fill it.
- **Only playlists the principal made can be changed.** Apple's own and shared playlists are read-only (Music Assistant docs); `playlists` shows which is which.
- **`play --uri` keeps the old queue.** The new music goes in front and the rest of the old queue plays after it (seen live 2026-12-21). `--mode replace` clears the queue first.
- **The server leaves a speaker that cannot join a group out with only a warning** (API docs). `group` checks beforehand and reads the members back; each speaker keeps its own volume.
- **When the queue ends, Autoplay adds more music.** It is on by default in Music Assistant, and by default picks tracks similar to what was just played (Music Assistant docs). It starts only after the whole queue, an older queue behind a `play` included; `autoplay` shows and changes it.
- **A playlist made seconds ago can refuse tracks** with "no longer available on any provider" (seen live 2026-12-21). `add-tracks` tries again by itself.
- **`add_playlist_tracks` answers before the tracks are in.** It returns a background task; the CLI waits for it and counts the playlist again.

## Examples

**Example 1: play something**
```
User: "play some Example Band in the kitchen"
→ Manage intent
→ search --type artist, then play --player Kitchen --uri <uri>; now-playing confirms it
```

**Example 2: two rooms**
```
User: "play on in the kitchen and the garden"
→ Manage intent
→ group --player Kitchen --with Garden, then play --player Kitchen; both speakers show the same track
```

**Example 3: build a playlist**
```
User: "make a playlist of these ten songs"
→ Manage intent
→ create-playlist, one search per song, add-tracks; songs without a clear match are named and left out
```
