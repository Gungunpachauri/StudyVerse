import { useStore } from 'zustand';
import { bus } from '../game/events';
import { useGame, MIST_MAX_STEPS } from '../store/store';
import { inviteLinkFor, myHousehold, town } from '../net/town';
import { TOWN_PLOTS } from '../game/world/townMap';
import { preferPower } from './StudyPanel';
import { Modal } from './Modal';

// Board J, "Around town": the sign on a free plot, and the Mistwood arch.

/** The sign inside a free plot's gate: who it's waiting for, and the town's own invite to pass on. */
export function FreePlotSign({ n, onClose }: { n: number; onClose: () => void }) {
  const s = useStore(town);
  const claimed = Object.keys(s.plots).length;
  const free = TOWN_PLOTS.length - claimed;
  const households = Object.keys(s.households).length;
  const owner = s.members.find((m) => m.uid === s.info?.owner)?.name ?? 'the town’s owner';
  const homeless = !myHousehold(s)?.plot;
  const link = inviteLinkFor(false);
  const copy = async () => {
    if (!link) return;
    await navigator.clipboard.writeText(link).catch(() => prompt('Copy this link and send it:', link));
    bus.emit('toast', 'The town invite is copied. Send it to someone you would like as a neighbour.');
  };
  return (
    <Modal title={`Plot ${n} · free`} onClose={onClose}>
      <p className="lead">For a new neighbour</p>
      <p>This plot is waiting for someone to move in. A household that joins the town can pick it, and their cottage appears here with their name on the gate.</p>
      <p className="muted">
        {free} of {TOWN_PLOTS.length} plots are free · {households} {households === 1 ? 'household lives' : 'households live'} in town
      </p>
      {!link && <p className="muted">Ask {owner} for an invite.</p>}
      <div className="actions">
        {homeless && (
          <button
            className="ghost"
            onClick={() => {
              onClose();
              bus.emit('open-town');
            }}
          >
            Move in here
          </button>
        )}
        {link && <button onClick={copy}>Copy the town invite</button>}
        <button className={link ? 'ghost' : ''} onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}

/** The arch into the mist: how far it has pulled back, and a nudge to pick "Explore the mist" for the next session. */
export function Mistwood({ onClose }: { onClose: () => void }) {
  const steps = Math.min(MIST_MAX_STEPS, useGame((s) => s.mistSteps));
  const done = steps >= MIST_MAX_STEPS;
  return (
    <Modal title="Mistwood" onClose={onClose}>
      <p className="lead">
        {done ? 'The lane runs all the way to the trees now.' : 'The mist is thick past the arch. Pip’s tracks go in about as far as you can see.'}
      </p>
      <p>
        Revealed so far: <b>{steps}</b> of {MIST_MAX_STEPS} stretches
      </p>
      <div className="mist-bar" aria-hidden>
        {Array.from({ length: MIST_MAX_STEPS }, (_, i) => (
          <span key={i} className={i < steps ? 'on' : ''} />
        ))}
      </div>
      <p className="muted">
        {done
          ? 'You have cleared all the mist there is for now. What is revealed stays revealed.'
          : 'Each session you finish with the "Explore the mist" power pulls it back one more stretch. It never comes back.'}
      </p>
      <div className="actions">
        {!done && (
          <button
            onClick={() => {
              preferPower('explore');
              bus.emit('toast', '"Explore the mist" is picked for your next session.');
              onClose();
            }}
          >
            Study with Explore the mist
          </button>
        )}
        <button className={done ? '' : 'ghost'} onClick={onClose}>
          {done ? 'Close' : 'Not now'}
        </button>
      </div>
    </Modal>
  );
}
