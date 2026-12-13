import { useState } from 'react';
import { REWARD, levelFromXp, levelProgress } from '../logic/rewards';
import { game, gameStore, subjectById, useGame } from '../store/store';
import type { Mood } from '../store/types';
import { bus } from '../game/events';
import { Modal } from './Modal';
import { startBreak } from './BreakCard';
import { breakReminder } from './StudyPanel';
import { townsEnabled } from '../net/town';
import { addToJar } from '../net/townLive';

const MOODS: Mood[] = ['calm', 'good', 'hard'];

/** Shown after a session ends: what you earned, what changed in the world, and what next. */
export function RewardCard() {
  const outcome = useGame((s) => s.lastOutcome);
  const xp = useGame((s) => s.xp);
  const record = useGame((s) => s.sessions.find((x) => x.id === s.lastOutcome?.sessionId));
  const subject = useGame((s) => (record ? subjectById(s.subjects, record.subjectId) : undefined));
  const [note, setNote] = useState('');
  const [mood, setMood] = useState<Mood | undefined>(undefined);
  const [breakMin, setBreakMin] = useState(10);
  const [jarGiven, setJarGiven] = useState(false);
  if (!outcome) return null;
  const o = outcome;
  const giveJar = () => {
    if (!game().spendCoins(1)) return;
    setJarGiven(true);
    addToJar(1).catch(() => {
      // Give the coin back: it never reached the jar.
      gameStore.setState((s) => ({ coins: s.coins + 1 }));
      setJarGiven(false);
      bus.emit('toast', 'The jar did not get it, so your coin is back. Try again later.');
    });
  };

  const close = (next: 'break' | 'again' | 'none') => {
    if (note.trim()) game().setNote(outcome.sessionId, note.trim());
    if (mood) game().setMood(outcome.sessionId, mood);
    setNote('');
    setMood(undefined);
    game().clearOutcome();
    if (next === 'break' || (next === 'none' && breakReminder())) startBreak(breakMin);
    if (next === 'again') bus.emit('open-study');
  };

  const bonusXp = outcome.completed && outcome.minutes >= REWARD.bonusMinLength ? REWARD.completionXp : 0;
  const bonusCoins = outcome.completed ? REWARD.completionCoins : 0;
  const extra = (n: number, k: string) => [n > 0 && `+${n} ${k}`, outcome.together && `×${1 + REWARD.togetherBonus} together`].filter(Boolean).join(', ');
  const world: string[] = [];
  if (outcome.levelUp) world.push(`Level ${outcome.levelUp}! ${outcome.levelUp === 2 ? 'Pip found a blue scarf.' : outcome.levelUp === 3 ? 'Pip grew a leaf crown.' : 'Pip is proud of you.'}`);
  if (outcome.mistCleared) world.push('The mist pulled back: go outside and look east.');
  if (outcome.foundMossling) world.push('Pip spotted a creature hiding where the mist was.');
  if (outcome.gardenGrew) world.push('Your garden grew a stage.');
  if (outcome.minutes > 0 && record?.place === 'campfire') world.push(`The fire crackled with ${(record.with?.length ?? 0) + 1} of you.`);
  if (outcome.completed && outcome.minutes > 0 && record?.place === 'garden') world.push('A lily opened on the pond. It stays all day, then goes in your journal.');
  if (!outcome.completed && outcome.minutes >= REWARD.minRewardMin) world.push('The focus power waits for a full session. Your minutes still count.');
  if (outcome.tapered) world.push("You've done loads today, so rewards are gentler now. Rest up.");

  const title = outcome.minutes > 0 ? `${outcome.minutes} minutes${subject ? ` of ${subject.name}` : ''} ✦` : outcome.completed ? 'Session complete' : 'Session ended';
  return (
    <Modal title={title} onClose={() => close('none')}>
      {outcome.xp === 0 && outcome.coins === 0 ? (
        <p className="lead">Sessions under {REWARD.minRewardMin} minutes give no rewards, and that is fine.</p>
      ) : (
        <ul className="reward-rows">
          <li>
            <span>Focus XP</span>
            <small>{extra(bonusXp, 'complete')}</small>
            <b className="num">+{outcome.xp}</b>
          </li>
          <li>
            <span>Coins</span>
            <small>{extra(bonusCoins, 'complete')}</small>
            <b className="num">+{outcome.coins}</b>
          </li>
        </ul>
      )}
      {world.length > 0 && (
        <ul className="rewards">
          {world.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
      <div className="level-row">
        <span className="badge">{levelFromXp(xp)}</span>
        <span className="bar">
          <i style={{ width: `${levelProgress(xp) * 100}%` }} />
        </span>
      </div>
      {outcome.minutes > 0 && (
        <>
          <p className="field-label">
            How did it go? <span className="muted">(optional)</span>
          </p>
          <div className="seg">
            {MOODS.map((m) => (
              <button key={m} aria-pressed={mood === m} onClick={() => setMood(mood === m ? undefined : m)}>
                {m}
              </button>
            ))}
          </div>
          <input id="note" maxLength={280} placeholder="A note for your journal…" value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && close('none')} aria-label="A note for your journal" />
        </>
      )}
      <div className="break-pick">
        <span className="small">Break length</span>
        <div className="seg">
          {[5, 10, 15].map((m) => (
            <button key={m} aria-pressed={breakMin === m} onClick={() => setBreakMin(m)}>
              {m}
            </button>
          ))}
        </div>
      </div>
      {townsEnabled && o.coins > 0 && (
        <p className="row small jar-give">
          <span>Put a coin in the town jar?</span>
          <button className="ghost small" disabled={jarGiven} onClick={giveJar}>
            {jarGiven ? 'In the jar ✓' : '+1 to the jar'}
          </button>
        </p>
      )}
      <div className="actions">
        <button className="primary" onClick={() => close('break')}>
          Take a break
        </button>
        <button onClick={() => close('again')}>Another session</button>
        <button className="ghost" onClick={() => close('none')}>
          Done
        </button>
      </div>
    </Modal>
  );
}
