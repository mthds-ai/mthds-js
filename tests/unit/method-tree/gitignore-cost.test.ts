/**
 * What a `.gitignore` pattern costs to read and to match. A tree may come from anyone, and its
 * pattern files have no size bound, so a long hostile line must cost about its own length to read
 * and no more than a short rule to reject, and a bracket expression of many members no more than a
 * short one to test a byte against. Each test states that as a growth: the same work at two sizes
 * sixteen times apart, timed on this machine in this run.
 */

import { describe, expect, it } from "vitest";
import { PatternList } from "../../../src/method-tree/gitignore.js";

const encode = (text: string): Uint8Array => new TextEncoder().encode(text);

/**
 * The CPU time this thread has spent, in milliseconds. A measure of growth
 * reads it rather than the wall clock, because a loaded machine deschedules
 * the thread for whole time slices, which the wall clock counts against
 * whichever sample they fall in: on a laptop at a load average of 166 over
 * 16 cores, wall-clock ratios of the same work at two sizes ranged from 0.2
 * to 11.7.
 *
 * On Linux this clock moves in steps of the kernel's tick, 1 ms at 1000 Hz
 * and 4 ms at 250 Hz, because `getrusage(RUSAGE_THREAD)`, which it reads,
 * counts a running thread's time only when the scheduler next accounts it;
 * on macOS it moves in microseconds. So every timed sample, the small ones
 * included, lasts at least `GROWTH_SAMPLE_MS`, ten ticks at the coarser rate.
 */
function cpuMs(): number {
  // Node before 22.19 has no per-thread clock, so there the whole process's is read.
  const { user, system } = process.threadCpuUsage?.() ?? process.cpuUsage();
  return (user + system) / 1000;
}

/**
 * How long a timed sample lasts at least, at either size. Each sample repeats
 * its work as often as that takes, so a clock's step and a pause of a few
 * milliseconds are lost in it.
 */
const GROWTH_SAMPLE_MS = 40;
/** The most pairs of samples one measure of growth takes. */
const GROWTH_PAIRS = 7;
/**
 * The bound on the ratio between two sizes sixteen times apart when a cost
 * must grow linearly. A linear cost gives about 16 and a quadratic one about
 * 256, and 64 is a factor of four from each. Measured on a laptop, with and
 * without coverage, at a load average of 141 over 16 cores and with the
 * clock cut to 4 ms steps as a 250 Hz Linux kernel would, this
 * matcher gave between 9.6 and 19.3 on every pair of samples below, and each
 * slow matcher named in a test's comment between 139 and 262 on its own.
 */
const LINEAR_GROWTH = 64;
/**
 * The bound on the same ratio when a cost must not grow at all. No growth
 * gives about 1 and a linear one about 16, and 4 is a factor of four from
 * each: measured the same way, this matcher gave between 0.76 and
 * 1.41, and the slow matchers between 14.8 and 17.2.
 */
const NO_GROWTH = 4;

/**
 * How many times more CPU time `large` takes than `small`, both measured on
 * this machine in this run, so its speed and coverage instrumentation, which
 * scale both alike, cancel out, where a bound in milliseconds would fail on a
 * slow one.
 *
 * Both are run once untimed, to reach the compiled code, and each is then
 * given its own number of repeats, as many as it needs to last
 * `GROWTH_SAMPLE_MS`, so the two are compared as times per call. The samples
 * are taken in pairs, a small one and then a large one, so a machine that
 * slows during the measure slows both sides of a pair alike, and the answer
 * is the median of the pairs' ratios. The measure stops once more than half
 * the pairs fall on one side of `limit`, which decides the median, so a cost
 * that grows too fast fails in a few samples rather than in all of them.
 */
function growth(small: () => void, large: () => void, limit: number): number {
  const repeatsOf = (work: () => void): number => {
    work();
    let repeats = 0;
    const start = cpuMs();
    do {
      work();
      repeats += 1;
    } while (cpuMs() - start < GROWTH_SAMPLE_MS);
    return repeats;
  };
  const smallRepeats = repeatsOf(small);
  const largeRepeats = repeatsOf(large);
  const perCall = (work: () => void, repeats: number): number => {
    const begun = cpuMs();
    for (let index = 0; index < repeats; index += 1) work();
    const spent = cpuMs() - begun;
    // A sample the clock saw no time in would make the ratio infinite or
    // zero, a verdict about the clock rather than the cost.
    if (!(spent > 0)) throw new Error(`a growth sample read ${String(spent)} ms`);
    return spent / repeats;
  };
  const ratios: number[] = [];
  let above = 0;
  while (above <= GROWTH_PAIRS / 2 && ratios.length - above <= GROWTH_PAIRS / 2) {
    const smallTime = perCall(small, smallRepeats);
    const ratio = perCall(large, largeRepeats) / smallTime;
    ratios.push(ratio);
    if (ratio >= limit) above += 1;
  }
  ratios.sort((a, b) => a - b);
  const middle = ratios.length >> 1;
  const upper = ratios[middle] ?? Number.NaN;
  return ratios.length % 2 === 1 ? upper : ((ratios[middle - 1] ?? Number.NaN) + upper) / 2;
}

describe("what a long pattern or path costs", () => {
  it("tells a quadratic cost from a linear one, and a linear from none", () => {
    // The instrument's own inversion, run every time: a loop of n² steps
    // fails the linear bound, and a loop of n steps fails the bound of no
    // growth, so neither bound passes whatever it is given.
    let sink = 0;
    const linear = (n: number) => (): void => {
      for (let index = 0; index < n; index += 1) sink += index & 1;
    };
    const quadratic = (n: number) => (): void => {
      for (let outer = 0; outer < n; outer += 1) {
        for (let index = 0; index < n; index += 1) sink += index & 1;
      }
    };
    expect(growth(linear(64_000), linear(1_024_000), LINEAR_GROWTH)).toBeLessThan(LINEAR_GROWTH);
    expect(growth(quadratic(50), quadratic(800), LINEAR_GROWTH)).toBeGreaterThanOrEqual(
      LINEAR_GROWTH,
    );
    expect(growth(linear(64_000), linear(1_024_000), NO_GROWTH)).toBeGreaterThanOrEqual(NO_GROWTH);
    expect(sink).toBeGreaterThan(0);
  });

  it("reads a long line of question marks in linear time", () => {
    // Inverted against a stand-in that copies the line once per byte read:
    // it measured 152, and the test failed.
    const small = encode(`${"?".repeat(1 << 14)}\n`);
    const large = encode(`${"?".repeat(1 << 18)}\n`);
    expect(
      growth(
        () => PatternList.fromBytes(small, ""),
        () => PatternList.fromBytes(large, ""),
        LINEAR_GROWTH,
      ),
    ).toBeLessThan(LINEAR_GROWTH);
    const megabyte = encode(`${"?".repeat(1 << 20)}\n`);
    expect(PatternList.fromBytes(megabyte, "")?.lastMatch("a", false)).toBeUndefined();
  });

  // Paths a short rule rejects at once, the same at both sizes.
  const shortPaths = Array.from(
    { length: 10 },
    (_, index) => `methods/sub${String(index)}/bundle.mthds`,
  );
  const askAll = (list: PatternList, paths: readonly string[]) => (): void => {
    for (const path of paths) list.lastMatch(path, false);
  };

  it("rejects a long pattern that cannot match a short path cheaply", () => {
    // Inverted against an earlier version of the matcher, whose
    // rejection read the whole pattern: it measured 15.4 and failed.
    const small = PatternList.fromEntries([`*${"a".repeat(6_250)}`], "");
    const large = PatternList.fromEntries([`*${"a".repeat(100_000)}`], "");
    for (const path of shortPaths) {
      expect(small.lastMatch(path, false)).toBeUndefined();
      expect(large.lastMatch(path, false)).toBeUndefined();
    }
    expect(growth(askAll(small, shortPaths), askAll(large, shortPaths), NO_GROWTH)).toBeLessThan(
      NO_GROWTH,
    );
  });

  it("tests a byte against a bracket of a million members cheaply", () => {
    // Each name holds the bracket's one member only as its last byte, so no
    // check before the walk decides it and every byte of the name is tested
    // against the bracket. Inverted against an earlier matcher, whose test of a
    // byte grows with the members: it measured 16.3 and failed.
    const bracket = (members: number): PatternList =>
      PatternList.fromEntries([`*[${"a".repeat(members)}]*`], "");
    const small = bracket(62_500);
    const large = bracket(1_000_000);
    const lastByte = shortPaths.map((path) => `${path.slice(0, -1)}xa`);
    expect(growth(askAll(small, lastByte), askAll(large, lastByte), NO_GROWTH)).toBeLessThan(
      NO_GROWTH,
    );
    for (const path of lastByte) {
      expect(small.lastMatch(path, false)?.line).toBe(1);
      expect(large.lastMatch(path, false)?.line).toBe(1);
    }
    for (const path of shortPaths) {
      expect(large.lastMatch(path, false)).toBeUndefined();
    }
  });

  it("matches a thousand stars against a path that passes every cheap check in linear time", () => {
    // Each `*` is followed by an `a` the path holds, so nothing refuses the
    // matched path before matching, and git matches it. The refused path
    // holds every byte of `*ab` repeated, in order, and ends in `ab`, so it
    // too is refused only by a walk, which finds `ab` together once.
    // Inverted against an earlier version of the matcher, whose star
    // runs cost the product of the two lengths: it measured 191
    // and failed.
    const sized = (count: number) => {
      const stars = "*a".repeat(count);
      const run = "a".repeat(count + 2);
      return {
        list: PatternList.fromEntries([stars, `d*/${stars}`], ""),
        pairs: PatternList.fromEntries(["*ab".repeat(count)], ""),
        matched: shortPaths.map((_, index) => `d${String(index)}/${run}`),
        refused: shortPaths.map((_, index) => `d${String(index)}/${"acb".repeat(count)}ab`),
      };
    };
    const small = sized(64);
    const large = sized(1024);
    for (const { list, pairs, matched, refused } of [small, large]) {
      for (const path of matched) {
        expect(list.lastMatch(path, false)?.line).toBe(2);
      }
      for (const path of refused) {
        expect(pairs.lastMatch(path, false)).toBeUndefined();
      }
    }
    const both =
      ({ list, pairs, matched, refused }: typeof small) =>
      (): void => {
        askAll(list, matched)();
        askAll(pairs, refused)();
      };
    expect(growth(both(small), both(large), LINEAR_GROWTH)).toBeLessThan(LINEAR_GROWTH);
  });

  it("matches a star followed by a long fixed tail in linear time", () => {
    // An excluded path is judged before any length check, and a tree held in
    // memory has no limit on a name, so a hostile line can meet a long path.
    // git matches `*` + 16,000 `a` + `b` against 32,000 `a` + `b`.
    // Inverted against an earlier version of the matcher, which walked
    // the tail from every position: the two measures gave 256 and 190, and
    // each failed.
    const fixed = (length: number) => {
      const tail = "a".repeat(length);
      return {
        list: PatternList.fromEntries([`*${tail}b`], ""),
        paths: [`${tail}${tail}b`, `${tail}${tail}c`],
      };
    };
    const smallFixed = fixed(1_000);
    const largeFixed = fixed(16_000);
    for (const { list, paths } of [smallFixed, largeFixed]) {
      expect(list.lastMatch(paths[0] ?? "", false)?.line).toBe(1);
      expect(list.lastMatch(paths[1] ?? "", false)).toBeUndefined();
    }
    expect(
      growth(
        askAll(smallFixed.list, smallFixed.paths),
        askAll(largeFixed.list, largeFixed.paths),
        LINEAR_GROWTH,
      ),
    ).toBeLessThan(LINEAR_GROWTH);
    // A tail of `?` is fixed too: `*` + 1,024 `?` + `bc` against a name
    // of 1,028 `b` and a `c`.
    const marks = (count: number) => ({
      list: PatternList.fromEntries([`*${"?".repeat(count)}bc`], ""),
      paths: shortPaths.map((_, index) => `d${String(index)}/${"b".repeat(count + 4)}c`),
    });
    const smallMarks = marks(64);
    const largeMarks = marks(1024);
    for (const { list, paths } of [smallMarks, largeMarks]) {
      for (const path of paths) {
        expect(list.lastMatch(path, false)?.line).toBe(1);
      }
    }
    expect(
      growth(
        askAll(smallMarks.list, smallMarks.paths),
        askAll(largeMarks.list, largeMarks.paths),
        LINEAR_GROWTH,
      ),
    ).toBeLessThan(LINEAR_GROWTH);
  });

  it("refuses a path a pattern repeating a double star segment nearly matches cheaply", () => {
    // Each `**/a*/` can take any directory of the path, whose bytes and whose end pass every check
    // before the walk: only the walk finds that no `b` starts the last name. A matcher that tries
    // every way to place the segments, as this package's earlier one did, never ends here.
    const directories = "ab/".repeat(200);
    const repeated = (count: number): PatternList =>
      PatternList.fromEntries([`${"**/a*/".repeat(count)}b*c`], "");
    const small = repeated(4);
    const large = repeated(64);
    for (const list of [small, large]) {
      expect(list.lastMatch(`${directories}cbc`, false)).toBeUndefined();
      expect(list.lastMatch(`${directories}bbc`, false)?.line).toBe(1);
    }
    const paths = [`${directories}cbc`];
    expect(growth(askAll(small, paths), askAll(large, paths), NO_GROWTH)).toBeLessThan(NO_GROWTH);
  });
});
