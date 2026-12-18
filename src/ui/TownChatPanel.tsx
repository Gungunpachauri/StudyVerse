import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { Modal } from './Modal';
import { bus } from '../game/events';
import { town } from '../net/town';
import { live } from '../net/townLive';
import { friends, setBubbles } from '../net/friends';
import { canModerate, removeTownChat, reportMsg, sendTownChat, silence, TOWN_CHAT_MAX, townChat, visibleMsgs } from '../net/townChat';

/** Today's town chat: everyone in the town can read and write it. */
export function TownChatPanel({ onClose }: { onClose: () => void }) {
  const { msgs } = useStore(townChat);
  useStore(live, (l) => l.blocked.length + l.muted.length); // re-filter when blocks change
  const me = useStore(town, (t) => t.me?.uid);
  const bubbles = useStore(friends, (f) => f.bubbles);
  const [text, setText] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const shown = visibleMsgs(msgs);
  const mod = canModerate();
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [shown.length]);

  const send = async () => {
    if (!text.trim()) return;
    if (await sendTownChat(text)) setText('');
    else bus.emit('toast', 'Not sent. Wait a moment, or you may be silenced for a while.');
  };

  return (
    <Modal title="Town chat" onClose={onClose}>
      <button className="ghost small" aria-pressed={bubbles} onClick={() => void setBubbles(!bubbles)}>
        Speech bubbles over heads: {bubbles ? 'on' : 'off'}
      </button>
      <div className="dm-list" ref={list} aria-live="polite">
        {shown.length === 0 && <p className="hint">Nobody has said anything today. Say hello to the town!</p>}
        {shown.map((m) => (
          <div key={m.id} className={`dm${m.uid === me ? ' mine' : ''}`}>
            <p>
              {m.uid !== me && <b>{m.name}: </b>}
              {m.text}
            </p>
            <small>
              {new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
              {(m.uid === me || mod) && (
                <button className="link" onClick={() => void removeTownChat(m)}>
                  remove
                </button>
              )}
              {m.uid !== me && (
                <button className="link" onClick={() => setOpen(open === m.id ? null : m.id)}>
                  more
                </button>
              )}
            </small>
            {open === m.id && (
              <small>
                <button className="link" onClick={() => void reportMsg(m).then(() => bus.emit('toast', 'Reported. Thank you.'))}>
                  report
                </button>
                {mod && (
                  <button className="link" onClick={() => void silence(m.uid).then(() => bus.emit('toast', `${m.name} can't post for an hour.`))}>
                    silence 1 h
                  </button>
                )}
              </small>
            )}
          </div>
        ))}
      </div>
      <form
        className="dm-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input value={text} maxLength={TOWN_CHAT_MAX} onChange={(e) => setText(e.target.value)} placeholder="Message the town" aria-label="Message the town" onKeyDown={(e) => e.stopPropagation()} />
        <button className="small" disabled={!text.trim()}>
          Send
        </button>
      </form>
    </Modal>
  );
}
