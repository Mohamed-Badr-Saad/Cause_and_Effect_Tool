import { useMemo } from 'react';
import { effectsOf, entryDesc, type CEIndex, type Entry, type LinkRow } from '../lib/ceIndex';
import { describeVote, groupMembers, showVoting, voteShort, type VoteGroup, type VoteRow } from '../lib/voting';
import { href, navigate } from '../lib/router';
import { useApp } from '../lib/context';
import { CodeChip, TagLink } from './bits';
import { downloadXlsx } from '../lib/xlsxWrite';

const voteLabel = (r: VoteRow) => voteShort(r.vote) + (r.vote.level ? ` @ ${r.vote.level}` : '');

/** Detector tags of a group, linked when the detector has a page of its own. */
function Members({ ix, g, current }: { ix: CEIndex; g: VoteGroup; current: Entry }) {
  return (
    <span className="vote-members">
      {g.members.map((t, i) => {
        const key = ix.memberEntries.get(g.memberKeys[i])?.[0];
        const on = key === current.key;
        return key && !on ? (
          <TagLink key={t} tag={ix.byKey.get(key)!.tag} />
        ) : (
          <span key={t} className={'tag' + (on ? ' on' : '')}>
            {key ? ix.byKey.get(key)!.tag : t}
          </span>
        );
      })}
    </span>
  );
}

/** Each voting of the group the signal belongs to, with how many effects it has. */
export function VotingPanel({ ix, entry, groups, onTable }: { ix: CEIndex; entry: Entry; groups: VoteGroup[]; onTable: () => void }) {
  const { ds } = useApp();
  return (
    <section className="vote-panel" aria-label="Voting group">
      {groups.map((g) => {
        const sheets = new Set(g.rows.map((r) => r.m));
        const own = g.rows.find((r) => r.key === entry.key);
        // a detector's own chart row that carries a group voting (one detector per row charts)
        const groupTag = groupMembers(entry.tag).length > 1;
        const ownVoting = groupTag ? undefined : entry.data.find((d) => d.values.some((v) => v.label === 'Voting'))?.values.find((v) => v.label === 'Voting')?.value;
        const ownIsDetector = own && own.vote.m > 1 && !/[/]/.test(entry.tag) && !/\dOO\d/i.test(entry.tag);
        return (
          <div className="vote-group" key={g.id}>
            <div className="vote-head">
              <h2>Voting group</h2>
              <span className="vote-count">{g.members.length} detectors</span>
              <Members ix={ix} g={g} current={entry} />
            </div>
            {ownIsDetector && (
              <p className="vote-hint">
                On the chart this detector's row carries the group's <b>{voteLabel(own!)}</b> voting: its effects need{' '}
                {describeVote(own!.vote)} of the group, not this detector alone.
              </p>
            )}
            {!own && (
              <p className="vote-hint">
                {groupTag
                  ? 'This group tag has no row of its own in the imported sheets; the chart lists its detectors one per row. Its votings are below.'
                  : "This detector has no row of its own; it acts through the group's votings below."}
                {ownVoting && (
                  <>
                    {' '}The voting written beside it ({showVoting(ownVoting)}) is the group's voting printed on its line.
                  </>
                )}
              </p>
            )}
            <ol className="vote-rows">
              {g.rows.map((r) => {
                const n = effectsOf(ix, r.key).length;
                const here = r.key === entry.key;
                return (
                  <li key={r.key + r.m} className={here ? 'here' : ''}>
                    <a href={href('signal', r.key)} aria-current={here ? 'page' : undefined}>
                      <span className="vote-badge" data-n={r.vote.n === r.vote.m && r.vote.m > 1 ? 'all' : r.vote.n}>
                        {voteShort(r.vote)}
                      </span>
                      <span className="vote-lvl">{r.vote.level ? `@ ${r.vote.level}` : ''}</span>
                      <span className="vote-what">{r.vote.m === 1 ? `${r.tag.split(' ')[0]} alone` : describeVote(r.vote)}</span>
                      <span className="vote-tag">
                        {r.tag}
                        {sheets.size > 1 && <span className="vote-sheet"> · {ds.matrices[r.m].name}</span>}
                      </span>
                      <span className="vote-n">
                        <strong>{n}</strong> effect{n === 1 ? '' : 's'}
                      </span>
                    </a>
                  </li>
                );
              })}
            </ol>
            {g.rows.length > 1 && (
              <button className="link" onClick={onTable}>
                Compare the effects of each voting
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}

/** Effects of every voting of the group side by side: which ones come at 1OO2 and which only at 2OO2. */
export function VotingTable({ ix, groups, signalTag }: { ix: CEIndex; groups: VoteGroup[]; signalTag: string }) {
  return (
    <>
      {groups.map((g) => (
        <VotingGroupTable key={g.id} ix={ix} g={g} signalTag={signalTag} several={groups.length > 1} />
      ))}
    </>
  );
}

function VotingGroupTable({ ix, g, signalTag, several }: { ix: CEIndex; g: VoteGroup; signalTag: string; several: boolean }) {
  const cols = g.rows;
  const rows = useMemo(() => {
    const m = new Map<string, { key: string; tag: string; desc: string; codes: (LinkRow | undefined)[]; first: number; order: number }>();
    cols.forEach((c, ci) => {
      for (const l of effectsOf(ix, c.key)) {
        let r = m.get(l.otherKey);
        if (!r) {
          r = { key: l.otherKey, tag: l.other.tag, desc: l.other.desc || entryDesc(ix.byKey.get(l.otherKey)), codes: cols.map(() => undefined), first: ci, order: l.m * 10000 + l.j };
          m.set(l.otherKey, r);
        }
        if (!r.codes[ci]) r.codes[ci] = l;
      }
    });
    return [...m.values()].sort((a, b) => a.first - b.first || a.order - b.order);
  }, [ix, cols]);

  const doExport = () => {
    const header = ['Effect tag', 'Description', ...cols.map((c) => `${voteLabel(c)} (${c.tag})`)];
    downloadXlsx(
      [
        {
          name: 'Effects by voting',
          rows: [
            ['Voting group', g.members.join(', ')],
            [],
            header,
            ...rows.map((r) => [r.tag, r.desc, ...r.codes.map((c) => c?.code ?? '')]),
          ],
          titleRows: [0],
          headerRows: [2],
          widths: [26, 56, ...cols.map(() => 22)],
        },
      ],
      `${signalTag.replace(/\//g, '-')} voting.xlsx`
    );
  };

  return (
    <section className="vote-table">
      <div className="toolbar">
        <p className="showing">
          {several && <b>{g.members.join(', ')}: </b>}
          {rows.length} effects across {cols.length} votings. A mark shows the voting that acts on the effect.
        </p>
        <div className="spacer" />
        <button className="btn" onClick={doExport}>
          Export to Excel
        </button>
      </div>
      <div className="table-wrap">
        <table className="grid vote-grid">
          <thead>
            <tr>
              <th className="c-tag">Effect tag</th>
              <th className="c-desc">Description</th>
              {cols.map((c) => (
                <th key={c.key + c.m} className="c-vote" title={c.tag}>
                  <a href={href('signal', c.key)}>
                    <span className="vote-badge" data-n={c.vote.n === c.vote.m && c.vote.m > 1 ? 'all' : c.vote.n}>
                      {voteShort(c.vote)}
                    </span>
                    {c.vote.level && <span className="vote-lvl">{c.vote.level}</span>}
                    {c.vote.m === 1 && <span className="vote-lvl">{c.tag.split(' ')[0]}</span>}
                  </a>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} onClick={(e) => (e.target as HTMLElement).closest('a,button') || navigate(href('signal', r.key))}>
                <td className="c-tag">
                  <TagLink tag={r.tag} />
                  <div className="vote-sub">{r.desc}</div>
                </td>
                <td className="c-desc">{r.desc}</td>
                {r.codes.map((c, i) => (
                  <td key={i} className="c-vote">
                    {c ? <CodeChip code={c.code} /> : <span className="vote-none" aria-label="no action">·</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
