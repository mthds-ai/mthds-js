// The exclusion patterns of a method tree: reads a `.gitignore` file, or the
// manifest's `[package] exclude` entries, into a list of patterns with git's
// pattern semantics, and says which pattern of the list decides one path.
//
// Written on 2026-11-30 in a clean room, from a behavioural brief and git's
// user documentation (the manual pages gitignore(5) and git-check-ignore(1)),
// with the installed `git` binary used only as a black-box oracle; corrected
// in a second clean-room pass on 2026-11-30, then a third, a fourth, a fifth
// and a sixth on the same day, each from a written correction and the same
// oracle. Neither git's source nor any other implementation of glob or
// ignore-file matching was consulted.
//
// This repository owns the file, and `pipelex-js`, where it was written,
// vendors it byte for byte. So it imports nothing, and it compiles unedited
// under both repositories' compiler options.
//
// A pattern is compiled into steps over UTF-8 bytes: a byte that must
// appear, a reference to a set of byte ranges, one of two kinds of run, or a
// fork that reads nothing. A set's members are joined into sorted ranges, at
// most 128 whatever the pattern lists, so a byte is tested against a set in
// at most eight halvings. A list keeps the steps of all its patterns in one
// typed array, their sets in a second and five numbers per pattern in a
// third: at most 4 bytes for each byte of a pattern once normalized to NFC
// (which lengthens a few rare characters, at most threefold), 8 more for
// each byte of a bracket expression, 24 for each pattern and 20 for the
// whole list.
//
// A pattern is tried on a path only once cheap checks have let the path
// through: it holds as many bytes as the pattern must read, a byte of the
// narrowest span a name pattern needs one of, and as many slashes as a
// pattern with no `**` reads. The steps after the pattern's last run, its
// fixed tail, are then compared with the path's last bytes; the bytes the
// rest of the pattern names must appear in the rest of the path in their
// order; and only then is the rest walked over it, once, against the sorted
// positions still alive, a position that a later run of the same segment
// reaches as well being dropped.
//
// What a question costs: time in proportion to the pattern's length plus
// the path's length times the number of positions alive at once. For each
// segment of the pattern that the path may be in at once, which is one
// unless a `**` came before, that number is at most three more than the
// longest stretch of steps that each read one byte between two runs, the
// fixed tail left out. So it stays a few, and a question costs about the
// path's length plus the pattern's, except in two shapes: a run followed by
// a long stretch of such steps and then by a further run (`*` + 250 `?` +
// `b*` against a path of `a`), and a `**` followed by many segments (`**/` +
// `*/` repeated, against a deep path). There a question costs up to the
// path's length times the pattern's, and never more.

/** What `get` answers past either end of an array: the end of a program. */
const END = -1;
/**
 * A step that reads nothing, written before the `SPAN` of a `**` followed by
 * a `/`: go on to that span, or skip both it and the `/` after it.
 */
const FORK = -2;
/** A step that reads any run of bytes, slashes included. */
const SPAN = -3;
// A step below `SPAN` reads any run of bytes holding no `/`, `*` in pathname
// mode, and is written `-5 - s`, where `s` is the last `/` step before it,
// or -1 for none.

/** The ASCII character classes, each as pairs of first and last character. */
const CLASSES = new Map(
  Object.entries({
    alnum: "09AZaz",
    alpha: "AZaz",
    blank: "\t\t  ",
    cntrl: "\0\x1f\x7f\x7f",
    digit: "09",
    graph: "!~",
    lower: "az",
    print: " ~",
    punct: "!/:@[`{~",
    space: "\t\n\r\r  ",
    upper: "AZ",
    xdigit: "09AFaf",
  }),
);

const encoder = new TextEncoder();
// Keeps every byte order mark, so that a class name is compared byte for
// byte: a name is all ASCII once decoded only if its bytes were.
const nameDecoder = new TextDecoder("utf-8", { ignoreBOM: true });

/** The number at `k`, or `END` when `k` is outside the array. */
const get = (array: number[], k: number): number => array[k] ?? END;
/** The same for an `Int32Array`, so that the walk's reads stay monomorphic. */
const read = (array: Int32Array, k: number): number => array[k] ?? END;
/** The same for bytes. */
const byteAt = (bytes: Uint8Array, k: number): number => bytes[k] ?? END;

// The members of the bracket expression being read, gathered by first byte:
// `reaches` holds the highest last byte plus one for each first byte listed
// in `firsts`, and 0 for any other. Both are emptied as each expression
// starts, so an expression left unclosed leaves nothing behind.
const reaches = new Int32Array(256);
const firsts: number[] = [];

/** Adds the bytes from `low` to `high` to the bracket expression read. */
function addMember(low: number, high: number): void {
  const known = read(reaches, low);
  if (known === 0) firsts.push(low);
  reaches[low] = Math.max(known, high + 1);
}

/**
 * What `compile` answers about the steps it wrote. Each step is a byte value
 * (0 to 255), a set, a run, `SPAN` or `FORK`. A set is written
 * `256 + 2 * k + n`, where `k` is where its record starts in the set store
 * `compile` was given and `n` is 1 when it is negated. A record is a header,
 * the bitwise complement of its count of ranges and so below every byte,
 * followed by each range's first and last byte, the ranges in increasing
 * order and none touching another; record 0 is the empty set, which `?`
 * negates. `end` is where the steps written end. `need` counts the bytes a
 * match must read. `key` packs two bytes: from bit 0, the first byte of the
 * narrowest span of byte values the text must hold one of, and from bit 8,
 * its last byte. `slashes` counts the `/` steps, which are the text's
 * slashes one for one when no `SPAN` is written, and is -1 when one is.
 */
interface Compiled {
  readonly end: number;
  readonly need: number;
  readonly key: number;
  readonly slashes: number;
}

/**
 * Compiles a glob, writing its steps into `code` from `origin` and adding its
 * sets to `sets`, or answers `undefined` for a glob that can match nothing:
 * one ending in a lone backslash, holding a bracket expression that never
 * closes, or naming an unknown character class. A run of asterisks counts as
 * starting the pattern at the glob's start, or, when `head` is true, where
 * the literal text that opens the glob ends, at its first `*`, `?`, `[` or
 * `\`. `code` has room for one step per byte of the glob, and its three
 * numbers before `origin` are `END` or the last steps of another program,
 * none of which is a `FORK`, so looking back never leaves it.
 */
function compile(
  glob: Uint8Array,
  pathname: boolean,
  head: boolean,
  code: Int32Array,
  origin: number,
  sets: number[],
): Compiled | undefined {
  const at = (k: number): number => byteAt(glob, k);
  let n = origin;
  let segmentStart = head ? -1 : 0;
  let need = 0;
  let slash = -1;
  let slashes = 0;
  let spans = false;
  // The narrowest span of byte values the text must hold one of: that of a
  // byte, or of a set's ranges, that a match cannot get by without reading.
  // A negated set gives none, and with none the span holds every byte.
  let low = 0;
  let high = 255;
  // The first `]` at or after some position already passed, or -1 for none:
  // searched again only once reading has gone past it.
  let close = 0;
  let i = 0;
  while (i < glob.length) {
    const c = at(i++);
    if (segmentStart < 0 && (c === 42 || c === 63 || c === 91 || c === 92)) {
      segmentStart = i - 1;
    }
    if (c === 42) {
      const start = i - 1;
      while (at(i) === 42) i++;
      const after = at(i);
      const wholeSegment =
        pathname &&
        i - start > 1 &&
        (start === segmentStart || at(start - 1) === 47) &&
        (after === END || after === 47 || (after === 92 && at(i + 1) === 47));
      if (wholeSegment && after === 47) {
        // `**/` right after `**/` adds nothing to what the first one matches,
        // so it is dropped together with its `/`.
        if (read(code, n - 3) === FORK) {
          i++;
          continue;
        }
        // The fork may skip the `/` that follows, so that `/` is not needed.
        code[n++] = FORK;
        need--;
      }
      spans ||= wholeSegment || !pathname;
      code[n++] = wholeSegment || !pathname ? SPAN : -5 - slash;
      continue;
    }
    need++;
    let step = c;
    if (c === 92) {
      if (i === glob.length) return undefined;
      step = at(i++);
    } else if (c === 63) step = 257;
    else if (c === 91) {
      // The members are gathered by first byte, then written out in order
      // with every overlapping or adjacent pair joined. At most 128 ranges
      // survive whatever the member count, so a byte is tested against the
      // set in a bounded time.
      for (const low of firsts) reaches[low] = 0;
      firsts.length = 0;
      const negate = at(i) === 33 || at(i) === 94;
      if (negate) i++;
      for (let first = true; ; first = false) {
        let low = at(i++);
        if (low === END) return undefined;
        if (low === 93 && !first) break;
        // `[:` names a class when the first `]` after it follows a second
        // `:`; otherwise the `[` is an ordinary member.
        if (low === 91 && at(i) === 58) {
          if (close >= 0 && close <= i) close = glob.indexOf(93, i + 1);
          if (close > i + 1 && at(close - 1) === 58) {
            const ranges = CLASSES.get(nameDecoder.decode(glob.subarray(i + 1, close - 1)));
            if (ranges === undefined) return undefined;
            for (let r = 0; r < ranges.length; r += 2) {
              addMember(ranges.charCodeAt(r), ranges.charCodeAt(r + 1));
            }
            i = close + 1;
            continue;
          }
        }
        if (low === 92) low = at(i++);
        let high = low;
        if (at(i) === 45 && at(i + 1) !== 93) {
          high = at(i + 1);
          i += 2;
          if (high === 92) high = at(i++);
        }
        if (low === END || high === END) return undefined;
        addMember(low, Math.max(low, high));
      }
      const record = sets.length;
      // The header's place, held by a value low enough that the first range
      // never joins it.
      sets.push(-2);
      for (const low of firsts.sort((a, b) => a - b)) {
        const high = read(reaches, low) - 1;
        const last = sets.length - 1;
        if (low > get(sets, last) + 1) sets.push(low, high);
        else sets[last] = Math.max(get(sets, last), high);
      }
      sets[record] = ~((sets.length - record - 1) / 2);
      step = 256 + 2 * record + (negate ? 1 : 0);
    }
    if (step === 47) {
      slash = n - origin;
      slashes++;
    }
    // A byte, or a set that is not negated, that no fork lets a match skip.
    let first = step;
    let last = step;
    if (step > 255) {
      const record = (step - 256) >> 1;
      first = get(sets, record + 1);
      last = get(sets, record + 2 * ~get(sets, record));
    }
    if (last - first < high - low && (step < 256 || step % 2 === 0) && read(code, n - 2) !== FORK) {
      low = first;
      high = last;
    }
    code[n++] = step;
  }
  return {
    end: n,
    need,
    slashes: spans ? -1 : slashes,
    key: low | (high << 8),
  };
}

/** Whether one step that reads a single byte accepts `byte`. */
function accepts(sets: Int32Array, step: number, byte: number, pathname: boolean): boolean {
  if (step < 256) return step === byte;
  if (pathname && byte === 47) return false;
  // The ranges are in increasing order and apart, so a binary search counts
  // those starting at or below the byte, and the last of them is the only
  // one that may hold it. With none, the header, below every byte, is read.
  const record = (step - 256) >> 1;
  let below = 0;
  for (let size = ~read(sets, record); size > 0; ) {
    const half = size >> 1;
    if (read(sets, record + 1 + 2 * (below + half)) > byte) size = half;
    else {
      below += half + 1;
      size -= half + 1;
    }
  }
  const inside = byte <= read(sets, record + 2 * below);
  return inside !== ((step & 1) === 1);
}

/**
 * Adds `from`, and every position it reaches without reading a byte, to the
 * `count` increasing positions at the start of `into`, and answers the new
 * count. A run reads whatever a position before it would read on its way
 * there, unless that way holds a `/` step and the run reads no `/`, so as a
 * run is added every position after the last `/` step before it is dropped,
 * and as a `SPAN` or `FORK` is added, every position. What is left is, for
 * each segment the text may be in, at most one position before its first
 * run, a fork, the last run alive and the steps after that run up to the
 * next one. Two of the positions a walk adds from never reach the same one:
 * the first would have been dropped.
 */
function reach(steps: Int32Array, into: Int32Array, count: number, from: number): number {
  for (let p = from, end = from; p <= end; p++) {
    const step = read(steps, p);
    if (step < END) {
      while (count > 0 && read(into, count - 1) > -5 - step) count--;
      end = Math.max(end, p + (step === FORK ? 3 : 1));
    }
    into[count++] = p;
  }
  return count;
}

const shortLive = new Int32Array(64);
const shortNext = new Int32Array(64);

/**
 * Whether the compiled steps from `at` to `end` in `code` match the whole of
 * a text. The fixed tail is compared first, then the rest is walked: reading
 * past its last step answers `END`, the end position, and the positions
 * alive before and after each byte are kept in increasing order, each at
 * most once.
 */
function run(
  code: Int32Array,
  at: number,
  end: number,
  sets: Int32Array,
  text: Uint8Array,
  pathname: boolean,
): boolean {
  // The fixed tail, the steps after the last one that reads other than one
  // byte, or after the `/` a fork may skip, can only read the text's last
  // bytes, one each: they are compared with those, from the end, and the
  // steps before them must match the rest of the text. The step before a
  // program is always an `END`, so the tail stops there at the latest, and
  // every tail step counts in `need`, which the text's length covers.
  let size = text.length;
  while (read(code, end - 1) >= 0 && read(code, end - 3) !== FORK) {
    const step = read(code, --end);
    if (!accepts(sets, step, byteAt(text, --size), pathname)) return false;
  }
  const head = text.subarray(0, size);
  // Every step that must read a byte reads one of its own, in order, so the
  // bytes those steps fix must appear in the rest of the text in that order;
  // the `/` two steps after a fork may be skipped, so it is not counted. The
  // steps before `at` are `END` or another program's, none of them a `FORK`.
  let j = at - 1;
  const needed = (): number => {
    do j++;
    while (j < end && (read(code, j) < 0 || read(code, j - 2) === FORK));
    return j < end ? read(code, j) : END;
  };
  let want = needed();
  for (const byte of head) {
    if (want === byte || want > 255) want = needed();
  }
  if (want !== END) return false;
  const steps = code.subarray(at, end);
  const length = steps.length;
  // A short program walks in two arrays kept for the purpose, a longer one
  // in two of its own.
  const small = length < 64;
  let live = small ? shortLive : new Int32Array(length + 1);
  let next = small ? shortNext : new Int32Array(length + 1);
  let count = reach(steps, live, 0, 0);
  for (const byte of head) {
    let added = 0;
    for (let k = 0; k < count; k++) {
      const p = read(live, k);
      const step = read(steps, p);
      if (step === SPAN || (step < SPAN && byte !== 47)) {
        added = reach(steps, next, added, p);
      } else if (step >= 0 && accepts(sets, step, byte, pathname)) {
        added = reach(steps, next, added, p + 1);
      }
    }
    if (added === 0) return false;
    const spent = live;
    live = next;
    next = spent;
    count = added;
  }
  return read(live, count - 1) === length;
}

/**
 * Whether a glob pattern matches a whole text, both given as bytes, with the
 * glob syntax of a `.gitignore` pattern.
 *
 * With `pathname` true, `*`, `?` and a bracket expression never match a `/`,
 * and a run of asterisks filling a whole segment matches across slashes,
 * together with the slash after it when that slash is not escaped. With
 * `pathname` false, `/` is an ordinary byte and every run of asterisks means
 * `*`. The pattern is matched as written, with no anchoring, no directory
 * rule and no negation.
 */
export function wildmatch(pattern: Uint8Array, text: Uint8Array, pathname: boolean): boolean {
  const code = new Int32Array(pattern.length + 3).fill(END);
  const sets = [-1];
  const compiled = compile(pattern, pathname, false, code, 3, sets);
  return (
    compiled !== undefined &&
    text.length >= compiled.need &&
    run(code, 3, compiled.end, new Int32Array(sets), text, pathname)
  );
}

/**
 * One pattern of a pattern list, as `PatternList.lastMatch` hands it back.
 */
export interface GitPattern {
  /** Whether the line started with `!`, so that a match re-includes. */
  readonly negative: boolean;
  /** The pattern's line in its file, or its entry's index plus one. */
  readonly line: number;
}

// The byte values present in the name of the path `lastMatch` is judging,
// one bit each: the first eight 32-bit numbers hold them, 32 values to a
// number, and the ninth one bit for each of those numbers that is not 0.
const present = new Int32Array(9);
const word = (k: number): number => read(present, k);

/** Records in `present` the byte values of a name. */
function survey(name: Uint8Array): void {
  present.fill(0);
  for (const byte of name) {
    present[byte >> 5] = word(byte >> 5) | (1 << (byte & 31));
    present[8] = word(8) | (1 << (byte >> 5));
  }
}

/**
 * Whether a byte value from `low` to `high` is present in the name last
 * surveyed.
 */
function occurs(low: number, high: number): boolean {
  const lowWord = low >> 5;
  const highWord = high >> 5;
  const first = word(lowWord) & (-1 << (low & 31));
  const last = word(highWord) & (-1 >>> (31 - (high & 31)));
  // The numbers strictly between the two, through the ninth one's bits.
  const between = word(8) & ((1 << highWord) - (2 << lowWord));
  return lowWord === highWord ? (first & last) !== 0 : (first | last | between) !== 0;
}

/**
 * A pattern list being built, its patterns added last first. `code` holds
 * `size` numbers in use, three `END` and then each program followed by an
 * `END`, and `END` in every place beyond.
 */
interface Builder {
  code: Int32Array;
  size: number;
  readonly sets: number[];
  readonly table: number[];
  /**
   * What tells apart the patterns already added: a pattern equal to one of
   * them is never the last match.
   */
  readonly added: Set<string>;
}

/**
 * Reads one line of a pattern source and adds it to a list being built,
 * unless it is no pattern, a pattern that can match nothing, or a pattern
 * equal to one added already, which comes later in the source: its steps go
 * to `code`, its sets to `sets`, and five numbers to `table` (see
 * `PatternList`).
 */
function readLine(line: string, number: number, list: Builder): void {
  // One final carriage return goes first; only then does a NUL end the line,
  // so a carriage return the NUL leaves at the end is an ordinary character.
  let text = line.endsWith("\r") ? line.slice(0, -1) : line;
  const nul = text.indexOf("\0");
  if (nul >= 0) text = text.slice(0, nul);
  // Trailing spaces go, but for the first when an odd run of backslashes
  // comes before them: backslashes pair up from the left of their run, so
  // only then is the last one an escape, and that space is kept.
  let keep = text.length;
  while (text.endsWith(" ", keep)) keep--;
  let escapes = keep;
  while (text.endsWith("\\", escapes)) escapes--;
  text = text.slice(0, keep + ((keep - escapes) % 2));
  if (text === "" || text.startsWith("#")) return;
  const negative = text.startsWith("!");
  if (negative) text = text.slice(1);
  const dirOnly = text.endsWith("/");
  if (dirOnly) text = text.slice(0, -1);
  if (text === "") return;
  const anchored = text.includes("/");
  text = (anchored && text.startsWith("/") ? text.slice(1) : text).normalize("NFC");
  // Equal patterns match the same paths, so the later one always wins.
  const identity = (dirOnly ? "d" : "f") + (anchored ? "a" : "n") + text;
  if (list.added.has(identity)) return;
  list.added.add(identity);
  const { sets, table, size } = list;
  const glob = encoder.encode(text);
  // A program has at most one step per byte of its glob, and one `END`
  // follows it.
  if (list.code.length <= size + glob.length) {
    const grown = new Int32Array(2 * (size + glob.length) + 1).fill(END);
    grown.set(list.code);
    list.code = grown;
  }
  const setsBefore = sets.length;
  // A run of asterisks right after the literal text that opens the pattern,
  // up to its first `*`, `?`, `[` or `\`, counts as starting it. That changes
  // nothing for git's rules except where that text is not empty, does not
  // end with `/` and is followed by `**`: the reference runtime's reading,
  // where it parts from git.
  const compiled = compile(glob, true, true, list.code, size, sets);
  // A pattern that can match nothing can never be the last match, and the
  // steps it wrote are put back to `END`.
  if (compiled === undefined) {
    sets.length = setsBefore;
    list.code.fill(END, size, size + glob.length);
    return;
  }
  list.size = compiled.end + 1;
  table.push(
    size,
    compiled.need,
    compiled.key | (dirOnly ? 1 << 28 : 0) | (anchored ? 1 << 29 : 0),
    number * 2 + (negative ? 1 : 0),
    anchored ? compiled.slashes : -1,
  );
}

/**
 * The patterns of one source, in their order: one `.gitignore` file, or the
 * manifest's `[package] exclude` entries, relative to the directory `base`
 * (`""` for the tree's root). Built by the two factories, immutable after.
 */
export class PatternList {
  private constructor(
    private readonly base: string,
    /** The steps of every pattern, one pattern after another. */
    private readonly code: Int32Array,
    /** The sets the steps refer to. */
    private readonly sets: Int32Array,
    /**
     * Five numbers per pattern, the last of the source first, and none for
     * a pattern equal to a later one: where its steps start in `code`, how
     * many bytes a match must read, its compiled `key` with bit 28 set when
     * it matches directories only and bit 29 when it is matched against the
     * whole relative path, twice its line plus one when it is negative, and
     * the number of slashes a path must hold for it, or -1 for any number.
     * One more number closes the table: the length of `code`.
     */
    private readonly table: Int32Array,
  ) {}

  /**
   * The patterns of a `.gitignore` file, read from its bytes, or `undefined`
   * when the bytes, once one leading byte order mark is set aside, are not
   * well-formed UTF-8.
   */
  static fromBytes(data: Uint8Array, base: string): PatternList | undefined {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    } catch {
      return undefined;
    }
    return PatternList.fromEntries(text.split("\n"), base);
  }

  /**
   * The patterns of a manifest's `[package] exclude` entries, each entry read
   * as one line of an excludes file, with no byte order mark set aside.
   */
  static fromEntries(entries: readonly string[], base: string): PatternList {
    const list: Builder = {
      code: new Int32Array(3).fill(END),
      size: 3,
      sets: [-1],
      table: [],
      added: new Set(),
    };
    [...entries].reverse().forEach((entry, k) => {
      readLine(entry, entries.length - k, list);
    });
    const { code, size, sets, table } = list;
    table.push(size);
    return new PatternList(base, code.slice(0, size), new Int32Array(sets), new Int32Array(table));
  }

  /**
   * The last pattern of this list, in source order, that matches `treePath`,
   * a path from the tree's root lying strictly below `base`, or `undefined`
   * when none does or the path is not below `base`. `isDir` says whether the
   * path names a directory. Only this one path is judged, not its parents.
   */
  lastMatch(treePath: string, isDir: boolean): GitPattern | undefined {
    const { base, table } = this;
    const field = (k: number): number => read(table, k);
    if (base !== "" && !treePath.startsWith(base + "/")) return undefined;
    const path = encoder.encode(base === "" ? treePath : treePath.slice(base.length + 1));
    const start = path.lastIndexOf(47) + 1;
    const name = path.subarray(start);
    // A name pattern needs a byte of its key's span in the name, which is
    // surveyed when the first one asks.
    let surveyed = false;
    const nameHolds = (key: number): boolean => {
      if (!surveyed) survey(name);
      surveyed = true;
      return occurs(key & 255, (key >> 8) & 255);
    };
    // Without a `SPAN`, a pattern's `/` steps read the path's slashes one
    // for one, so a path holding another number of them is refused at once.
    let slashes = 0;
    for (const byte of path) if (byte === 47) slashes++;
    for (let r = 0; r < table.length - 1; r += 5) {
      const key = field(r + 2);
      const anchored = (key & (1 << 29)) !== 0;
      const from = anchored ? 0 : start;
      if (
        (isDir || (key & (1 << 28)) === 0) &&
        path.length - from >= field(r + 1) &&
        (field(r + 4) < 0 || field(r + 4) === slashes) &&
        (anchored || nameHolds(key)) &&
        run(this.code, field(r), field(r + 5) - 1, this.sets, anchored ? path : name, true)
      ) {
        const line = field(r + 3);
        return Object.freeze({ negative: (line & 1) === 1, line: line >> 1 });
      }
    }
    return undefined;
  }
}
