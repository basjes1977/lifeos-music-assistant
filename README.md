<p align="center">
  <img src="assets/banner.svg" alt="lifeos-music-assistant: Apple Music, Sonos and more in LifeOS, through Music Assistant" width="100%">
</p>

<div align="center">

**A LifeOS skill that searches, builds playlists and plays music on your speakers, through Music Assistant**

[![CI](https://github.com/basjes1977/lifeos-music-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/basjes1977/lifeos-music-assistant/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/basjes1977/lifeos-music-assistant?style=flat&label=License&color=60A5FA)](./LICENSE)
[![For LifeOS](https://img.shields.io/badge/for-LifeOS-8B5CF6?style=flat)](https://github.com/danielmiessler/LifeOS)
[![Tested with](https://img.shields.io/badge/LifeOS-10.0.215.1_%7C_10.0.311.1-22C55E?style=flat)](./.github/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Bun](https://img.shields.io/badge/Bun-14151A?style=flat&logo=bun&logoColor=white)](https://bun.sh)
[![Buy me a coffee](https://img.shields.io/badge/Buy_me_a_coffee-FFDD00?style=flat&logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/basjes)

**[Setup](./Setup.md)** · **[CLI reference](./Tools/MusicAssistant.help.md)** · **[Skill](./SKILL.md)**

</div>

---

A [LifeOS](https://github.com/danielmiessler/LifeOS) skill for [Music Assistant](https://www.music-assistant.io/). Your assistant can search for music, manage playlists and play on the speakers in your house.

LifeOS already has a Spotify skill. I wanted the same for Apple Music, and Music Assistant turned out to be the easy way in: it holds the Apple Music login, so you do not need an Apple developer account. The skill also works with the other music sources in Music Assistant, and with any speaker it can control. I use it with Sonos.

This is a community add-on. It is not part of LifeOS or Music Assistant.

## What you can ask

- "Play some Example Band in the kitchen."
- "Keep playing in the kitchen, and add the garden."
- "Make a playlist of these ten songs."
- "Take that song off the playlist."
- "What's playing?"
- "Set the garden to 20."

Behind this is one command-line tool, which you can also run yourself:

```bash
bun Tools/MusicAssistant.ts search --query "example song" --type track
bun Tools/MusicAssistant.ts play --player Kitchen --uri <uri> --mode replace
bun Tools/MusicAssistant.ts group --player Kitchen --with Garden
```

All commands are in [Tools/MusicAssistant.help.md](./Tools/MusicAssistant.help.md).

## Install

You need LifeOS 10, [Bun](https://bun.sh) and a running Music Assistant server. I tested with LifeOS 10.0.215.1 and 10.0.311.1. It does not work with version 8, which lacks a function the tool needs.

```bash
git clone https://github.com/basjes1977/lifeos-music-assistant.git ~/.claude/skills/MusicAssistant
```

Keep it in that folder, because the tool loads two functions from the LifeOS install around it. After that, [Setup.md](./Setup.md) explains where to put the server address and the token.

## Things to know before you start

- Music Assistant 2.11.1 cannot create playlists in Apple Music. A new playlist then stays in Music Assistant: you can play it at home, but you will not see it in the Apple Music app. The tool tells you where it put the playlist.
- The skill can add a song to your library or favourites, but it cannot take it out again. You do that in Music Assistant.
- According to the Music Assistant docs, the Apple Music login expires after 180 days. You renew it in Music Assistant.
- `play` puts the new music in front of your old queue and leaves the rest of that queue in place. Add `--mode replace` if you want to clear it.
- The tool sends your token only to the server address in your Config.md and never prints it. With an `http://` address the token is not encrypted on the way, so only do that on your own network.

## Testing

The tests use a fake server and run in a clean copy of LifeOS:

```bash
sh scripts/test-in-lifeos.sh
```

I have used the skill on one setup so far: Music Assistant 2.11.1 with Apple Music and Sonos speakers. Every command works there. The one thing I have not tried is adding songs to a playlist that lives in Apple Music itself. What changed per version is in the [changelog](./CHANGELOG.md).

## Related projects

- [lifeos-imap](https://github.com/basjes1977/lifeos-imap): use any IMAP mailbox in LifeOS.
- [lifeos-container](https://github.com/basjes1977/lifeos-container): run LifeOS in a Docker container.

## Licence

[MIT](./LICENSE)
