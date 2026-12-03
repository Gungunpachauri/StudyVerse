import { useState } from 'react';
import { game, useGame } from '../store/store';
import { Modal } from './Modal';

/** Shown after a session ends: what you earned and what changed in the world. */
export function RewardCard() {
  const outcome = useGame((s) => s.lastOutcome);
  const [note, setNote] = useState('');
  if (!outcome) return null;

  const close = () => {
    if (note.trim()) game().setNote(outcome.sessionId, note.trim());
    setNote('');
    game().clearOutcome();
  };

  const lines: string[] = [];
  if (outcome.minutes > 0) lines.push(`${outcome.minutes} focus minutes saved to your journal`);
  if (outcome.xp > 0) lines.push(`+${outcome.xp} Focus XP for you and Pip`);
  if (outcome.coins > 0) lines.push(`+${outcome.coins} coins`);
  if (outcome.xp === 0 && outcome.coins === 0) lines.push('Sessions under 5 minutes give no rewards, and that is fine.');
  if (outcome.levelUp) lines.push(`Level ${outcome.levelUp}! ${outcome.levelUp === 2 ? 'Pip found a blue scarf.' : outcome.levelUp === 3 ? 'Pip grew a leaf crown.' : 'Pip is proud of you.'}`);
  if (outcome.mistCleared) lines.push('Pip came back from the mist. It has pulled back: go outside and look east.');
  if (outcome.foundMossling) lines.push('Pip spotted a creature hiding where the mist was.');
  if (outcome.gardenGrew) lines.push('Your garden grew a stage.');
  if (!outcome.completed && outcome.minutes >= 5) lines.push('The focus power only works on finished sessions. Your minutes still count.');
  if (outcome.tapered) lines.push('You have studied a lot today, so rewards are gentler now. Rest is part of learning.');

  return (
    <Modal title={outcome.completed ? 'Session complete' : 'Session ended'} onClose={close}>
      <ul className="rewards">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {outcome.minutes > 0 && (
        <>
          <label className="field-label" htmlFor="note">
            What did you work on? <span className="muted">(optional)</span>
          </label>
          <input id="note" maxLength={280} placeholder="One line for your journal" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && close()} />
        </>
      )}
      <div className="actions">
        <button className="primary" onClick={close}>
          Take a break
        </button>
      </div>
    </Modal>
  );
}
