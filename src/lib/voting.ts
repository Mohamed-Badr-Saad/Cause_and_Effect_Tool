// Voting groups: detectors that vote together (1OO2 = any one of two, 2OO2 = both, 2OO4 = any two of four …).
//
// Charts write them in two ways:
//   one row per voting, with the detectors joined in the tag    FZ01DFIU005/006 1OO2  ·  FZ01DFIU005/006 2OO2
//   one row per detector, the voting in a column beside it      _FZ01DFIU005_01  1OO2  ·  _FZ01DFIU006_01  2OO2
//     (often followed by a row with no tag for the group voting: "2OO2 @50%LEL")
// Either way, each row means "this many of the group's detectors", not one detector on its own.
import type { Dataset } from './model';
import { compact, coreTag, expandTag, normTag } from './tags';

export interface Vote {
  n: number;
  m: number;
  /** "2OO2" */
  text: string;
  /** alarm level written with it ("50%LEL"), if any */
  level: string;
}

export interface VoteRow {
  /** entry key of the chart row */
  key: string;
  tag: string;
  vote: Vote;
  m: number;
  i: number;
}

export interface VoteGroup {
  id: string;
  /** one tag per detector, as the charts spell it */
  members: string[];
  memberKeys: string[];
  rows: VoteRow[];
}

/** "2OO2", "2oo3", "1 OO 2"; "2004" is how OCR reads 2OO4 (only accepted where a voting is expected). */
export function parseVote(s: string | undefined, loose = false): Vote | null {
  if (!s) return null;
  const t = s.toUpperCase();
  let mt = /(?:^|[^A-Z0-9])(\d{1,2})\s*OO\s*(\d{1,2})(?![0-9])/.exec(t);
  if (!mt && loose) mt = /^\s*([1-9])00([1-9])\b/.exec(t);
  if (!mt) return null;
  const n = +mt[1];
  const m = +mt[2];
  if (!n || !m || n > m) return null;
  const lv = /@\s*([<>]?\s*[\d.]+\s*%?\s*(?:LEL|LFL|PPM)?)/.exec(t);
  return { n, m, text: `${n}OO${m}`, level: lv ? lv[1].replace(/\s+/g, '') : '' };
}

/** A cell that holds nothing but a voting ("1OO2", "2oo3 @ 50%LEL"), whatever column it sits in. */
export const isVoteValue = (s: string | undefined) => !!s && /^\s*\d{1,2}\s*OO\s*\d{1,2}\b(\s*@.*)?\s*$/i.test(s);

/** Same detector however a chart spells it: "_FZ01DFIU005_01", "FZ01DFIU005", "%FZ01DFIU005_1". */
export function memberKey(tag: string): string {
  return compact(coreTag(tag).replace(/^_+/, '').replace(/_0?1$/, ''));
}

/** Instrument family: the tag without its running number, so neighbouring detectors of one group match. */
const family = (tag: string) => compact(coreTag(tag).replace(/^_+/, '').replace(/_\d+[A-Z]?$/, '')).replace(/\d+[A-Z]?$/, '');

/** Voting as people read it: "2oo2" (in most fonts "2OO2" looks like "2002"). */
export const voteShort = (v: Vote) => `${v.n}oo${v.m}`;

/** Same for a Voting value as written in a sheet: "1OO2 @20%LEL / 2004" → "1oo2 @20%LEL / 2oo4". */
export function showVoting(s: string): string {
  return s.replace(/(^|[^A-Z0-9])(\d{1,2})\s*OO\s*(\d{1,2})(?![0-9])/gi, '$1$2oo$3').replace(/(^|[\s/])([1-9])00([1-9])(?=$|[\s/@])/g, '$1$2oo$3');
}

export function describeVote(v: Vote): string {
  if (v.m === 1) return 'single detector';
  if (v.n === 1) return `any 1 of ${v.m} detectors`;
  if (v.n === v.m) return v.m === 2 ? 'both detectors' : `all ${v.m} detectors`;
  return `any ${v.n} of ${v.m} detectors`;
}

/** Detectors named by a group tag: "A/B/C", or a range "FZ30DFIU5001-20". */
export function groupMembers(tag: string): string[] {
  const core = coreTag(tag);
  if (core.includes('/')) return expandTag(tag);
  const rg = /^(.*?)(\d+)-(\d+)(_\d{1,2})?$/.exec(core);
  if (!rg) return [];
  const [, pre, a, b0, sfx = ''] = rg;
  const b = b0.length < a.length ? a.slice(0, a.length - b0.length) + b0 : b0;
  const from = +a, to = +b;
  if (!(to > from) || to - from > 40) return [];
  const out: string[] = [];
  for (let k = from; k <= to; k++) out.push(pre + String(k).padStart(a.length, '0') + sfx);
  return out;
}

interface CauseRow {
  key: string;
  tag: string;
  vote: Vote | null;
}

/**
 * @param voteOf voting of a cause row: from its tag, else from a Voting column of the same sheet
 */
export function buildVoteGroups(
  ds: Dataset,
  voteOf: (mi: number, ci: number) => Vote | null
): { groups: VoteGroup[]; byMember: Map<string, number[]> } {
  const byId = new Map<string, VoteGroup>();
  const add = (members: string[], row: VoteRow | null) => {
    const keys = [...new Set(members.map(memberKey))].filter(Boolean);
    if (keys.length < 2) return;
    const id = [...keys].sort().join('|');
    let g = byId.get(id);
    if (!g) {
      g = { id, members: [], memberKeys: [], rows: [] };
      byId.set(id, g);
    }
    members.forEach((t) => {
      const k = memberKey(t);
      if (!g!.memberKeys.includes(k)) {
        g!.memberKeys.push(k);
        g!.members.push(t);
      }
    });
    if (row && !g.rows.some((r) => r.key === row.key && r.m === row.m)) g.rows.push(row);
  };

  ds.matrices.forEach((mx, mi) => {
    const rows: CauseRow[] = mx.causes.map((c, ci) => ({ key: normTag(c.tag), tag: c.tag, vote: voteOf(mi, ci) }));
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.vote || r.vote.m < 2) continue;
      const joined = groupMembers(r.tag);
      if (joined.length) {
        // detectors joined in the tag
        add(joined, { key: r.key, tag: r.tag, vote: r.vote, m: mi, i });
        continue;
      }
      // one detector per row: gather the neighbours of the same family up to the group size
      const m = r.vote.m;
      if (m > 8) continue;
      const fam = family(r.tag);
      const members = [r.tag];
      const voted: { r: CauseRow; i: number }[] = [{ r, i }];
      let j = i + 1;
      for (; j < rows.length && members.length < m; j++) {
        const s = rows[j];
        if (groupMembers(s.tag).length || family(s.tag) !== fam) break;
        if (s.vote && s.vote.m !== m) break;
        if (members.some((t) => memberKey(t) === memberKey(s.tag))) break;
        members.push(s.tag);
        if (s.vote) voted.push({ r: s, i: j });
      }
      // a group needs a second detector, and either a second voting or the full count of detectors
      if (members.length < 2 || (voted.length < 2 && members.length < m)) continue;
      for (const v of voted) add(members, { key: v.r.key, tag: v.r.tag, vote: v.r.vote!, m: mi, i: v.i });
      i = j - 1;
    }
  });

  const groups = [...byId.values()];
  // 1OO1 rows of a detector that also votes in a group ("FZ08DFIU003_01 1OO1 @ 70%LEL" beside "FZ08DFIU003/4_01 2OO2")
  const byKey = new Map<string, VoteGroup[]>();
  for (const g of groups) for (const k of g.memberKeys) byKey.set(k, [...(byKey.get(k) ?? []), g]);
  ds.matrices.forEach((mx, mi) =>
    mx.causes.forEach((c, i) => {
      if (groupMembers(c.tag).length) return;
      const v = voteOf(mi, i);
      if (!v || v.m !== 1) return;
      for (const g of byKey.get(memberKey(c.tag)) ?? [])
        if (!g.rows.some((r) => r.key === normTag(c.tag))) g.rows.push({ key: normTag(c.tag), tag: c.tag, vote: v, m: mi, i });
    })
  );
  for (const g of groups) g.rows.sort((a, b) => a.vote.n - b.vote.n || a.vote.level.localeCompare(b.vote.level, undefined, { numeric: true }) || a.m - b.m || a.i - b.i);
  const byMember = new Map<string, number[]>();
  groups.forEach((g, gi) => {
    for (const k of g.memberKeys) {
      const l = byMember.get(k);
      if (!l) byMember.set(k, [gi]);
      else if (!l.includes(gi)) l.push(gi);
    }
  });
  return { groups, byMember };
}
