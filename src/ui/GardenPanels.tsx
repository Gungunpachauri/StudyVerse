import { useEffect, useState } from 'react';
import { useStore } from 'zustand';
import { game, useGame } from '../store/store';
import { peers } from '../net/peers';
import { myLook, together } from '../net/together';
import { ARBOUR_TABLE, firstName, live, liveReady, POND_GOAL } from '../net/townLive';
import { dayKey } from '../logic/time';
import { skyPhase } from '../game/sky';
import { gardenSeatAt, onGardenRug, peerInGarden, GROUP_NAMES, GROUP_SEATS, RUG_SEATS, type SeatGroup } from '../game/world/gardenMap';
import { gardenMix, playGarden, setGardenSound, type GardenSoundId } from './gardenSound';
import { Face } from './Face';
import { Modal } from './Modal';
import type { SkyMode } from '../store/types';

const GROUPS: SeatGroup[] = ['arbour', 'picnic1', 'picnic2', 'picnic3', 'picnic4', 'bench1', 'bench2', 'rug1', 'rug2', 'stump'];
const minsLeft = (t: number) => Math.max(1, Math.ceil((t - Date.now()) / 60000));

/** Today's lilies on the pond: the town's when signed in, else my own finished garden sessions. */
function useLilyCount() {
  const lilies = useStore(live, (s) => s.lilies);
  const sessions = useGame((s) => s.sessions);
  if (liveReady()) return lilies.length;
  const today = dayKey(Date.now());
  return sessions.filter((r) => r.place === 'garden' && r.completed && dayKey(r.endedAt) === today).length;
}

/**
 * The garden sign (board 10, "the accessible way to choose"): every table and solo spot, who sits there and what they
 * study, how long is left at the arbour, and today's lilies.
 */
export function GardenSign({ onClose }: { onClose: () => void }) {
  const list = useStore(peers, (s) => s.list);
  const tables = useStore(live, (s) => s.tables);
  const mySeat = useStore(live, (s) => s.gardenSeat);
  const me = useStore(together, (s) => s.me?.name ?? 'You');
  const active = useGame((s) => s.active);
  const subjects = useGame((s) => s.subjects);
  const lilies = useLilyCount();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const now = Date.now();
  const here = list.filter((p) => peerInGarden(p.pose));
  const sitting = here.filter((p) => p.pose?.sitting).map((p) => ({ p, seat: gardenSeatAt(p.pose!.x, p.pose!.y) }));
  const onRugs = here.filter((p) => p.pose?.sitting && onGardenRug(p.pose.x, p.pose.y));
  const free = GROUPS.reduce((n, g) => n + GROUP_SEATS(g) - sitting.filter((s) => s.seat?.group === g).length, 0) - (mySeat ? 1 : 0) + Math.max(0, RUG_SEATS - onRugs.length);
  const arbour = tables[ARBOUR_TABLE];

  return (
    <Modal title="Study Garden" onClose={onClose}>
      <p className="lead">
        {free > 0 ? `${free} seat${free === 1 ? '' : 's'} free` : 'Every seat is taken: any open spot on the grass works too'} · {here.length} here now
      </p>
      <ul className="garden-seats">
        {GROUPS.map((g) => {
          const who = sitting.filter((s) => s.seat?.group === g);
          const mine = mySeat === g;
          const n = who.length + (mine ? 1 : 0);
          const timer = g === 'arbour' && arbour && arbour.endsAt > now && n > 0 ? ` · ${minsLeft(arbour.endsAt)} min left` : '';
          return (
            <li key={g} className={n >= GROUP_SEATS(g) ? 'full' : n ? 'some' : ''}>
              <div className="garden-seat-head">
                <b>{GROUP_NAMES[g]}</b>
                <small>
                  {n}/{GROUP_SEATS(g)}
                  {timer}
                </small>
              </div>
              {n > 0 && (
                <div className="garden-who">
                  {who.map(({ p }) => (
                    <span key={p.uid} className={(p.pose?.focus ?? 0) > now ? 'focus' : ''}>
                      <Face look={p.look} size={22} />
                      {firstName(p.name)}
                      {(p.pose?.focus ?? 0) > now && p.pose?.subj ? <i>{p.pose.subj}</i> : null}
                    </span>
                  ))}
                  {mine && (
                    <span className={active ? 'focus' : ''}>
                      <Face look={myLook()} size={22} />
                      {firstName(me)} (you)
                      {active && <i>{subjects.find((s) => s.id === active.subjectId)?.name ?? ''}</i>}
                    </span>
                  )}
                </div>
              )}
            </li>
          );
        })}
        <li className={onRugs.length >= RUG_SEATS ? 'full' : onRugs.length ? 'some' : ''}>
          <div className="garden-seat-head">
            <b>Picnic rugs</b>
            <small>
              {onRugs.length}/{RUG_SEATS}
            </small>
          </div>
          {onRugs.length > 0 && (
            <div className="garden-who">
              {onRugs.map((p) => (
                <span key={p.uid}>
                  <Face look={p.look} size={22} />
                  {firstName(p.name)}
                </span>
              ))}
            </div>
          )}
        </li>
      </ul>
      <p className="small garden-pond">
        <b>The pond today:</b> {lilies} lil{lilies === 1 ? 'y' : 'ies'}.{' '}
        {lilies >= POND_GOAL ? 'The pond is flowering white for the town until midnight.' : `${POND_GOAL - lilies} more and the pond flowers white for the town.`} A finished
        session here opens a lily; it stays all day, then goes in your journal.
      </p>
      <div className="row">
        <button className="primary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}

const SOUND_ROWS: [GardenSoundId, string, string][] = [
  ['birds', 'Birdsong', 'mornings and golden hour'],
  ['water', 'Water', 'the pond lapping'],
  ['wind', 'Wind in leaves', 'a soft breeze'],
  ['crickets', 'Crickets', 'they join after sunset'],
];
const SKY_ROWS: [SkyMode, string][] = [
  ['auto', 'My clock'],
  ['day', 'Always day'],
  ['dusk', 'Always dusk'],
];

/** The book crate: your own garden sound mix (only you hear it) and the sky. */
export function GardenCrate({ onClose }: { onClose: () => void }) {
  const mix = useStore(gardenMix);
  const sky = useGame((s) => s.settings.sky);
  return (
    <Modal title="Garden sounds" onClose={onClose}>
      <p className="lead">It plays while you study in the garden and stops when your session ends. Only you hear it, and everything is off until you pick it.</p>
      <div className="garden-sounds">
        {SOUND_ROWS.map(([id, name, hint]) => (
          <label key={id} className={mix[id] ? 'on' : ''}>
            <input type="checkbox" checked={mix[id]} onChange={(e) => setGardenSound(id, e.target.checked)} />
            <b>{name}</b>
            <small>{hint}</small>
          </label>
        ))}
      </div>
      <h4 className="garden-h">Sky</h4>
      <div className="seg" aria-label="Sky">
        {SKY_ROWS.map(([m, name]) => (
          <button key={m} aria-pressed={sky === m} onClick={() => game().setSky(m)}>
            {name}
          </button>
        ))}
      </div>
      <p className="small">My clock follows your real time: morning, day, golden hour, dusk and night. Late studiers can pin day or dusk.</p>
      <div className="row">
        <button className="primary" onClick={onClose}>
          Done
        </button>
      </div>
    </Modal>
  );
}

/** Plays your garden mix while you are in the garden. */
export function useGardenSound(inGarden: boolean) {
  const mix = useStore(gardenMix);
  const sky = useGame((s) => s.settings.sky);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60000);
    return () => clearInterval(t);
  }, []);
  const afterSunset = skyPhase(sky) !== 'day';
  // The mix is study ambience: it plays only while a session is running here, and stops when you pause or end it.
  const studying = useGame((s) => !!s.active && s.active.pausedAt === null);
  const on = inGarden && studying;
  useEffect(() => {
    playGarden(on, mix, afterSunset);
  }, [on, mix, afterSunset]);
  useEffect(() => () => playGarden(false, mix, false), []); // eslint-disable-line react-hooks/exhaustive-deps
}
