import { useEffect, useRef, useState } from 'react';
import { useStore } from 'zustand';
import { Face } from './Face';
import { Modal } from './Modal';
import { bus } from '../game/events';
import { town } from '../net/town';
import { live } from '../net/townLive';
import { closeChat, DM_MAX, dms, openChat, sendDm, unsendDm } from '../net/dms';
import { acceptFriend, addFriend, block, cancelRequest, declineFriend, friends, mute, unfriend, type Profile } from '../net/friends';

/** Online and in my town, from the town's presence (friends elsewhere show as "in another town"). */
function whereText(f: Profile, people: Record<string, { online?: boolean }>, myTown: string | null): string {
  const p = people[f.uid];
  if (p) return p.online ? 'online in town' : 'offline';
  return f.town && f.town !== myTown ? 'in another town' : '';
}

/** My friends, requests waiting for me, and the people I blocked. */
export function FriendsPanel({ onClose }: { onClose: () => void }) {
  const s = useStore(friends);
  const chat = useStore(dms);
  useEffect(() => () => closeChat(), []);
  const people = useStore(live, (l) => l.people);
  const t = useStore(town);
  const [busy, setBusy] = useState<string | null>(null);
  const [sure, setSure] = useState<string | null>(null);

  const act = async (uid: string, fn: () => Promise<unknown>) => {
    setBusy(uid);
    try {
      await fn();
    } finally {
      setBusy(null);
      setSure(null);
    }
  };
  const ask = async (uid: string) => {
    const ok = await addFriend(uid);
    bus.emit('toast', ok ? 'Friend request sent.' : 'Could not send that request.');
  };

  if (!s.me) {
    return (
      <Modal title="Friends" onClose={onClose}>
        <p>Sign in to make friends. Friends can chat with you, visit your house and move in.</p>
      </Modal>
    );
  }

  const talkingTo = chat.open ? s.friends.find((f) => f.uid === chat.open) : null;
  if (talkingTo) return <ChatView friend={talkingTo} onBack={closeChat} onClose={onClose} />;

  const friendIds = new Set(s.friends.map((f) => f.uid));
  // Friends who wrote to me come first.
  const byNews = [...s.friends].sort((a, b) => (chat.unread[b.uid] ?? 0) - (chat.unread[a.uid] ?? 0));
  const blockedIds = new Set(s.blocked.map((b) => b.uid));
  const askedMe = new Set(s.requests.map((r) => r.uid));
  const townmates = t.members.filter((m) => m.uid !== s.me && !friendIds.has(m.uid) && !blockedIds.has(m.uid) && !askedMe.has(m.uid));

  return (
    <Modal title="Friends" onClose={onClose}>
      {s.requests.length > 0 && (
        <>
          <h3>Wants to be friends</h3>
          <ul className="town-list people">
            {s.requests.map((r) => (
              <li key={r.uid}>
                <b>{r.name}</b>
                <span className="people-tools">
                  <button className="small" disabled={busy === r.uid} onClick={() => act(r.uid, () => acceptFriend(r.uid))}>
                    Accept
                  </button>
                  <button className="ghost small" disabled={busy === r.uid} onClick={() => act(r.uid, () => declineFriend(r.uid))}>
                    Not now
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3>My friends</h3>
      {s.friends.length === 0 ? (
        <p className="hint">No friends yet. Ask someone from your town below, or from the people list in the town panel.</p>
      ) : (
        <ul className="town-list people">
          {byNews.map((f) => {
            const where = whereText(f, people, t.townId);
            const muted = s.muted.includes(f.uid);
            return (
              <li key={f.uid}>
                {f.look ? <Face look={f.look} size={28} /> : <span className={`dot${people[f.uid]?.online ? ' on' : ''}`} aria-hidden="true" />}
                <b>{f.name}</b> {where && <span className="muted">{where}</span>}
                {chat.unread[f.uid] && <span className="tag">new message</span>}
                <span className="people-tools">
                  <button className="small" onClick={() => openChat(f.uid)}>
                    Message
                  </button>
                  <button className="ghost small" aria-pressed={muted} onClick={() => void mute(f.uid, !muted)}>
                    {muted ? 'Unmute' : 'Mute'}
                  </button>
                  {sure === f.uid ? (
                    <>
                      <button className="ghost small" disabled={busy === f.uid} onClick={() => act(f.uid, () => unfriend(f.uid))}>
                        Yes, unfriend
                      </button>
                      <button className="ghost small" onClick={() => setSure(null)}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <button className="ghost small" onClick={() => setSure(f.uid)}>
                      Unfriend
                    </button>
                  )}
                  <button className="ghost small" disabled={busy === f.uid} onClick={() => act(f.uid, () => block(f.uid, true))}>
                    Block
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {townmates.length > 0 && (
        <>
          <h3>People in your town</h3>
          <ul className="town-list people">
            {townmates.map((m) => {
              const sent = s.sent.includes(m.uid);
              return (
                <li key={m.uid}>
                  <span className={`dot${people[m.uid]?.online ? ' on' : ''}`} aria-hidden="true" />
                  <b>{m.name}</b>
                  <span className="people-tools">
                    {sent ? (
                      <button className="ghost small" disabled={busy === m.uid} onClick={() => act(m.uid, () => cancelRequest(m.uid))}>
                        Asked · take back
                      </button>
                    ) : (
                      <button className="small" disabled={busy === m.uid} onClick={() => act(m.uid, () => ask(m.uid))}>
                        Add friend
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {s.blocked.length > 0 && (
        <>
          <h3>Blocked</h3>
          <ul className="town-list people">
            {s.blocked.map((b) => (
              <li key={b.uid}>
                <b>{b.name}</b>
                <span className="people-tools">
                  <button className="ghost small" disabled={busy === b.uid} onClick={() => act(b.uid, () => block(b.uid, false))}>
                    Unblock
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="hint">Mute: you stop seeing their chat. Block: you stop seeing them, and they can't message you, ask to be friends, invite you or talk to you by voice. Only you know, and it follows your account to every device.</p>
    </Modal>
  );
}

const timeText = (at: number) => {
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

/** A private chat with one friend. */
function ChatView({ friend, onBack, onClose }: { friend: Profile; onBack: () => void; onClose: () => void }) {
  const { messages } = useStore(dms);
  const me = useStore(friends, (f) => f.me);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [messages.length]);

  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    const ok = await sendDm(text);
    setSending(false);
    if (ok) setText('');
    else bus.emit('toast', 'Not sent. Wait a moment and try again.');
  };

  return (
    <Modal title={friend.name} onClose={onClose}>
      <button className="ghost small" onClick={onBack}>
        ← Friends
      </button>
      <div className="dm-list" ref={list} aria-live="polite">
        {messages.length === 0 && <p className="hint">Say hello! Only the two of you can read this chat.</p>}
        {messages.map((m) => (
          <div key={m.id} className={`dm${m.from === me ? ' mine' : ''}`}>
            <p>{m.text}</p>
            <small>
              {timeText(m.at)}
              {m.from === me && (
                <button className="link" onClick={() => void unsendDm(m.id)} aria-label="Take back this message">
                  take back
                </button>
              )}
            </small>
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
        <input value={text} maxLength={DM_MAX} onChange={(e) => setText(e.target.value)} placeholder={`Message ${friend.name}`} aria-label={`Message ${friend.name}`} onKeyDown={(e) => e.stopPropagation()} />
        <button className="small" disabled={!text.trim() || sending}>
          Send
        </button>
      </form>
    </Modal>
  );
}
