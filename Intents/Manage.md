# Manage

One request on a music source or a home speaker, carried out and read back.

## Ideal State

- A requested playlist exists, the answer says whether it lives in the music service or only in Music Assistant, and it holds the recording `search` returned for each requested song, confirmed with `playlist-tracks`.
- A song without a match, or with several plausible ones, is reported by name with the candidates and is not added.
- After a playback request, `now-playing --player <name>` shows the requested music on the requested speaker, and the answer says so.

## Anti-criteria

- Never starts, stops or changes the volume of a speaker the principal did not name, unless it is the default in Config.md.
- Never passes a song or playlist name where a command takes a uri or id.
- Never reports a change as done from the command's "sent" line alone.
- Never reads, prints or asks for the token in the conversation.

## Evals

- compiled: Assay checks every output against the Ideal State and Anti-criteria above.

## Tool contract

```bash
bun ~/.claude/skills/MusicAssistant/Tools/MusicAssistant.ts <command> [flags]
```

`--json` gives raw output. Exit 1 is wrong input or missing setup, exit 2 a server or API error.

### Intent-to-Flag Mapping

| User says | Command | Effect |
|---|---|---|
| "find X" | `search --query "X" [--type track\|album\|artist\|playlist] [--source apple_music]` | uris from the default source, or the one named |
| "my playlists" | `playlists [--query "X"]` | names and ids |
| "make a playlist" | `create-playlist --name "X"`, then `add-tracks --id <id> --uris <uri,uri>` | new playlist, stored where the command's output says |
| "take X off the playlist" | `playlist-tracks --id <id>`, then `remove-track --id <id> --uri <uri>` | one track removed; a copy already queued on a speaker stays there |
| "save this", "I love this" | `add-to-library --uri <uri>`, `favorite --uri <uri>` | library or favorite |
| "play X in the kitchen" | `play --player Kitchen --uri <uri>` | plays now; the rest of the old queue follows |
| "play only X", "stop the old queue" | `play --player Kitchen --uri <uri> --mode replace` | clears the queue, then plays |
| "play X next", "add X to the queue" | `play --mode next`, `play --mode add` | leaves the current song playing |
| "something like X" | `play --uri <uri> --radio` | similar music |
| "pause", "continue", "skip", "back" | `pause`, `play`, `next`, `prev` | on one speaker |
| "play in the kitchen and the garden" | `group --player Kitchen --with Garden`, then `play --player Kitchen` | in sync; `ungroup --player Garden` ends it |
| "does it keep playing after the list?" | `autoplay --player Kitchen`, `--set on` or `--set off` | more music when the queue ends; the source is a player setting in Music Assistant |
| "softer", "volume 30" | `players` for the current level, then `volume --percent 30` | one speaker |
| "what's playing?" | `now-playing` | every speaker that plays |
