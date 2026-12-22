import { afterAll, beforeEach, expect, test } from "bun:test";
import { matchPlayer, parseConfig, run } from "./MusicAssistant.ts";

let calls: { command: string; args: any }[] = [];
let tracks: any[] = [];
let editable = true, drop = false, appleUp = true, notReady = 0, features: string[] = [];
const players = [
  { player_id: "p1", name: "Kitchen", available: true, playback_state: "playing", volume_level: 20, can_group_with: ["p2"], group_members: [] as string[], current_media: { title: "Song", artist: "Band" } },
  { player_id: "p2", name: "Kitchen Left", available: true, playback_state: "idle" },
  { player_id: "p3", name: "Garden", available: false, playback_state: "idle" },
];
const server = Bun.serve({
  port: 0, hostname: "127.0.0.1",
  async fetch(req) {
    if (req.headers.get("authorization") !== "Bearer good") return Response.json({ error_code: 20, details: "Authentication is required." }, { status: 401 });
    const { command, args } = await req.json() as any;
    calls.push({ command, args });
    const r: Record<string, () => unknown> = {
      "auth/me": () => ({ username: "tester" }),
      "providers": () => [{ domain: "other", instance_id: "o1" }, { domain: "apple_music", instance_id: "am1", name: "Apple Music", available: appleUp, supported_features: features }],
      "players/all": () => players,
      "music/search": () => ({ tracks: [{ name: "Song", artists: [{ name: "Band" }], album: { name: "Album" }, uri: "am1://track/1" }] }),
      "music/playlists/get": () => ({ item_id: args.item_id, name: "Mix", is_editable: editable }),
      "music/playlists/playlist_tracks": () => tracks,
      "music/playlists/create_playlist": () => ({ item_id: "9", name: args.name, uri: "library://playlist/9" }),
      "music/playlists/remove_playlist_tracks": () => { tracks = tracks.filter((t: any) => !args.uris.includes(t.uri)); return { id: "t1", finished_at: null }; },
      "music/playlists/add_playlist_tracks": () => { if (notReady-- > 0) return { id: "t0", finished_at: "x", failure_count: 1, last_error: "playlist 9 is no longer available on any provider" }; if (!drop) tracks = [...tracks, ...args.uris.map((uri: string) => ({ name: uri, uri }))]; return { id: "t1", finished_at: null }; },
      "tasks/get": () => ({ id: "t1", finished_at: "2026-01-01T00:00:00Z", failure_count: 0 }),
      "player_queues/get": () => ({ queue_id: args.queue_id, autoplay_enabled: true, repeat_mode: "off", shuffle_enabled: false }),
      "player_queues/get_active_queue": () => ({ queue_id: "q-" + args.player_id, current_index: 0 }),
    };
    return Response.json(r[command]?.() ?? null);
  },
});
afterAll(() => { server.stop(true); });
beforeEach(() => { calls = []; tracks = []; editable = true; drop = false; appleUp = true; notReady = 0; features = []; });

const go = async (argv: string[], extra = {}) => {
  const lines: string[] = [];
  await run(argv, (s) => lines.push(s), { server: server.url.origin, token: "good", source: "apple_music", pollMs: 1, ...extra });
  return lines.join("\n");
};
const sent = (c: string) => calls.find((x) => x.command === c)?.args;

test("search stays inside the configured source", async () => {
  expect(await go(["search", "--query", "song"])).toBe("Song | Band | Album | am1://track/1");
  expect(sent("music/search").providers).toEqual(["am1"]);
});
test("without a source search covers all, and an unknown one is refused", async () => {
  await go(["search", "--query", "song"], { source: undefined });
  expect(sent("music/search").providers).toBeUndefined();
  await expect(go(["search", "--query", "song", "--source", "nope"])).rejects.toThrow("not a music source");
});
test("status lists every source", async () => { expect(await go(["status"])).toContain("Apple Music | apple_music | available"); });
test("an expired Apple Music source is an error, not an empty result", async () => {
  appleUp = false;
  await expect(go(["search", "--query", "song"])).rejects.toThrow("not available");
});
test("create-playlist falls back to Music Assistant and says so", async () => {
  expect(await go(["create-playlist", "--name", "Mix"])).toContain("not visible in the app");
  expect(sent("music/playlists/create_playlist").provider_instance_or_domain).toBe("builtin");
});
test("create-playlist uses Apple Music once the source supports it", async () => {
  features = ["playlist_create_tracks"];
  expect(await go(["create-playlist", "--name", "Mix"])).toContain("stored in Apple Music");
  expect(sent("music/playlists/create_playlist").provider_instance_or_domain).toBe("am1");
});
test("add-tracks waits for the task and counts the result", async () => {
  expect(await go(["add-tracks", "--id", "9", "--uris", "am1://track/1,am1://track/2,am1://track/1"])).toContain("0 tracks before, 2 after, 2 requested");
});
test("add-tracks reports missing tracks", async () => {
  drop = true;
  await expect(go(["add-tracks", "--id", "9", "--uris", "am1://track/1"])).rejects.toThrow("fewer tracks");
});
test("add-tracks refuses names and read-only playlists before writing", async () => {
  await expect(go(["add-tracks", "--id", "9", "--uris", "Some Song"])).rejects.toThrow("not a track uri");
  editable = false;
  await expect(go(["add-tracks", "--id", "9", "--uris", "am1://track/1"])).rejects.toThrow("read-only");
  expect(sent("music/playlists/add_playlist_tracks")).toBeUndefined();
});
test("play uses the active queue of the named speaker", async () => {
  await go(["play", "--player", "kitchen", "--uri", "am1://track/1", "--mode", "next"]);
  expect(sent("player_queues/play_media")).toMatchObject({ queue_id: "q-p1", media: "am1://track/1", option: "next" });
});
test("no speaker, unknown speaker, unavailable speaker: nothing plays", async () => {
  await expect(go(["pause"])).rejects.toThrow("--player");
  await expect(go(["pause", "--player", "attic"])).rejects.toThrow("no speaker");
  await expect(go(["pause", "--player", "garden"])).rejects.toThrow("not available");
  expect(sent("player_queues/pause")).toBeUndefined();
  await go(["pause"], { player: "Kitchen" });
  expect(sent("player_queues/pause").queue_id).toBe("q-p1");
});
test("remove-track sends the position with its uri and refuses an absent track", async () => {
  const old = tracks;
  tracks = [{ name: "A", uri: "x://track/1", position: 1 }, { name: "B", uri: "x://track/2", position: 2 }] as any;
  expect(await go(["remove-track", "--id", "7", "--uri", "x://track/2"])).toContain("removed B, 1 tracks left");
  expect(sent("music/playlists/remove_playlist_tracks")).toEqual({ db_playlist_id: "7", positions_to_remove: [2], uris: ["x://track/2"] });
  await expect(go(["remove-track", "--id", "7", "--uri", "x://track/9"])).rejects.toThrow("nothing removed");
  tracks = old;
});
test("add-tracks tries again while a new playlist is not ready yet", async () => {
  notReady = 1;
  expect(await go(["add-tracks", "--id", "9", "--uris", "x://track/1"])).toContain("0 tracks before, 1 after");
  expect(calls.filter((c) => c.command === "music/playlists/add_playlist_tracks").length).toBe(2);
});
test("autoplay reads the state and only changes it when asked", async () => {
  expect(await go(["autoplay", "--player", "p1"])).toBe("autoplay on | repeat off | shuffle off | Kitchen");
  expect(sent("player_queues/autoplay")).toBeUndefined();
  await go(["autoplay", "--player", "p1", "--set", "off"]);
  expect(sent("player_queues/autoplay")).toEqual({ queue_id: "q-p1", autoplay_enabled: false });
  await expect(go(["autoplay", "--player", "p1", "--set", "maybe"])).rejects.toThrow("on or off");
});
test("group reads the members back and refuses speakers that cannot sync", async () => {
  await expect(go(["group", "--player", "p1", "--with", "p2"])).rejects.toThrow("not in the group");
  players[0]!.group_members = ["p1", "p2"];
  expect(await go(["group", "--player", "p1", "--with", "Kitchen Left"])).toBe("group: Kitchen + Kitchen Left");
  expect(sent("players/cmd/set_members")).toEqual({ target_player: "p1", player_ids_to_add: ["p2"] });
  await expect(go(["group", "--player", "p2", "--with", "p1"])).rejects.toThrow("cannot play in sync");
  players[0]!.group_members = [];
});
test("an ambiguous name is refused", () => { expect(() => matchPlayer(players, "kit")).toThrow("several"); });
test("volume is bounded", async () => {
  await expect(go(["volume", "--percent", "101", "--player", "p1"])).rejects.toThrow("0 to 100");
  await go(["volume", "--percent", "0", "--player", "p1"]);
  expect(sent("players/cmd/volume_set").volume_level).toBe(0);
});
test("a refused token never shows its value", async () => {
  const e = await go(["players"], { token: "secret-value" }).catch((x) => x);
  expect(e.code).toBe(2);
  expect(e.message).not.toContain("secret-value");
});
test("missing setup is named", async () => {
  await expect(go(["players"], { token: undefined })).rejects.toThrow("MUSIC_ASSISTANT_TOKEN");
  await expect(go(["players"], { server: undefined })).rejects.toThrow("Server:");
});
test("config lines", () => {
  expect(parseConfig("# x\n\nServer: http://host.example:8095\nPlayer:\n")).toEqual({ server: "http://host.example:8095", player: undefined });
});
