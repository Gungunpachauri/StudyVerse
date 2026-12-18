// Security rules for accounts, friends, chats, blocks, open towns and four-room houses (see docs/town-data.md).
// Run with `npm run test:rules` (starts the emulator, runs every rules test, stops it).
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { serverTimestamp } from 'firebase/database';

let env: RulesTestEnvironment;
const as = (uid: string) => env.authenticatedContext(uid).database();
const now = () => Date.now();
const T = 'towns/maple';
const NOW = serverTimestamp();

/** Accounts are made with security off, as if each player had signed up already. */
async function accounts(...uids: string[]) {
  await env.withSecurityRulesDisabled(async (c) => {
    for (const uid of uids) await c.database().ref(`accounts/${uid}`).set({ name: uid, createdAt: 1 });
  });
}
async function seed(path: string, value: unknown) {
  await env.withSecurityRulesDisabled((c) => c.database().ref(path).set(value));
}
/** An open town owned by gungun, with the given members already in it. */
async function openTown(...members: string[]) {
  await seed(T, {
    info: { name: 'Maple', owner: 'gungun', createdAt: 1, open: true },
    members: Object.fromEntries(['gungun', ...members].map((u) => [u, { name: u, joinedAt: 1 }])),
  });
}
const befriend = async (a: string, b: string) => {
  await seed(`friends/${a}/${b}`, true);
  await seed(`friends/${b}/${a}`, true);
};
const request = (from: string, to: string) => as(from).ref(`friendReqs/${to}/${from}`).set({ name: from, at: now() });
const accept = (me: string, them: string) =>
  as(me)
    .ref()
    .update({ [`friends/${me}/${them}`]: true, [`friends/${them}/${me}`]: true, [`friendReqs/${me}/${them}`]: null });
const dm = (from: string, pair: string, id: string, text = 'hi') =>
  as(from)
    .ref()
    .update({ [`dms/${pair}/${id}`]: { from, text, at: now() }, [`dmAt/${from}`]: NOW });
const say = (uid: string, id: string, text = 'hello town') =>
  as(uid)
    .ref()
    .update({ [`${T}/chat/2026-12-18/${id}`]: { uid, name: uid, text, at: now() }, [`${T}/chatAt/${uid}`]: NOW });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-studyverse',
    database: { host: '127.0.0.1', port: Number(process.env.FIREBASE_DATABASE_EMULATOR_HOST?.split(':')[1] ?? 9000), rules: readFileSync('database.rules.json', 'utf8') },
  });
});
afterAll(() => env.cleanup());
beforeEach(() => env.clearDatabase());

describe('accounts and saves', () => {
  it('lets me make my own account, private to me', async () => {
    await assertSucceeds(as('mira').ref('accounts/mira').set({ name: 'Mira', createdAt: 1 }));
    await assertFails(as('mira').ref('accounts/mira/createdAt').set(5));
    await assertFails(as('mira').ref('accounts/mira').remove());
    await assertFails(as('arjun').ref('accounts/mira').once('value'));
    await assertFails(as('arjun').ref('accounts/mira').set({ name: 'A', createdAt: 1 }));
    await assertSucceeds(as('mira').ref('accounts/mira/settings').set({ bubbles: false, voice: true, muted: { arjun: true } }));
  });
  it('keeps my save to me', async () => {
    await assertSucceeds(as('mira').ref('saves/mira').set({ version: 9, coins: 40 }));
    await assertFails(as('mira').ref('saves/mira').set({ coins: 40 }));
    await assertFails(as('arjun').ref('saves/mira').once('value'));
    await assertFails(as('arjun').ref('saves/mira').set({ version: 9 }));
  });
  it('shows profiles to everyone signed in, written only by their owner', async () => {
    await assertSucceeds(as('mira').ref('profiles/mira').set({ name: 'Mira', town: 'maple' }));
    await assertSucceeds(as('arjun').ref('profiles/mira').once('value'));
    await assertFails(as('arjun').ref('profiles/mira/name').set('Not Mira'));
  });
});

describe('friends and blocks', () => {
  it('a request, then accepting it, makes two friends', async () => {
    await accounts('mira', 'noor');
    await assertSucceeds(request('mira', 'noor'));
    await assertSucceeds(as('noor').ref('friendReqs/noor').once('value'));
    await assertFails(as('arjun').ref('friendReqs/noor').once('value'));
    await assertSucceeds(accept('noor', 'mira'));
    await assertSucceeds(as('mira').ref('friends/mira/noor').once('value'));
  });
  it('nobody can make themselves someone else\'s friend without a request', async () => {
    await accounts('mira', 'noor');
    await assertFails(accept('mira', 'noor'));
    await assertFails(as('mira').ref('friends/noor/mira').set(true));
  });
  it('either friend can end the friendship, both sides', async () => {
    await befriend('mira', 'noor');
    await assertSucceeds(as('mira').ref().update({ 'friends/mira/noor': null, 'friends/noor/mira': null }));
  });
  it('no requests without an account, or to yourself', async () => {
    await accounts('mira');
    await assertFails(request('nobody', 'mira'));
    await assertFails(request('mira', 'mira'));
  });
  it('someone I blocked cannot send me a request, and my blocks are private', async () => {
    await accounts('mira', 'noor');
    await assertSucceeds(as('mira').ref('blocks/mira/noor').set(true));
    await assertFails(request('noor', 'mira'));
    await assertFails(as('noor').ref('blocks/mira').once('value'));
  });
});

describe('private chats', () => {
  it('friends can write to each other, one message a second, and take back their own', async () => {
    await accounts('mira', 'noor');
    await befriend('mira', 'noor');
    await assertSucceeds(dm('mira', 'mira_noor', 'm1'));
    await assertFails(dm('mira', 'mira_noor', 'm2')); // too soon
    await assertSucceeds(as('noor').ref('dms/mira_noor').once('value'));
    await assertFails(as('noor').ref('dms/mira_noor/m1').remove());
    await assertSucceeds(as('mira').ref('dms/mira_noor/m1').remove());
  });
  it('strangers cannot write or read, and a block stops messages', async () => {
    await accounts('mira', 'noor', 'rohan');
    await assertFails(dm('rohan', 'mira_rohan', 'x1'));
    await assertFails(as('rohan').ref('dms/mira_noor').once('value'));
    await befriend('mira', 'noor');
    await seed('blocks/noor/mira', true);
    await assertFails(dm('mira', 'mira_noor', 'm1'));
  });
  it('friends can ring my inbox; I clear it', async () => {
    await befriend('mira', 'noor');
    await assertSucceeds(as('mira').ref('inbox/noor/mira').set(now()));
    await assertFails(as('rohan').ref('inbox/noor/rohan').set(now()));
    await assertSucceeds(as('noor').ref('inbox/noor/mira').remove());
  });
});

describe('open towns and town chat', () => {
  it('anyone can join an open town without a code, unless banned', async () => {
    await openTown();
    await seed(`${T}/banned/troll`, true);
    await assertSucceeds(as('mira').ref(`${T}/members/mira`).set({ name: 'Mira', joinedAt: now() }));
    await assertFails(as('troll').ref(`${T}/members/troll`).set({ name: 'T', joinedAt: now() }));
  });
  it('members with an account can chat, at most one message every 2 seconds', async () => {
    await accounts('mira');
    await openTown('mira', 'ghost');
    await assertSucceeds(say('mira', 'c1'));
    await assertFails(say('mira', 'c2'));
    await assertFails(say('ghost', 'c3')); // no account
    await assertFails(as('mira').ref(`${T}/chat/2026-12-18/c4`).set({ uid: 'mira', name: 'm', text: 'no stamp', at: now() }));
  });
  it('the writer or a moderator takes a message down; a silenced player cannot post', async () => {
    await accounts('mira', 'noor');
    await openTown('mira', 'noor', 'kai');
    await seed(`${T}/mods/kai`, true);
    await assertSucceeds(say('mira', 'c1'));
    await assertFails(as('noor').ref(`${T}/chat/2026-12-18/c1`).remove());
    await assertSucceeds(as('kai').ref(`${T}/chat/2026-12-18/c1`).remove());
    await assertSucceeds(as('kai').ref(`${T}/silenced/noor`).set(now() + 3600000));
    await assertFails(say('noor', 'c2'));
    await assertFails(as('noor').ref(`${T}/mods/noor`).set(true));
  });
  it('reports can be filed but never read back', async () => {
    await assertSucceeds(as('mira').ref('reports/r1').set({ by: 'mira', about: 'troll', where: 'town chat', why: 'rude', at: now() }));
    await assertFails(as('mira').ref('reports/r1').once('value'));
    await assertFails(as('mira').ref('reports/r2').set({ by: 'noor', about: 'x', where: 'y', why: 'z', at: now() }));
  });
});

describe('four-room houses', () => {
  const H = `${T}/households/h1`;
  const found = (uid: string) =>
    as(uid)
      .ref()
      .update({
        [`${H}/info`]: { name: 'Our house', founder: uid, createdAt: now() },
        [`${H}/members/${uid}`]: '1',
        [`${H}/rooms/1`]: uid,
        [`${T}/members/${uid}/household`]: 'h1',
      });
  const moveIn = (uid: string, room: string) =>
    as(uid)
      .ref()
      .update({
        [`${H}/members/${uid}`]: room,
        [`${H}/rooms/${room}`]: uid,
        [`${H}/invited/${uid}`]: null,
        [`${T}/members/${uid}/household`]: 'h1',
      });
  const invite = (by: string, uid: string) => as(by).ref(`${H}/invited/${uid}`).set({ by, name: by, at: now() });

  it('a friend invited by a resident moves into a free room; strangers cannot', async () => {
    await accounts('mira', 'noor', 'rohan', 'arjun');
    await openTown('mira', 'noor', 'rohan', 'arjun');
    await found('mira');
    await befriend('mira', 'noor');
    await befriend('mira', 'arjun');
    await assertFails(invite('mira', 'rohan')); // not a friend
    await assertSucceeds(invite('mira', 'noor'));
    await assertFails(moveIn('noor', '1')); // room taken
    await assertSucceeds(moveIn('noor', '2'));
    await assertFails(moveIn('rohan', '3')); // not invited
    await assertSucceeds(invite('mira', 'arjun'));
    await assertSucceeds(moveIn('arjun', '3'));
  });
  it('holds four at most', async () => {
    await accounts('a', 'b', 'c', 'd', 'e');
    await openTown('a', 'b', 'c', 'd', 'e');
    await found('a');
    for (const [u, r] of [['b', '2'], ['c', '3'], ['d', '4']]) {
      await seed(`${H}/invited/${u}`, { by: 'a', name: 'a', at: 1 });
      await assertSucceeds(moveIn(u, r));
    }
    await seed(`${H}/invited/e`, { by: 'a', name: 'a', at: 1 });
    await assertFails(moveIn('e', '5'));
    await assertFails(moveIn('e', '4'));
  });
  it('my room is mine to decorate; shared rooms and the rooftop are everyone\'s', async () => {
    await accounts('mira', 'noor');
    await openTown('mira', 'noor');
    await found('mira');
    await seed(`${H}/invited/noor`, { by: 'mira', name: 'mira', at: 1 });
    await moveIn('noor', '2');
    const lamp = (id: string) => ({ id, item: 'lamp', x: 3, y: 4, placed: true });
    await assertSucceeds(as('noor').ref(`${H}/decor/room2/l1`).set(lamp('l1')));
    await assertFails(as('mira').ref(`${H}/decor/room2/l2`).set(lamp('l2')));
    await assertSucceeds(as('mira').ref(`${H}/decor/roof/t1`).set({ ...lamp('t1'), item: 'telescope' }));
    await assertSucceeds(as('noor').ref(`${H}/decor/shared/s1`).set({ ...lamp('s1'), floor: 1 }));
    await assertFails(as('noor').ref(`${H}/decor/garage/g1`).set(lamp('g1')));
    await assertSucceeds(as('noor').ref(`${H}/design`).set({ style: 'cottage', floors: 2, roof: true }));
    await assertFails(as('noor').ref(`${H}/design`).set({ style: 'cottage', floors: 3 }));
  });
  it('voice: only people in the house, not blocked', async () => {
    await accounts('mira', 'noor', 'rohan');
    await openTown('mira', 'noor', 'rohan');
    await found('mira');
    await seed(`${H}/invited/noor`, { by: 'mira', name: 'mira', at: 1 });
    await moveIn('noor', '2');
    await assertSucceeds(as('noor').ref(`${H}/voice/noor`).set({ at: now() }));
    const offer = { kind: 'offer', data: 'sdp', at: now() };
    await assertSucceeds(as('mira').ref(`${H}/signal/noor/mira/o1`).set(offer));
    await assertFails(as('rohan').ref(`${H}/signal/noor/rohan/o1`).set(offer)); // not in the house
    await assertFails(as('rohan').ref(`${H}/voice/rohan`).set({ at: now() }));
    await assertFails(as('mira').ref(`${H}/signal/noor`).once('value'));
    await assertSucceeds(as('noor').ref(`${H}/signal/noor`).once('value'));
    await seed('blocks/noor/mira', true);
    await assertFails(as('mira').ref(`${H}/signal/noor/mira/o2`).set(offer));
  });
});

describe('calendar, promises, clubs, stamps and events', () => {
  const H = `${T}/households/h1`;
  const house = async () => {
    await openTown('mira', 'noor', 'rohan');
    await seed(`${H}/members`, { mira: '1', noor: '2' });
    await seed(`${H}/rooms`, { 1: 'mira', 2: 'noor' });
    await seed(`${T}/members/mira/household`, 'h1');
    await seed(`${T}/members/noor/household`, 'h1');
  };
  it('residents share a calendar; neighbours cannot see or add to it', async () => {
    await house();
    const plan = { by: 'mira', name: 'Mira', title: 'Exam revision', at: now() + 3600000, min: 90 };
    await assertSucceeds(as('mira').ref(`${H}/calendar/c1`).set(plan));
    await assertFails(as('rohan').ref(`${H}/calendar/c2`).set({ ...plan, by: 'rohan' }));
    await assertFails(as('rohan').ref(`${H}/calendar`).once('value'));
    await assertSucceeds(as('noor').ref(`${H}/calendar/c1`).remove());
  });
  it('promises: residents join and keep their own part only', async () => {
    await house();
    await assertSucceeds(as('mira').ref(`${H}/promises/p1`).set({ by: 'mira', name: 'Mira', title: 'Study tonight', day: '2026-12-19', who: { mira: true } }));
    await assertSucceeds(as('noor').ref(`${H}/promises/p1/who/noor`).set(true));
    await assertFails(as('noor').ref(`${H}/promises/p1/kept/mira`).set(true));
    await assertSucceeds(as('noor').ref(`${H}/promises/p1/kept/noor`).set(true));
    await assertFails(as('rohan').ref(`${H}/promises/p1/who/rohan`).set(true));
  });
  it('clubs and events: start as yourself, join for yourself', async () => {
    await openTown('mira', 'noor');
    await assertSucceeds(as('mira').ref(`${T}/clubs/k1`).set({ by: 'mira', name: 'Mira', title: 'Early birds', at: now(), meets: '7 am daily' }));
    await assertSucceeds(as('noor').ref(`${T}/clubs/k1/members/noor`).set(true));
    await assertFails(as('noor').ref(`${T}/clubs/k1/members/mira`).set(true));
    await assertFails(as('noor').ref(`${T}/clubs/k1`).remove());
    await assertSucceeds(as('noor').ref(`${T}/events/e1`).set({ by: 'noor', name: 'Noor', title: 'Quiz night', at: now() + 86400000, place: 'cafe' }));
    await assertFails(as('noor').ref(`${T}/events/e2`).set({ by: 'noor', name: 'Noor', title: 'Too far', at: now() + 40 * 86400000 }));
    await assertSucceeds(as('mira').ref(`${T}/events/e1/going/mira`).set(true));
  });
  it('stamps: one a day from each person; the receiver can say no; a block stops them', async () => {
    await openTown('mira', 'noor');
    const st = { name: 'Mira', at: now(), what: 'Biology' };
    await assertSucceeds(as('mira').ref(`${T}/stamps/noor/mira/2026-12-19`).set(st));
    await assertFails(as('mira').ref(`${T}/stamps/noor/mira/2026-12-19`).set(st));
    await assertFails(as('mira').ref(`${T}/stamps/mira/mira/2026-12-19`).set(st));
    await assertSucceeds(as('noor').ref(`${T}/stamps/noor/mira/2026-12-19`).remove());
    await seed('blocks/noor/mira', true);
    await assertFails(as('mira').ref(`${T}/stamps/noor/mira/2026-12-20`).set(st));
  });
});
