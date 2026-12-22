# MusicAssistant.ts

Same text as `--help`.

```
MusicAssistant.ts: music sources and speakers through a Music Assistant server

USAGE: bun MusicAssistant.ts <command> [flags]   (--json on any command for raw output)

  status                                   Login and the music sources
  players                                  Speakers: name, state, volume, id
  search --query <q> [--type track|album|artist|playlist] [--source <name>] [--limit N]
  playlists [--query <q>] [--limit N]      Playlists in the library (name + id)
  playlist-tracks --id <playlistId> [--limit N]
  create-playlist --name <name> [--source <name>]   In the source when it can create one, else in Music Assistant
  add-tracks --id <playlistId> --uris <uri,uri,...>
  remove-track --id <playlistId> --uri <uri>   The uri as playlist-tracks shows it
  saved-tracks [--favorites] [--limit N]   Songs in the library
  favorite --uri <uri>                     Mark as favorite
  add-to-library --uri <uri>
  recent [--limit N]                       Recently played
  now-playing [--player <name|id>]         What plays, on one speaker or everywhere
  queue --player <name|id> [--limit N]
  play --player <name|id> [--uri <uri>] [--mode play|replace|next|add] [--shuffle] [--radio]
                                           play keeps the rest of the old queue behind it; replace clears it
  pause | next | prev --player <name|id>
  volume --percent <0-100> --player <name|id>
  autoplay --player <name|id> [--set on|off]   Whether more music follows when the queue ends
  group --player <name|id> --with <name|id,...>   Play in sync with the first speaker
  ungroup --player <name|id>               Take one speaker out of its group

Without --player the Player: line in Config.md is used; without that line the command stops.
Without --source the Source: line in Config.md is used; without that line search covers every source.
Ids and uris come from search and playlists.
Exit codes: 0 success, 1 wrong input or missing setup, 2 server or API error.
```
