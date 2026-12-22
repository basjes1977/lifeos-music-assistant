#!/usr/bin/env bun
/**
 * MusicAssistant.ts: deterministic CLI for a Music Assistant server and the music sources in it.
 *
 * Server address: MUSIC_ASSISTANT_URL, else the `Server:` line in the skill's Config.md.
 * Auth: MUSIC_ASSISTANT_TOKEN (long-lived token) from ~/.claude/.env. The value is never printed.
 * Exit codes: 0 success, 1 user error, 2 server or API error.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getClaudeDir, loadSecrets } from "../../../LIFEOS/TOOLS/Paths.ts";

const HELP = "MusicAssistant.ts: music sources and speakers through a Music Assistant server\n\nUSAGE: bun MusicAssistant.ts <command> [flags]   (--json on any command for raw output)\n\n  status                                   Login and the music sources\n  players                                  Speakers: name, state, volume, id\n  search --query <q> [--type track|album|artist|playlist] [--source <name>] [--limit N]\n  playlists [--query <q>] [--limit N]      Playlists in the library (name + id)\n  playlist-tracks --id <playlistId> [--limit N]\n  create-playlist --name <name> [--source <name>]   In the source when it can create one, else in Music Assistant\n  add-tracks --id <playlistId> --uris <uri,uri,...>\n  remove-track --id <playlistId> --uri <uri>   The uri as playlist-tracks shows it\n  saved-tracks [--favorites] [--limit N]   Songs in the library\n  favorite --uri <uri>                     Mark as favorite\n  add-to-library --uri <uri>\n  recent [--limit N]                       Recently played\n  now-playing [--player <name|id>]         What plays, on one speaker or everywhere\n  queue --player <name|id> [--limit N]\n  play --player <name|id> [--uri <uri>] [--mode play|replace|next|add] [--shuffle] [--radio]\n                                           play keeps the rest of the old queue behind it; replace clears it\n  pause | next | prev --player <name|id>\n  volume --percent <0-100> --player <name|id>\n  autoplay --player <name|id> [--set on|off]   Whether more music follows when the queue ends\n  group --player <name|id> --with <name|id,...>   Play in sync with the first speaker\n  ungroup --player <name|id>               Take one speaker out of its group\n\nWithout --player the Player: line in Config.md is used; without that line the command stops.\nWithout --source the Source: line in Config.md is used; without that line search covers every source.\nIds and uris come from search and playlists.\nExit codes: 0 success, 1 wrong input or missing setup, 2 server or API error.";
const TOKEN_KEY = "MUSIC_ASSISTANT_TOKEN";
const TYPES = ["track", "album", "artist", "playlist"];
const MODES = ["play", "replace", "next", "add"];

export class CliError extends Error {
  constructor(message: string, readonly code: 1 | 2 = 1) { super(message); }
}

type Flags = Record<string, string | true>;
type Rpc = (command: string, args?: Record<string, unknown>) => Promise<any>;

export function parseFlags(argv: string[]): Flags {
  const flags: Flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith("--")) throw new CliError(`unexpected argument "${a}"; see --help`);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) { flags[a.slice(2)] = next; i++; } else flags[a.slice(2)] = true;
  }
  return flags;
}

export function parseConfig(text: string): { server?: string; player?: string; source?: string } {
  const line = (k: string) => text.match(new RegExp(`^${k}:[ \\t]*(\\S.*?)[ \\t]*$`, "m"))?.[1]?.replace(/^`|`$/g, "");
  return { server: line("Server"), player: line("Player"), source: line("Source") };
}

function str(flags: Flags, key: string): string {
  const v = flags[key];
  if (typeof v !== "string" || !v.trim()) throw new CliError(`--${key} needs a value`);
  return v.trim();
}

function int(flags: Flags, key: string, fallback: number | undefined, min: number, max: number): number {
  if (flags[key] === undefined && fallback !== undefined) return fallback;
  const n = Number(str(flags, key));
  if (!Number.isInteger(n) || n < min || n > max) throw new CliError(`--${key} must be a whole number from ${min} to ${max}`);
  return n;
}

function client(server: string, token: string): Rpc {
  let url: URL;
  try { url = new URL("/api", server); } catch { throw new CliError(`server address is not a URL: ${server}`); }
  if (!/^https?:$/.test(url.protocol)) throw new CliError(`server address must be http or https: ${server}`);
  return async (command, args = {}) => {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(30_000),
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ command, args }),
      });
    } catch (e) { throw new CliError(`cannot reach Music Assistant at ${url.origin}: ${(e as Error).message}`, 2); }
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* handled below */ }
    if (res.status === 401) throw new CliError(`token refused; create a new one and store it as ${TOKEN_KEY} (Setup.md)`, 2);
    if (!res.ok || data?.error_code !== undefined) throw new CliError(`${command}: ${data?.details || text || res.status}`, 2);
    if (text && data === null && text.trim() !== "null") throw new CliError(`${command}: unreadable answer`, 2);
    return data;
  };
}

/** Exact id, then exact name, then a part of the name that fits one speaker only. */
export function matchPlayer(players: any[], wanted: string): any {
  const w = wanted.toLowerCase();
  const byId = players.find((p) => p.player_id === wanted);
  if (byId) return byId;
  const exact = players.filter((p) => p.name?.toLowerCase() === w);
  const hits = exact.length ? exact : players.filter((p) => p.name?.toLowerCase().includes(w));
  if (hits.length === 1) return hits[0];
  const names = (hits.length ? hits : players).map((p) => `${p.name} (${p.player_id})`).join(", ");
  throw new CliError(hits.length ? `"${wanted}" fits several speakers: ${names}` : `no speaker "${wanted}"; available: ${names || "none"}`);
}

const artists = (t: any) => (t.artists ?? []).map((a: any) => a.name).join(", ");
const line = (t: any) => [t.name, artists(t), t.album?.name, t.uri].filter(Boolean).join(" | ");

export async function run(argv: string[], print: (s: string) => void, opt: { server?: string; player?: string; source?: string; token?: string; pollMs?: number }): Promise<void> {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "help" || cmd === "--help") return print(HELP);
  const flags = parseFlags(rest);
  if (!opt.server) throw new CliError("no server address; add a Server: line to Config.md (Setup.md)");
  if (!opt.token) throw new CliError(`${TOKEN_KEY} is not set (Setup.md)`);
  const rpc = client(opt.server, opt.token);
  const out = (data: unknown, human: () => string[]) => {
    if (flags.json === true) return print(JSON.stringify(data, null, 2));
    const lines = human();
    print(lines.length ? lines.join("\n") : "(nothing found)");
  };
  const sources = async (): Promise<any[]> => rpc("providers", { provider_type: "music" });
  /** The chosen source by domain, name or instance id; undefined means every source. */
  const source = async (): Promise<any> => {
    const wanted = flags.source === undefined ? opt.source : str(flags, "source");
    if (!wanted) return undefined;
    const w = wanted.toLowerCase();
    const all = await sources();
    const found = all.filter((p) => [p.domain, p.name, p.instance_id].some((v) => v?.toLowerCase() === w));
    if (!found.length) throw new CliError(`"${wanted}" is not a music source; available: ${all.map((p) => p.domain).join(", ") || "none"}`);
    const up = found.find((p) => p.available !== false);
    if (!up) throw new CliError(`the source ${found[0].name} is not available; its login may have expired (Setup.md)`, 2);
    return up;
  };
  const player = async (): Promise<any> => {
    const wanted = flags.player === undefined ? opt.player : str(flags, "player");
    if (!wanted) throw new CliError("name a speaker with --player; `players` lists them");
    const p = matchPlayer(await rpc("players/all"), wanted);
    if (p.available === false) throw new CliError(`speaker "${p.name}" is not available`, 2);
    return p;
  };
  const queueOf = async (p: any): Promise<any> => {
    const q = await rpc("player_queues/get_active_queue", { player_id: p.player_id });
    if (!q) throw new CliError(`no queue for ${p.name}`, 2);
    return q;
  };
  const playlist = async (id: string) => rpc("music/playlists/get", { item_id: id, provider_instance_id_or_domain: "library" });
  const tracksOf = async (id: string) => (await rpc("music/playlists/playlist_tracks", { item_id: id, provider_instance_id_or_domain: "library", force_refresh: true })) as any[];

  switch (cmd) {
    case "status": {
      const me = await rpc("auth/me");
      const all = await sources();
      await source();
      return out({ user: me?.username, sources: all }, () => [`logged in as ${me?.display_name || me?.username}`, ...all.map((p) => `source: ${p.name} | ${p.domain} | ${p.available === false ? "not available" : "available"}`)]);
    }
    case "players": {
      const ps = await rpc("players/all");
      return out(ps, () => ps.map((p: any) => `${p.name} | ${p.playback_state ?? "?"} | volume ${p.volume_level ?? "?"} | ${p.player_id}`));
    }
    case "search": {
      const type = flags.type === undefined ? "track" : str(flags, "type");
      if (!TYPES.includes(type)) throw new CliError(`--type must be one of ${TYPES.join(", ")}`);
      const query = str(flags, "query");
      const limit = int(flags, "limit", 10, 1, 50);
      const src = await source();
      const r = await rpc("music/search", { search_query: query, media_types: [type], limit, ...(src ? { providers: [src.instance_id] } : {}) });
      const items = r?.[`${type}s`] ?? [];
      return out(items, () => items.map(line));
    }
    case "playlists": {
      const r = await rpc("music/playlists/library_items", { limit: int(flags, "limit", 50, 1, 500), ...(flags.query === undefined ? {} : { search: str(flags, "query") }) });
      return out(r, () => r.map((p: any) => `${p.name} | ${p.is_editable ? "editable" : "read-only"} | id ${p.item_id} | ${p.uri}`));
    }
    case "playlist-tracks": {
      const all = await tracksOf(str(flags, "id"));
      const r = all.slice(0, int(flags, "limit", 100, 1, 5000));
      return out(r, () => r.map(line));
    }
    case "create-playlist": {
      const name = str(flags, "name");
      // Not every source can create playlists (Apple Music cannot in 2.11.1); the built-in library then holds it.
      const src = await source();
      const inSource = (src?.supported_features ?? []).some((f: string) => f === "playlist_create" || f === "playlist_create_tracks");
      const p = await rpc("music/playlists/create_playlist", { name, provider_instance_or_domain: inSource ? src.instance_id : "builtin", strict_provider_instance: inSource });
      const where = inSource ? src.name : "Music Assistant only, not visible in the app of a music service";
      return out({ ...p, stored_in: where }, () => [`created: ${p.name} | id ${p.item_id} | ${p.uri} | stored in ${where}`]);
    }
    case "add-tracks": {
      const id = str(flags, "id");
      const uris = [...new Set(str(flags, "uris").split(",").map((u) => u.trim()).filter(Boolean))];
      const bad = uris.filter((u) => !/^[^\s:]+:\/\/track\/\S+$/.test(u));
      if (bad.length || !uris.length) throw new CliError(`not a track uri: ${bad.join(", ") || "(empty)"}`);
      const p = await playlist(id);
      if (!p.is_editable) throw new CliError(`playlist "${p.name}" is read-only; only your own playlists can be changed`);
      const before = (await tracksOf(id)).length;
      let task: any;
      // A playlist made seconds ago can still be refused as "no longer available on any provider" (seen live 2026-12-21).
      for (let attempt = 0; attempt < 4; attempt++) {
        if (attempt) await Bun.sleep((opt.pollMs ?? 1000) * 3);
        task = await rpc("music/playlists/add_playlist_tracks", { db_playlist_id: id, uris });
        for (let i = 0; i < 60 && task?.id && !task.finished_at; i++) {
          await Bun.sleep(opt.pollMs ?? 1000);
          task = await rpc("tasks/get", { task_id: task.id });
        }
        if (!/no longer available on any provider/.test(task?.last_error ?? "")) break;
      }
      if (task?.last_error || task?.failure_count) throw new CliError(`adding failed: ${task.last_error || task.failure_messages?.join("; ")}`, 2);
      const after = (await tracksOf(id)).length;
      const result = { playlist: p.name, requested: uris.length, before, after };
      out(result, () => [`${p.name}: ${before} tracks before, ${after} after, ${uris.length} requested`]);
      if (after - before < uris.length) throw new CliError("fewer tracks arrived than requested: already in the playlist, or the source has not caught up; check playlist-tracks before retrying", 2);
      return;
    }
    case "remove-track": {
      const id = str(flags, "id");
      const uri = str(flags, "uri");
      const p = await playlist(id);
      if (!p.is_editable) throw new CliError(`playlist "${p.name}" is read-only; only your own playlists can be changed`);
      const all = await tracksOf(id);
      const hits = all.filter((t: any) => t.uri === uri);
      if (hits.length !== 1) throw new CliError(`${uri} is in "${p.name}" ${hits.length} times; nothing removed`);
      // The server refuses when another item is at this position by now, because the uri is sent along.
      let task = await rpc("music/playlists/remove_playlist_tracks", { db_playlist_id: id, positions_to_remove: [hits[0].position], uris: [uri] });
      for (let i = 0; i < 60 && task?.id && !task.finished_at; i++) {
        await Bun.sleep(opt.pollMs ?? 1000);
        task = await rpc("tasks/get", { task_id: task.id });
      }
      if (task?.last_error || task?.failure_count) throw new CliError(`removing failed: ${task.last_error || task.failure_messages?.join("; ")}`, 2);
      const left = await tracksOf(id);
      if (left.some((t: any) => t.uri === uri) || left.length !== all.length - 1) throw new CliError("the playlist does not show the removal; check playlist-tracks", 2);
      return out({ playlist: p.name, removed: hits[0].name, before: all.length, after: left.length }, () => [`${p.name}: removed ${hits[0].name}, ${left.length} tracks left`]);
    }
    case "saved-tracks": {
      const r = await rpc("music/tracks/library_items", { limit: int(flags, "limit", 50, 1, 500), ...(flags.favorites === true ? { favorite: true } : {}) });
      return out(r, () => r.map(line));
    }
    case "favorite":
    case "add-to-library": {
      const uri = str(flags, "uri");
      await rpc(cmd === "favorite" ? "music/favorites/add_item" : "music/library/add_item", { item: uri });
      return out({ ok: true, uri }, () => [`${cmd}: ${uri}`]);
    }
    case "recent": {
      const r = await rpc("music/recently_played_items", { limit: int(flags, "limit", 20, 1, 200) });
      return out(r, () => r.map((i: any) => `${i.media_type} | ${line(i)}`));
    }
    case "now-playing": {
      const ps = flags.player === undefined ? (await rpc("players/all")).filter((p: any) => p.playback_state === "playing") : [await player()];
      return out(ps, () => ps.map((p: any) => {
        const m = p.current_media;
        return `${p.name} | ${p.playback_state} | ${m ? [m.title, m.artist, m.album].filter(Boolean).join(" | ") || m.uri : "nothing loaded"}`;
      }));
    }
    case "queue": {
      const limit = int(flags, "limit", 25, 1, 500);
      const q = await queueOf(await player());
      const from = q.current_index ?? 0;
      const items = await rpc("player_queues/items", { queue_id: q.queue_id, limit, offset: from });
      return out(items, () => items.map((i: any, n: number) => `${from + n + 1}. ${i.name}`));
    }
    case "play": {
      const uri = flags.uri === undefined ? undefined : str(flags, "uri");
      const mode = flags.mode === undefined ? "play" : str(flags, "mode");
      if (!MODES.includes(mode)) throw new CliError(`--mode must be one of ${MODES.join(", ")}`);
      const p = await player();
      const queue_id = (await queueOf(p)).queue_id;
      if (uri) await rpc("player_queues/play_media", { queue_id, media: uri, option: mode, radio_mode: flags.radio === true, ...(flags.shuffle === true ? { shuffle: true } : {}) });
      else await rpc("player_queues/play", { queue_id });
      return out({ ok: true, player: p.name, uri }, () => [`sent to ${p.name}: ${uri ? `${mode} ${uri}` : "resume"}`]);
    }
    case "pause":
    case "next":
    case "prev": {
      const p = await player();
      await rpc(`player_queues/${cmd === "prev" ? "previous" : cmd}`, { queue_id: (await queueOf(p)).queue_id });
      return out({ ok: true, player: p.name }, () => [`${cmd}: ${p.name}`]);
    }
    case "volume": {
      const level = int(flags, "percent", undefined, 0, 100);
      const p = await player();
      await rpc("players/cmd/volume_set", { player_id: p.player_id, volume_level: level });
      return out({ ok: true, player: p.name, level }, () => [`volume ${level}: ${p.name}`]);
    }
    case "autoplay": {
      const p = await player();
      const queue_id = (await queueOf(p)).queue_id;
      if (flags.set !== undefined) {
        const set = str(flags, "set");
        if (set !== "on" && set !== "off") throw new CliError("--set must be on or off");
        await rpc("player_queues/autoplay", { queue_id, autoplay_enabled: set === "on" });
      }
      const q = await rpc("player_queues/get", { queue_id });
      return out({ player: p.name, autoplay: q.autoplay_enabled, repeat: q.repeat_mode, shuffle: q.shuffle_enabled }, () => [`autoplay ${q.autoplay_enabled ? "on" : "off"} | repeat ${q.repeat_mode} | shuffle ${q.shuffle_enabled ? "on" : "off"} | ${p.name}`]);
    }
    case "group": {
      const names = str(flags, "with").split(",").map((n) => n.trim()).filter(Boolean);
      const leader = await player();
      const all = await rpc("players/all");
      const add = names.map((n) => matchPlayer(all, n)).filter((p) => p.player_id !== leader.player_id);
      if (!add.length) throw new CliError("--with needs another speaker");
      for (const p of add) {
        if (p.available === false) throw new CliError(`speaker "${p.name}" is not available`, 2);
        if (!(leader.can_group_with ?? []).includes(p.player_id) && !(leader.group_members ?? []).includes(p.player_id)) throw new CliError(`${p.name} cannot play in sync with ${leader.name}`);
      }
      const ids = add.map((p) => p.player_id);
      await rpc("players/cmd/set_members", { target_player: leader.player_id, player_ids_to_add: ids });
      // The server leaves a speaker out with only a warning, so the group is read back.
      let missing = ids;
      for (let i = 0; i < 10 && missing.length; i++) {
        await Bun.sleep(opt.pollMs ?? 1000);
        const now = await rpc("players/all");
        const members = now.find((p: any) => p.player_id === leader.player_id)?.group_members ?? [];
        missing = ids.filter((id) => !members.includes(id) && now.find((p: any) => p.player_id === id)?.synced_to !== leader.player_id);
      }
      if (missing.length) throw new CliError(`not in the group: ${add.filter((p) => missing.includes(p.player_id)).map((p) => p.name).join(", ")}`, 2);
      return out({ ok: true, leader: leader.name, members: add.map((p) => p.name) }, () => [`group: ${[leader, ...add].map((p) => p.name).join(" + ")}`]);
    }
    case "ungroup": {
      const p = await player();
      await rpc("players/cmd/ungroup", { player_id: p.player_id });
      return out({ ok: true, player: p.name }, () => [`ungrouped: ${p.name}`]);
    }
    default:
      throw new CliError(`unknown command "${cmd}"; see --help`);
  }
}

if (import.meta.main) {
  try {
    loadSecrets([TOKEN_KEY]);
    const path = join(getClaudeDir(), "LIFEOS/USER/CUSTOMIZATIONS/SKILLS/MusicAssistant/Config.md");
    const cfg = existsSync(path) ? parseConfig(readFileSync(path, "utf8")) : {};
    await run(process.argv.slice(2), console.log, { server: process.env.MUSIC_ASSISTANT_URL || cfg.server, player: cfg.player, source: cfg.source, token: process.env[TOKEN_KEY] });
  } catch (e) {
    console.error(`Error: ${(e as Error).message}`);
    process.exit(e instanceof CliError ? e.code : 2);
  }
}
