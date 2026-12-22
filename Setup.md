# MusicAssistant

Status: `bun ~/.claude/skills/MusicAssistant/Tools/MusicAssistant.ts status` · optional

## What it does

It searches your music sources, manages your playlists and library, and plays music on your home speakers, in one room or in several. It talks to a Music Assistant server on your own network, and that server holds the logins for your sources. For Apple Music you need a paid subscription. You do not need an Apple developer account.

## Fill in

`LIFEOS/USER/CUSTOMIZATIONS/SKILLS/MusicAssistant/Config.md`:

```markdown
# MusicAssistant Config

Server: http://music-assistant.example:8095
Player: Kitchen
Source: apple_music
```

`Player:` is optional. It names the speaker to use when a request does not name one. `Source:` is optional too. It keeps `search` to one music source, using the name that `status` shows. Without it, every source is searched.

## Accounts and secrets

1. A running Music Assistant server (`https://www.music-assistant.io/installation/`), with at least one music source added. For Apple Music, see `https://www.music-assistant.io/music-providers/apple-music/`. That login expires after 180 days, and you renew it there.
2. A token. In Music Assistant, open Settings, then Profile, then Security. Under "Long-lived access tokens", choose "Create new token".
3. Store the token from your own terminal. The command asks for the value, so it stays out of your shell history:

```bash
bun ~/.claude/LIFEOS/TOOLS/Secrets.ts set MUSIC_ASSISTANT_TOKEN
```

## Prove it works

```bash
bun ~/.claude/skills/MusicAssistant/Tools/MusicAssistant.ts status
```

It prints the account you are logged in as and one line per music source. If it says `token refused`, the token is wrong or has been revoked. If it says `source is not available`, the login for that source in Music Assistant may have expired.
