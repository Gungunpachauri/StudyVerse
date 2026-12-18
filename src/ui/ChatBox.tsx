import { useEffect, useRef, useState } from 'react';
import { SAY_MAX, say, together } from '../net/together';
import { useStore } from 'zustand';
import { peers } from '../net/peers';
import { townsEnabled } from '../net/town';
import { live } from '../net/townLive';
import { bus } from '../game/events';

/** The line you type to say something; it appears in a bubble over your character (and on your partner's screen). */
export function ChatBox({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const partner = useStore(together, (s) => s.partner);
  useEffect(() => input.current?.focus(), []);

  const send = () => {
    if (text.trim()) say(text);
    onClose();
  };
  const near = useStore(peers, (s) => s.list.length);
  // Campfire Night's round is quiet: chat comes back at the break.
  const quiet = useStore(live, (s) => s.fireQuiet);
  if (quiet)
    return (
      <form className="chat-box" onSubmit={(e) => (e.preventDefault(), onClose())}>
        <small>Quiet round: chat comes back at the break. Emotes still work.</small>
        <button type="submit" autoFocus onBlur={onClose}>
          OK
        </button>
      </form>
    );
  const hint = townsEnabled
    ? near
      ? `${near} ${near === 1 ? 'person' : 'people'} here will see it.`
      : 'Nobody else is here yet.'
    : partner?.online ? `${partner.name.split(' ')[0]} will see it over your head.` : partner ? 'Your partner is offline: only you will see it now.' : 'Sign in to chat with your partner.';

  return (
    <form
      className="chat-box"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <input
        ref={input}
        maxLength={SAY_MAX}
        placeholder="Say something..."
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          e.stopPropagation();
        }}
        onBlur={() => !text.trim() && onClose()}
        aria-label="Chat message"
      />
      <button type="submit">Say</button>
      <small>
        {hint} Enter sends, Esc closes.
        {townsEnabled && (
          <>
            {' '}
            <button type="button" className="link" onMouseDown={(e) => e.preventDefault()} onClick={() => (onClose(), bus.emit('open-town-chat'))}>
              Town chat
            </button>
          </>
        )}
      </small>
    </form>
  );
}
