import { describe, expect, it, vi } from "vite-plus/test";
import { createListQuery, STALE_TIME, type ListQueryState } from "./listQuery";

/** A stand-in store: the query only ever reads and writes its own slice. */
function harness(load: () => Promise<string[]>) {
  const state: ListQueryState = { loading: false, error: null, lastFetched: 0 };
  let rows: string[] = [];
  const query = createListQuery<string>({
    set: (partial) => Object.assign(state, partial),
    get: () => state,
    load,
    replace: (next) => {
      rows = next;
    },
  });
  return { state, query, rows: () => rows };
}

describe("createListQuery", () => {
  it("loads rows and stamps the fetch", async () => {
    const { state, query, rows } = harness(async () => ["a", "b"]);
    await query.fetch();
    expect(rows()).toEqual(["a", "b"]);
    expect(state.lastFetched).toBeGreaterThan(0);
    expect(state.loading).toBe(false);
    expect(state.error).toBeNull();
  });

  it("reuses a warm cache instead of asking again", async () => {
    const load = vi.fn(async () => ["a"]);
    const { query } = harness(load);
    await query.fetch();
    await query.fetch();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("asks again once the cache has gone stale", async () => {
    const load = vi.fn(async () => ["a"]);
    const { state, query } = harness(load);
    await query.fetch();
    state.lastFetched = Date.now() - STALE_TIME - 1;
    await query.fetch();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("ignores the cache when forced", async () => {
    const load = vi.fn(async () => ["a"]);
    const { query } = harness(load);
    await query.fetch();
    await query.fetch(true);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("shares one request between callers that arrive together", async () => {
    let release: (rows: string[]) => void = () => {};
    const load = vi.fn(() => new Promise<string[]>((resolve) => (release = resolve)));
    const { query } = harness(load);

    const first = query.fetch();
    const second = query.fetch();
    expect(load).toHaveBeenCalledTimes(1);

    release(["a"]);
    await Promise.all([first, second]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("lets a later fetch through once the first one settles", async () => {
    const load = vi.fn(async () => ["a"]);
    const { query } = harness(load);
    await Promise.all([query.fetch(), query.fetch()]);
    await query.fetch(true);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("reports a failed fetch instead of swallowing it", async () => {
    const { state, query, rows } = harness(async () => {
      throw new Error("boom");
    });
    await query.fetch();
    expect(state.error).toBe("操作失敗，請稍後再試");
    expect(state.loading).toBe(false);
    // A failed fetch leaves whatever was already there, and does not claim to
    // have refreshed it.
    expect(rows()).toEqual([]);
    expect(state.lastFetched).toBe(0);
  });

  it("keeps the previous rows when a refetch fails", async () => {
    let shouldFail = false;
    const { state, query, rows } = harness(async () => {
      if (shouldFail) throw new Error("boom");
      return ["a"];
    });
    await query.fetch();
    shouldFail = true;
    await query.fetch(true);
    expect(rows()).toEqual(["a"]);
    expect(state.error).not.toBeNull();
  });

  it("clears a previous error once a fetch succeeds", async () => {
    let shouldFail = true;
    const { state, query } = harness(async () => {
      if (shouldFail) throw new Error("boom");
      return ["a"];
    });
    await query.fetch();
    expect(state.error).not.toBeNull();
    shouldFail = false;
    await query.fetch(true);
    expect(state.error).toBeNull();
  });

  it("retries after a failure, because a failure stamps nothing", async () => {
    let shouldFail = false;
    const load = vi.fn(async () => {
      if (shouldFail) throw new Error("boom");
      return ["a"];
    });
    const { state, query } = harness(load);
    await query.fetch();
    shouldFail = true;
    await query.fetch(true);
    expect(state.lastFetched).toBe(0);

    shouldFail = false;
    await query.fetch();
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("does not keep an error on screen behind a warm cache", async () => {
    let shouldFail = false;
    const { state, query } = harness(async () => {
      if (shouldFail) throw new Error("boom");
      return ["a"];
    });
    await query.fetch();
    shouldFail = true;
    await query.fetch(true);
    expect(state.error).not.toBeNull();

    // The rows on screen are still the good ones, so the next page to ask must
    // retry rather than read a cache that looks fine and say nothing.
    shouldFail = false;
    await query.fetch();
    expect(state.error).toBeNull();
  });

  it("marks the rows as a guess when invalidated", async () => {
    const load = vi.fn(async () => ["a"]);
    const { state, query } = harness(load);
    await query.fetch();
    query.invalidate();
    expect(state.lastFetched).toBe(0);
    await query.fetch();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("says nothing while a fetch is in flight", async () => {
    let release: (rows: string[]) => void = () => {};
    const { state, query } = harness(() => new Promise<string[]>((r) => (release = r)));
    const pending = query.fetch();
    expect(state.loading).toBe(true);
    release(["a"]);
    await pending;
    expect(state.loading).toBe(false);
  });

  describe("when the world changes under a fetch", () => {
    it("discards rows that arrive after a reset", async () => {
      let release: (rows: string[]) => void = () => {};
      const { state, query, rows } = harness(() => new Promise<string[]>((r) => (release = r)));
      const pending = query.fetch();
      query.reset();
      release(["a", "b"]);
      await pending;
      // These rows describe whoever was signed in when the request left.
      expect(rows()).toEqual([]);
      expect(state.lastFetched).toBe(0);
    });

    it("does not let a discarded request report a failure", async () => {
      let fail: () => void = () => {};
      const { state, query } = harness(
        () => new Promise<string[]>((_, reject) => (fail = () => reject(new Error("boom")))),
      );
      const pending = query.fetch();
      query.reset();
      fail();
      await pending;
      expect(state.error).toBeNull();
    });

    it("keeps loading true only until the newest request settles", async () => {
      const releases: ((rows: string[]) => void)[] = [];
      const { state, query } = harness(() => new Promise<string[]>((r) => releases.push(r)));
      const first = query.fetch();
      const second = query.fetch(true);
      // The forced fetch does not attach to the first one; it asks again.
      expect(releases).toHaveLength(2);
      releases[1](["new"]);
      await second;
      expect(state.loading).toBe(false);
      releases[0](["old"]);
      await first;
      expect(state.loading).toBe(false);
    });

    it("does not let an older response land last", async () => {
      const releases: ((rows: string[]) => void)[] = [];
      const { query, rows } = harness(() => new Promise<string[]>((r) => releases.push(r)));
      const first = query.fetch();
      const second = query.fetch(true);
      // The newer request answers first...
      releases[1](["new"]);
      await second;
      // ...and the older one answering afterwards must not overwrite it.
      releases[0](["old"]);
      await first;
      expect(rows()).toEqual(["new"]);
    });

    it("drops an in-flight snapshot that predates a write", async () => {
      let release: (rows: string[]) => void = () => {};
      const { state, query, rows } = harness(() => new Promise<string[]>((r) => (release = r)));
      const pending = query.fetch();
      // The optimistic write patched a row in, then marked the rows a guess.
      query.invalidate();
      release(["stale snapshot"]);
      await pending;
      // Replacing here would drop the row the store just wrote.
      expect(rows()).toEqual([]);
      expect(state.lastFetched).toBe(0);
    });

    it("still refetches after dropping a snapshot", async () => {
      const load = vi.fn(async () => ["a"]);
      const { query } = harness(load);
      const pending = query.fetch();
      query.invalidate();
      await pending;
      await query.fetch();
      expect(load).toHaveBeenCalledTimes(2);
    });

    it("stops sharing a request that was already abandoned", async () => {
      const releases: ((rows: string[]) => void)[] = [];
      const load = vi.fn(() => new Promise<string[]>((r) => releases.push(r)));
      const { query } = harness(load);
      const pending = query.fetch();
      query.reset();
      // The abandoned request must not be handed to the next caller.
      const next = query.fetch();
      expect(load).toHaveBeenCalledTimes(2);
      releases[0](["a"]);
      releases[1](["b"]);
      await Promise.all([pending, next]);
      expect(releases).toHaveLength(2);
    });
  });
});
