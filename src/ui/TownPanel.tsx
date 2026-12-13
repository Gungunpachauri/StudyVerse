import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { GoalBar, PeopleList } from './TownSocial';
import { Modal } from './Modal';
import { bus } from '../game/events';
import {
  claimPlot,
  clearInviteFromUrl,
  canStartTown,
  createTown,
  foundHousehold,
  inviteFromUrl,
  inviteLinkFor,
  joinHousehold,
  joinTown,
  leaveHousehold,
  myHousehold,
  myMember,
  PLOT_COUNT,
  removeMember,
  resetHouseInvite,
  resetTownInvite,
  town,
} from '../net/town';

/** Copy a link, or show it to copy by hand when the clipboard is not allowed. */
async function copyLink(link: string | null, what: string) {
  if (!link) return;
  await navigator.clipboard.writeText(link).catch(() => prompt(`Copy this link and send it:`, link));
  bus.emit('toast', `${what} copied! Send it to them on WhatsApp or anywhere.`);
}

/** Runs an action, showing a short message if it fails. */
function useAction() {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, failMsg = 'That did not work. Try again.') => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      console.warn('[studyverse] town', e);
      bus.emit('toast', failMsg);
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

/** Everything about your town: joining it, your house and plot, inviting people, and the owner's tools. */
export function TownPanel({ onClose }: { onClose: () => void }) {
  const s = useStore(town);
  const me = myMember(s);
  const house = myHousehold(s);

  let body;
  if (!s.me) body = <p className="lead">Sign in to join or start a town.</p>;
  else if (s.loading) body = <p className="lead">Finding your town...</p>;
  // In a town but my membership not loaded yet (it reloads after some writes): wait rather than flash "no town".
  else if (s.townId && !me && !s.removed) body = <p className="lead">Finding your town...</p>;
  else if (!s.townId || !me) body = <NoTown removed={s.removed} />;
  else if (!house) body = <NoHouse />;
  else if (!house.plot) body = <PickPlot />;
  else body = <InTown onClose={onClose} />;

  return (
    <Modal title={s.info?.name ?? 'Town'} onClose={onClose} wide>
      {body}
    </Modal>
  );
}

function NoTown({ removed }: { removed: boolean }) {
  const invite = inviteFromUrl();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [maker, setMaker] = useState(false);
  const { busy, run } = useAction();
  useEffect(() => {
    if (!invite) canStartTown().then(setMaker);
  }, [invite]);

  return (
    <>
      {removed && <p className="lead">You are no longer in your old town.</p>}
      {invite ? (
        <>
          <p className="lead">
            {invite.house
              ? 'You have been invited to live in a house in a town.'
              : 'You have been invited to a town. Join it to get a house of your own next to your friends.'}
          </p>
          <div className="actions">
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const err = await joinTown(invite);
                  if (err) {
                    setError(err === 'bad-invite' ? 'This invite link no longer works. Ask for a new one.' : 'Could not join. Try again.');
                    return;
                  }
                  // A house link moves them in too, in the same click.
                  if (invite.house && invite.houseCode && !(await joinHousehold(invite.house, invite.houseCode))) {
                    bus.emit('toast', 'You joined the town, but the house link no longer works. Start your own house or ask for a new link.');
                  }
                  clearInviteFromUrl();
                })
              }
            >
              {invite.house ? 'Join and move in' : 'Join the town'}
            </button>
          </div>
          {error && <p className="hint">{error}</p>}
        </>
      ) : !maker ? (
        <p className="lead">Towns are invite-only. Open the invite link a friend sent you to move in.</p>
      ) : (
        <>
          <p className="lead">Start your town, then invite people to it.</p>
          <label className="field-label" htmlFor="town-name">
            Town name
          </label>
          <div className="row-inline">
            <input id="town-name" value={name} maxLength={40} placeholder="Maple Hollow" onChange={(e) => setName(e.target.value)} />
            <button className="primary" disabled={busy} onClick={() => run(() => createTown(name))}>
              Start a town
            </button>
          </div>
        </>
      )}
    </>
  );
}

function NoHouse() {
  const invite = inviteFromUrl();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const { busy, run } = useAction();
  const s = useStore(town);
  const invitedTo = invite?.house ? s.households[invite.house] : null;

  return (
    <>
      <p className="lead">Welcome! Next, your house: move in with someone, or start one of your own.</p>
      {invite?.house && invite.houseCode && (
        <>
          <h3>Move in</h3>
          <p className="small muted">You were invited into {invitedTo ? `"${invitedTo.name}"` : 'a house'}.</p>
          <div className="actions">
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const ok = await joinHousehold(invite.house!, invite.houseCode!);
                  if (ok) clearInviteFromUrl();
                  else setError('This house link no longer works. Ask for a new one.');
                })
              }
            >
              Move in
            </button>
          </div>
          {error && <p className="hint">{error}</p>}
        </>
      )}
      <h3>Start a new house</h3>
      <p className="small muted">For you alone, or for you and your partner or friends (invite them next).</p>
      <div className="row-inline">
        <input value={name} maxLength={40} placeholder="Our little house" onChange={(e) => setName(e.target.value)} />
        <button disabled={busy} onClick={() => run(() => foundHousehold(name))}>
          Start a house
        </button>
      </div>
    </>
  );
}

function PickPlot() {
  const s = useStore(town);
  const { busy, run } = useAction();
  return (
    <>
      <p className="lead">Pick a free plot for your house. Your neighbours' houses are already on theirs.</p>
      <div className="plots">
        {Array.from({ length: PLOT_COUNT }, (_, i) => String(i + 1)).map((plot) => {
          const owner = s.plots[plot];
          const name = owner ? (s.households[owner]?.name ?? 'Taken') : null;
          return (
            <button
              key={plot}
              className={`plot${owner ? ' taken' : ''}`}
              disabled={!!owner || busy}
              aria-label={name ? `Plot ${plot}: ${name}` : `Plot ${plot}: free`}
              onClick={() => run(async () => (await claimPlot(plot)) || bus.emit('toast', 'Someone just took that plot. Pick another.'))}
            >
              <b>{plot}</b>
              <span>{name ?? 'Free'}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

function InTown({ onClose }: { onClose: () => void }) {
  const s = useStore(town);
  const me = myMember(s)!;
  const house = myHousehold(s)!;
  const isOwner = s.info?.owner === s.me?.uid;
  const { busy, run } = useAction();
  const [tab, setTab] = useState<'home' | 'invite' | 'town' | 'owner'>('home');
  const nameOf = (uid: string) => s.members.find((m) => m.uid === uid)?.name ?? 'Someone';
  const houses = Object.entries(s.plots)
    .map(([plot, hh]) => ({ plot, h: s.households[hh] }))
    .filter((x) => x.h)
    .sort((a, b) => Number(a.plot) - Number(b.plot));
  const homeless = s.members.filter((m) => !m.household);

  const ownerName = s.info?.owner ? (isOwner ? 'you' : nameOf(s.info.owner)) : null;
  const housemates = house.members.filter((u) => u !== me.uid).map(nameOf);
  const tabs = [['home', 'Home'], ['invite', 'Invite'], ['town', 'Town'], ...(isOwner ? [['owner', 'Owner']] : [])] as const;

  return (
    <div className="town-tabs">
      <p className="lead">
        {s.members.length} {s.members.length === 1 ? 'person' : 'people'} · {houses.length} {houses.length === 1 ? 'house' : 'houses'}
        {ownerName ? ` · Owner: ${ownerName}` : ''}
      </p>
      <div className="tabbar" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id as typeof tab)}>
            {label}
          </button>
        ))}
      </div>
      <div className="tab-page" role="tabpanel">
        {tab === 'home' && (
          <>
            <h3>Your house</h3>
            <p className="small">
              <b>{house.name}</b>, plot {house.plot}. Lives here: you{housemates.length ? ` and ${housemates.join(', ')}` : ''}.
            </p>
            <div className="actions">
              <button
                className="primary"
                onClick={() => {
                  onClose();
                  bus.emit('go-home');
                }}
              >
                Go to my house
              </button>
            </div>

            <h3>House settings</h3>
            <div className="town-rows">
              <button
                disabled={busy}
                onClick={() =>
                  confirm('Replace the house invite link? The old house link stops working.') &&
                  run(async () => {
                    await resetHouseInvite();
                    bus.emit('toast', 'Done. The old house link no longer works.');
                  })
                }
              >
                Replace the house invite link
              </button>
              <p className="hint">The old house link stops working. Nobody has to move out.</p>
              <button
                className="danger"
                disabled={busy}
                onClick={() =>
                  confirm(`Move out of ${house.name}? You'll need to start or join another house. ${house.name} stays for the others.`) &&
                  run(() => leaveHousehold())
                }
              >
                Move out of {house.name}
              </button>
              <p className="hint">Only if you're moving to another house.</p>
            </div>
          </>
        )}
        {tab === 'invite' && (
          <>
            <div className="town-rows">
              <button onClick={() => copyLink(inviteLinkFor(true), 'Link')}>Invite your partner or housemate</button>
              <p className="hint">They move into {house.name} with you.</p>
              <button onClick={() => copyLink(inviteLinkFor(false), 'Link')}>Invite a friend</button>
              <p className="hint">They join the town and get a house of their own.</p>
            </div>
          </>
        )}
        {tab === 'town' && (
          <>
            <GoalBar />
            <h3>Houses</h3>
            <ul className="town-list">
              {houses.map(({ plot, h }) => (
                <li key={plot}>
                  <b>
                    Plot {plot} · {h!.name}:
                  </b>{' '}
                  <span className="muted">{h!.members.map((u) => (u === me.uid ? 'you' : nameOf(u))).join(', ') || 'empty'}</span>
                </li>
              ))}
              {homeless.map((m) => (
                <li key={m.uid} className="muted">
                  {m.name}: no house yet
                </li>
              ))}
            </ul>

            <PeopleList />
          </>
        )}
        {tab === 'owner' && (
          <>
            <p className="hint">Only you see this tab, because you started this town.</p>
            <div className="town-rows">
              <button
                disabled={busy}
                onClick={() =>
                  confirm('Replace the town invite link? The old link stops working. Everyone already in the town stays.') &&
                  run(async () => {
                    await resetTownInvite();
                    bus.emit('toast', 'Done. The old town link no longer works.');
                  })
                }
              >
                Replace the town invite link
              </button>
              <p className="hint">Use this if a link reached the wrong person. The old link stops working.</p>
            </div>
            {s.members.length > 1 && (
              <>
                <p className="small">Remove someone from the town (they lose access and can't come back with the old link):</p>
                <ul className="town-list">
                  {s.members
                    .filter((m) => m.uid !== me.uid)
                    .map((m) => (
                      <li key={m.uid}>
                        {m.name}{' '}
                        <button
                          className="ghost small"
                          disabled={busy}
                          onClick={() =>
                            confirm(`Remove ${m.name} from the town? They lose access and can't rejoin with the invite link.`) && run(() => removeMember(m.uid))
                          }
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
