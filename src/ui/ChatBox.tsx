import { useEffect, useRef, useState } from 'react';
import { SAY_MAX, say, together } from '../net/together';
import { useStore } from 'zustand';
import { peers } from '../net/peers';
import { townsEnabled } from '../net/town';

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
  const hint = townsEnabled
    ? near
      ? `Everyone here sees it over your head (${near} ${near === 1 ? 'person' : 'people'}).`
      : 'Nobody else is here right now: only you will see it.'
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
      <small>{hint} Enter to send, Esc to close.</small>
    </form>
  );
}
