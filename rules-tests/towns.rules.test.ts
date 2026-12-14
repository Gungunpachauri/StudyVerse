// Security rules for invite-only towns, checked against the Firebase emulator with pretend players.
// Run with `npm run test:rules` (starts the emulator, runs this file, stops it). See docs/town-data.md.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';

let env: RulesTestEnvironment;

/** A signed-in pretend player's view of the database. */
const as = (uid: string) => env.authenticatedContext(uid).database();
const stranger = () => env.unauthenticatedContext().database();

const T = 'towns/maple';
const now = () => Date.now();

/** Gungun (a town maker) creates the town "Maple" with invite code maplecode1. */
async function createTown() {
  await env.withSecurityRulesDisabled((c) => c.database().ref('makers/gungun').set(true));
  await assertSucceeds(
    as('gungun')
      .ref()
      .update({
        [`${T}/info`]: { name: 'Maple', owner: 'gungun', createdAt: now() },
        [`${T}/invite`]: { code: 'maplecode1' },
        [`${T}/members/gungun`]: { name: 'Gungun', joinedAt: now() },
        'users/gungun': { town: 'maple' },
      }),
  );
}

/** A player joins the town with a code (the join code and the membership go in one write). */
const joinTown = (uid: string, code: string) =>
  as(uid)
    .ref()
    .update({
      [`${T}/joinCodes/${uid}`]: code,
      [`${T}/members/${uid}`]: { name: uid, joinedAt: now() },
      [`users/${uid}`]: { town: 'maple' },
    });

/** A town member starts a household and points their membership at it. */
const foundHousehold = (uid: string, hh: string, code: string) =>
  as(uid)
    .ref()
    .update({
      [`${T}/households/${hh}/info`]: { name: `${uid}'s house`, founder: uid, createdAt: now() },
      [`${T}/households/${hh}/members/${uid}`]: '1',
      [`${T}/households/${hh}/rooms/1`]: uid,
      [`${T}/households/${hh}/invite`]: { code },
      [`${T}/members/${uid}/household`]: hh,
    });

/** A town member joins a household with its code. */
const joinHousehold = (uid: string, hh: string, code: string, room = '2') =>
  as(uid)
    .ref()
    .update({
      [`${T}/households/${hh}/joinCodes/${uid}`]: code,
      [`${T}/households/${hh}/members/${uid}`]: room,
      [`${T}/households/${hh}/rooms/${room}`]: uid,
      [`${T}/members/${uid}/household`]: hh,
    });

/** A household member claims a free plot for their household. */
const claimPlot = (uid: string, hh: string, plot: string) =>
  as(uid)
    .ref()
    .update({ [`${T}/plots/${plot}`]: hh, [`${T}/households/${hh}/info/plot`]: plot });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-studyverse',
    database: { host: '127.0.0.1', port: Number(process.env.FIREBASE_DATABASE_EMULATOR_HOST?.split(':')[1] ?? 9000), rules: readFileSync('database.rules.json', 'utf8') },
  });
});
afterAll(() => env.cleanup());
beforeEach(() => env.clearDatabase());

describe('house timers', () => {
  it('a member can start a house timer (h + household id), and odd names are refused', async () => {
    await createTown();
    const t = { by: 'gungun', name: 'Gungun', startedAt: now(), endsAt: now() + 25 * 60000 };
    await assertSucceeds(as('gungun').ref(`${T}/tables/habcd2345`).set(t));
    await assertFails(as('gungun').ref(`${T}/tables/hABCD`).set(t));
    await assertFails(as('gungun').ref(`${T}/tables/house1`).set(t));
  });
});

describe('starting a town', () => {
  it('only a town maker can start one, and nobody can make themselves a maker', async () => {
    const info = { name: 'Mine', owner: 'stranger', createdAt: now() };
    await assertFails(as('stranger').ref('towns/mine/info').set(info));
    await assertFails(as('stranger').ref('makers/stranger').set(true));
    await assertFails(as('stranger').ref('makers/gungun').once('value'));
    await createTown();
  });
});

describe('creating and joining a town', () => {
  it('lets someone create a town and become its owner', async () => {
    await createTown();
    await assertSucceeds(as('gungun').ref(`${T}/members`).get());
  });

  it('does not let anyone take over an existing town', async () => {
    await createTown();
    await assertFails(as('mallory').ref(`${T}/info`).set({ name: 'Mine', owner: 'mallory', createdAt: now() }));
  });

  it('shows nothing of a town to strangers or to people without an invite', async () => {
    await createTown();
    await assertFails(stranger().ref(`${T}/info`).get());
    await assertFails(as('mallory').ref(`${T}/info`).get());
    await assertFails(as('mallory').ref(`${T}/members`).get());
    await assertFails(as('mallory').ref(`${T}/invite`).get());
    await assertFails(as('mallory').ref('towns').get());
  });

  it('lets people join only with the right invite code', async () => {
    await createTown();
    await assertFails(joinTown('mallory', 'wrongcode1'));
    await assertFails(as('mallory').ref(`${T}/members/mallory`).set({ name: 'Mallory', joinedAt: now() }));
    await assertSucceeds(joinTown('aisha', 'maplecode1'));
    await assertSucceeds(as('aisha').ref(`${T}/members`).get());
  });

  it('does not let a member join someone else in', async () => {
    await createTown();
    await joinTown('aisha', 'maplecode1');
    await assertFails(as('aisha').ref(`${T}/members/mallory`).set({ name: 'Mallory', joinedAt: now() }));
  });

  it('lets only the owner reset the invite code, and old codes then stop working', async () => {
    await createTown();
    await joinTown('aisha', 'maplecode1');
    await assertFails(as('aisha').ref(`${T}/invite/code`).set('aishacode99'));
    await assertSucceeds(as('gungun').ref(`${T}/invite/code`).set('newmaple22'));
    await assertFails(joinTown('meera', 'maplecode1'));
    await assertSucceeds(joinTown('meera', 'newmaple22'));
    await assertSucceeds(as('aisha').ref(`${T}/info`).get());
  });

  it('lets the owner remove and ban someone, who then loses access and cannot rejoin', async () => {
    await createTown();
    await joinTown('aisha', 'maplecode1');
    await assertFails(as('aisha').ref(`${T}/members/gungun`).remove());
    await assertSucceeds(as('gungun').ref().update({ [`${T}/members/aisha`]: null, [`${T}/banned/aisha`]: true }));
    await assertFails(as('aisha').ref(`${T}/info`).get());
    await assertFails(joinTown('aisha', 'maplecode1'));
  });

  it('lets a member leave', async () => {
    await createTown();
    await joinTown('aisha', 'maplecode1');
    await assertSucceeds(as('aisha').ref(`${T}/members/aisha`).remove());
    await assertFails(as('aisha').ref(`${T}/info`).get());
  });

  it('keeps each player index private', async () => {
    await createTown();
    await assertFails(as('aisha').ref('users/gungun').get());
    await assertFails(as('aisha').ref('users/gungun').set({ town: 'other' }));
  });
});

describe('households and plots', () => {
  beforeEach(async () => {
    await createTown();
    for (const uid of ['aisha', 'rohan', 'meera']) await joinTown(uid, 'maplecode1');
    await assertSucceeds(foundHousehold('aisha', 'h1', 'aishahouse1'));
  });

  it('shows household names and members to the whole town', async () => {
    await assertSucceeds(as('meera').ref(`${T}/households/h1/info`).get());
    await assertSucceeds(as('meera').ref(`${T}/households/h1/members`).get());
  });

  it('keeps the household invite code inside the household', async () => {
    await assertSucceeds(as('aisha').ref(`${T}/households/h1/invite`).get());
    await assertFails(as('meera').ref(`${T}/households/h1/invite`).get());
  });

  it('lets people move in only with the household code', async () => {
    await assertFails(joinHousehold('meera', 'h1', 'wrongcode1'));
    await assertSucceeds(joinHousehold('rohan', 'h1', 'aishahouse1'));
  });

  it('does not let someone claim to live in a house they never joined', async () => {
    await assertFails(as('meera').ref(`${T}/members/meera/household`).set('h1'));
    await assertFails(as('meera').ref(`${T}/households/h1/members/meera`).set(true));
  });

  it('lets a household claim one free plot, and nobody else take it', async () => {
    await assertSucceeds(claimPlot('aisha', 'h1', '2'));
    await assertSucceeds(as('meera').ref(`${T}/plots`).get());
    await assertSucceeds(foundHousehold('meera', 'h2', 'meerahouse1'));
    await assertFails(claimPlot('meera', 'h2', '2'));
    await assertFails(claimPlot('meera', 'h1', '3'));
    await assertSucceeds(claimPlot('meera', 'h2', '3'));
  });

  it('does not let a household point at a plot it did not claim', async () => {
    await assertFails(as('aisha').ref(`${T}/households/h1/info/plot`).set('5'));
  });
});

describe('private houses, knocking and visits', () => {
  const item = { id: 'lamp1', item: 'lamp', x: 40, y: 60, placed: true };
  beforeEach(async () => {
    await createTown();
    for (const uid of ['aisha', 'rohan', 'meera']) await joinTown(uid, 'maplecode1');
    await foundHousehold('aisha', 'h1', 'aishahouse1');
    await joinHousehold('rohan', 'h1', 'aishahouse1');
  });

  it('lets the household see and change its furniture', async () => {
    await assertSucceeds(as('rohan').ref(`${T}/households/h1/home/lamp1`).set(item));
    await assertSucceeds(as('aisha').ref(`${T}/households/h1/home`).get());
  });

  it('keeps the house private from neighbours', async () => {
    await assertFails(as('meera').ref(`${T}/households/h1/home`).get());
    await assertFails(as('meera').ref(`${T}/households/h1/home/lamp1`).set(item));
  });

  it('rejects furniture that is not shaped like furniture', async () => {
    await assertFails(as('aisha').ref(`${T}/households/h1/home/lamp1`).set({ id: 'lamp1', hack: true }));
    await assertFails(as('aisha').ref(`${T}/households/h1/home/lamp1`).set({ ...item, id: 'other' }));
  });

  it('lets a neighbour knock, and the household see and clear it', async () => {
    await assertSucceeds(as('meera').ref(`${T}/households/h1/knocks/meera`).set({ name: 'Meera', at: now() }));
    await assertFails(as('meera').ref(`${T}/households/h1/knocks/rohan`).set({ name: 'Rohan?', at: now() }));
    await assertSucceeds(as('aisha').ref(`${T}/households/h1/knocks`).get());
    await assertFails(as('meera').ref(`${T}/households/h1/knocks`).get());
    await assertSucceeds(as('aisha').ref(`${T}/households/h1/knocks/meera`).remove());
  });

  it('lets a visitor look around while let in, never move things, and not after the visit ends', async () => {
    await assertFails(as('meera').ref(`${T}/households/h1/visitors/meera`).set({ until: now() + 600_000 }));
    await assertSucceeds(as('aisha').ref(`${T}/households/h1/visitors/meera`).set({ until: now() + 600_000 }));
    await assertSucceeds(as('meera').ref(`${T}/households/h1/home`).get());
    await assertFails(as('meera').ref(`${T}/households/h1/home/lamp1`).set(item));
    await assertSucceeds(as('aisha').ref(`${T}/households/h1/visitors/meera`).set({ until: now() - 1 }));
    await assertFails(as('meera').ref(`${T}/households/h1/home`).get());
  });

  it('lets a visitor end their own visit (walking out), but never extend it or end someone else\'s', async () => {
    await as('aisha').ref(`${T}/households/h1/visitors/meera`).set({ until: now() + 600_000 });
    await assertFails(as('meera').ref(`${T}/households/h1/visitors/meera`).set({ until: now() + 900_000 }));
    await assertFails(as('ben').ref(`${T}/households/h1/visitors/meera`).remove());
    await assertSucceeds(as('meera').ref(`${T}/households/h1/visitors/meera`).remove());
    await assertFails(as('meera').ref(`${T}/households/h1/home`).get());
  });

  it('cuts off a member who leaves, even if they keep an old entry', async () => {
    await assertSucceeds(as('rohan').ref(`${T}/members/rohan/household`).remove());
    await assertFails(as('rohan').ref(`${T}/households/h1/home`).get());
  });
});

describe('who is where, and chat', () => {
  beforeEach(async () => {
    await createTown();
    for (const uid of ['aisha', 'meera']) await joinTown(uid, 'maplecode1');
    await foundHousehold('aisha', 'h1', 'aishahouse1');
  });
  const pose = { scene: 'island', x: 10, y: 20, dir: 'down', moving: false, sitting: false };

  it('shares positions in public places with the whole town only', async () => {
    await assertSucceeds(as('meera').ref(`${T}/here/street/meera/pose`).set(pose));
    await assertSucceeds(as('aisha').ref(`${T}/here/street`).get());
    await assertFails(as('mallory').ref(`${T}/here/street`).get());
    await assertFails(as('aisha').ref(`${T}/here/street/meera/pose`).set(pose));
  });

  it('keeps who is inside a house, and what they say, private to the household and visitors', async () => {
    await assertSucceeds(as('aisha').ref(`${T}/here/house-h1/aisha/pose`).set(pose));
    await assertFails(as('meera').ref(`${T}/here/house-h1`).get());
    await assertFails(as('meera').ref(`${T}/here/house-h1/meera/pose`).set(pose));
    await as('aisha').ref(`${T}/households/h1/visitors/meera`).set({ until: now() + 600_000 });
    await assertSucceeds(as('meera').ref(`${T}/here/house-h1`).get());
    await assertSucceeds(as('meera').ref(`${T}/here/house-h1/meera/say`).set({ text: 'Cute lamp!', at: now() }));
  });

  it('only accepts known places and short chat lines', async () => {
    await assertFails(as('meera').ref(`${T}/here/rooftop/meera/pose`).set(pose));
    await assertSucceeds(as('meera').ref(`${T}/here/cafe/meera/say`).set({ text: 'hi', at: now() }));
    await assertFails(as('meera').ref(`${T}/here/cafe/meera/say`).set({ text: 'x'.repeat(81), at: now() }));
  });

  it('lets players update only their own profile', async () => {
    await assertSucceeds(as('meera').ref(`${T}/players/meera/profile/name`).set('Meera'));
    await assertFails(as('meera').ref(`${T}/players/aisha/profile/name`).set('Not Aisha'));
    await assertSucceeds(as('aisha').ref(`${T}/players/meera/profile`).get());
  });
});

describe('mailboxes, the noticeboard, table timers and the town goal', () => {
  beforeEach(async () => {
    await createTown();
    for (const uid of ['aisha', 'meera']) await joinTown(uid, 'maplecode1');
    await foundHousehold('aisha', 'h1', 'aishahouse1');
  });
  const note = (from: string) => ({ from, name: from, text: 'Good luck today!', at: now() });

  it('lets anyone in the town leave a note in a mailbox, as themselves only', async () => {
    await assertSucceeds(as('meera').ref(`${T}/households/h1/mail/n1`).set(note('meera')));
    await assertFails(as('meera').ref(`${T}/households/h1/mail/n2`).set(note('aisha')));
    await assertFails(as('mallory').ref(`${T}/households/h1/mail/n3`).set(note('mallory')));
    await assertFails(as('meera').ref(`${T}/households/h1/mail/n1`).set({ ...note('meera'), text: 'changed' }));
  });

  it('keeps the mailbox private to the household, who can throw notes away', async () => {
    await assertSucceeds(as('meera').ref(`${T}/households/h1/mail/n1`).set(note('meera')));
    await assertFails(as('meera').ref(`${T}/households/h1/mail`).get());
    await assertSucceeds(as('aisha').ref(`${T}/households/h1/mail`).get());
    await assertFails(as('meera').ref(`${T}/households/h1/mail/n1`).remove());
    await assertSucceeds(as('aisha').ref(`${T}/households/h1/mail/n1`).remove());
  });

  it('rejects notes that are too long', async () => {
    await assertFails(as('meera').ref(`${T}/households/h1/mail/n1`).set({ ...note('meera'), text: 'x'.repeat(201) }));
    await assertFails(as('meera').ref(`${T}/notices/p1`).set({ uid: 'meera', name: 'Meera', text: 'x'.repeat(201), at: now() }));
  });

  it('lets members pin notices as themselves; the writer or the owner takes them down', async () => {
    const pin = { uid: 'meera', name: 'Meera', text: 'Study club at 6?', at: now() };
    await assertSucceeds(as('meera').ref(`${T}/notices/p1`).set(pin));
    await assertSucceeds(as('aisha').ref(`${T}/notices`).get());
    await assertFails(stranger().ref(`${T}/notices`).get());
    await assertFails(as('aisha').ref(`${T}/notices/p2`).set(pin));
    await assertFails(as('aisha').ref(`${T}/notices/p1`).remove());
    await assertSucceeds(as('gungun').ref(`${T}/notices/p1`).remove());
    await assertSucceeds(as('meera').ref(`${T}/notices/p3`).set(pin));
    await assertSucceeds(as('meera').ref(`${T}/notices/p3`).remove());
  });

  it('lets members add coins to the town jar, only ever more', async () => {
    const r = (u: string) => as(u).ref(`${T}/jar/2026-W50/meera`);
    await assertSucceeds(r('meera').set(2));
    await assertSucceeds(r('meera').set(3));
    await assertFails(r('meera').set(1));
    await assertFails(r('meera').set(3.5));
    await assertFails(r('aisha').set(9));
    await assertFails(as('meera').ref(`${T}/jar/week50/meera`).set(4));
    await assertSucceeds(as('aisha').ref(`${T}/jar/2026-W50`).get());
  });

  it('lets members send one paper lantern a night as themselves, and the owner take one down', async () => {
    const day = '2026-12-13';
    const l = { name: 'Meera', text: 'finished the cell biology notes', color: 2, group: 'g1', at: now() };
    await assertSucceeds(as('meera').ref(`${T}/lanterns/${day}/meera`).set(l));
    await assertFails(as('meera').ref(`${T}/lanterns/${day}/meera`).set({ ...l, text: 'again' }));
    await assertFails(as('aisha').ref(`${T}/lanterns/${day}/meera`).remove());
    await assertFails(as('aisha').ref(`${T}/lanterns/${day}/aisha`).set({ ...l, text: 'x'.repeat(61) }));
    await assertFails(as('aisha').ref(`${T}/lanterns/${day}/aisha`).set({ ...l, color: 9 }));
    await assertFails(stranger().ref(`${T}/lanterns/${day}/stranger`).set(l));
    await assertSucceeds(as('aisha').ref(`${T}/lanterns/${day}`).get());
    await assertSucceeds(as('gungun').ref(`${T}/lanterns/${day}/meera`).remove());
  });

  it('lets members put a star in the sky for each session, as themselves, and take their own down', async () => {
    const star = { name: 'Meera', subject: 'Organic chemistry', min: 90, at: now() };
    const r = (u: string, who = 'meera', id = 's1') => as(u).ref(`${T}/stars/2026-12-13/${who}/${id}`);
    await assertSucceeds(r('meera').set(star));
    await assertFails(r('meera').set({ ...star, min: 20 }));
    await assertFails(r('aisha', 'meera', 's2').set(star));
    await assertFails(r('meera', 'meera', 's3').set({ ...star, min: 400 }));
    await assertFails(r('meera', 'meera', 's4').set({ ...star, extra: 1 }));
    await assertFails(r('aisha').remove());
    await assertSucceeds(as('aisha').ref(`${T}/stars/2026-12-13`).get());
    await assertFails(stranger().ref(`${T}/stars/2026-12-13`).get());
    await assertSucceeds(r('meera').remove());
  });

  it('lets members open lilies on the garden pond as themselves, once each', async () => {
    const lily = { name: 'Meera', subject: 'History', min: 45, at: now() };
    const r = (u: string, who = 'meera', id = 'l1') => as(u).ref(`${T}/lilies/2026-12-13/${who}/${id}`);
    await assertSucceeds(r('meera').set(lily));
    await assertFails(r('meera').set({ ...lily, min: 50 }));
    await assertFails(r('aisha', 'meera', 'l5').set(lily));
    await assertFails(r('meera', 'meera', 'l2').set({ ...lily, min: 500 }));
    await assertFails(r('meera', 'meera', 'l3').set({ ...lily, extra: 1 }));
    await assertFails(as('meera').ref(`${T}/lilies/today/meera/l4`).set(lily));
    await assertSucceeds(as('aisha').ref(`${T}/lilies/2026-12-13`).get());
    await assertFails(stranger().ref(`${T}/lilies/2026-12-13`).get());
  });

  it('lets members sign up for the quiet hour as themselves', async () => {
    await assertSucceeds(as('meera').ref(`${T}/quiet/2026-12-13/meera`).set(true));
    await assertSucceeds(as('aisha').ref(`${T}/quiet/2026-12-13`).get());
    await assertFails(as('aisha').ref(`${T}/quiet/2026-12-13/meera`).set(true));
    await assertFails(as('meera').ref(`${T}/quiet/tomorrow/meera`).set(true));
    await assertFails(as('meera').ref(`${T}/quiet/2026-12-13/meera`).set('yes'));
    await assertFails(stranger().ref(`${T}/quiet/2026-12-13`).get());
    await assertSucceeds(as('meera').ref(`${T}/quiet/2026-12-13/meera`).remove());
  });

  it('lets members plan group sessions, join them as themselves, and the planner or owner cancel them', async () => {
    const plan = { by: 'meera', name: 'Meera', title: 'Calculus revision', at: now() + 3600000, min: 45 };
    await assertSucceeds(as('meera').ref(`${T}/groups/g1`).set(plan));
    await assertSucceeds(as('aisha').ref(`${T}/groups`).get());
    await assertFails(stranger().ref(`${T}/groups`).get());
    // Not as someone else, not too long, not too far ahead.
    await assertFails(as('aisha').ref(`${T}/groups/g2`).set(plan));
    await assertFails(as('meera').ref(`${T}/groups/g3`).set({ ...plan, min: 300 }));
    await assertFails(as('meera').ref(`${T}/groups/g4`).set({ ...plan, at: now() + 8 * 86400000 }));
    await assertFails(as('meera').ref(`${T}/groups/g5`).set({ ...plan, title: 'x'.repeat(61) }));
    // Joining: only yourself.
    await assertSucceeds(as('aisha').ref(`${T}/groups/g1/going/aisha`).set(true));
    await assertFails(as('aisha').ref(`${T}/groups/g1/going/meera`).set(true));
    await assertFails(stranger().ref(`${T}/groups/g1/going/stranger`).set(true));
    await assertSucceeds(as('aisha').ref(`${T}/groups/g1/going/aisha`).remove());
    // Nobody else can change the plan itself.
    await assertFails(as('aisha').ref(`${T}/groups/g1/title`).set('Mine now'));
    await assertFails(as('aisha').ref(`${T}/groups/g1`).remove());
    await assertSucceeds(as('meera').ref(`${T}/groups/g1`).remove());
    await assertSucceeds(as('meera').ref(`${T}/groups/g6`).set(plan));
    await assertSucceeds(as('gungun').ref(`${T}/groups/g6`).remove());
    // A campfire: the place and up to eight seats.
    await assertSucceeds(as('meera').ref(`${T}/groups/g7`).set({ ...plan, place: 'campfire', seats: 8 }));
    await assertFails(as('meera').ref(`${T}/groups/g8`).set({ ...plan, place: 'beach', seats: 4 }));
    await assertFails(as('meera').ref(`${T}/groups/g9`).set({ ...plan, place: 'campfire', seats: 20 }));
    // An invitation note that points at it.
    await assertSucceeds(as('meera').ref(`${T}/households/h1/mail/inv`).set({ from: 'meera', name: 'Meera', text: 'Come to my campfire', at: now(), group: 'g7' }));
  });

  it('lets members start a table timer as themselves, for at most three hours', async () => {
    const timer = (by: string, mins: number) => ({ by, name: by, startedAt: now(), endsAt: now() + mins * 60000 });
    await assertSucceeds(as('meera').ref(`${T}/tables/t0`).set(timer('meera', 25)));
    await assertSucceeds(as('aisha').ref(`${T}/tables`).get());
    await assertFails(as('meera').ref(`${T}/tables/t1`).set(timer('aisha', 25)));
    await assertFails(as('meera').ref(`${T}/tables/t2`).set(timer('meera', 240)));
    await assertFails(as('meera').ref(`${T}/tables/lounge`).set(timer('meera', 25)));
    await assertFails(as('mallory').ref(`${T}/tables/t3`).set(timer('mallory', 25)));
  });

  it('lets players share their own study minutes for the town goal', async () => {
    await assertSucceeds(as('meera').ref(`${T}/players/meera`).update({ today: { day: '2026-12-11', minutes: 50 }, week: { id: '2026-12-07', minutes: 120 } }));
    await assertFails(as('meera').ref(`${T}/players/aisha/week`).set({ id: '2026-12-07', minutes: 9999 }));
    await assertFails(as('meera').ref(`${T}/players/meera/week`).set({ id: '2026-12-07', minutes: -5 }));
    await assertSucceeds(as('aisha').ref(`${T}/players/meera/week`).get());
  });

  it('does not let a household grant a visit longer than a day', async () => {
    await assertSucceeds(as('aisha').ref(`${T}/households/h1/visitors/meera`).set({ until: now() + 2 * 3600000 }));
    await assertFails(as('aisha').ref(`${T}/households/h1/visitors/meera`).set({ until: now() + 3 * 86400000 }));
  });
});

describe("today's two-player game keeps working", () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await ctx.database().ref().set({
        members: { one: 'gungun', two: 'partner' },
        invite: { code: 'oldcode123' },
        island: { home: {} },
        towns: { maple: { info: { name: 'Maple', owner: 'aisha', createdAt: 1 } } },
      });
    });
  });

  it('lets the two seats read and write the island', async () => {
    await assertSucceeds(as('partner').ref('island').get());
    await assertSucceeds(as('gungun').ref('players/gungun/pose').set({ scene: 'island', x: 1, y: 2 }));
  });

  it('does not let the two seats read towns they are not in, or anything at the root', async () => {
    await assertFails(as('gungun').ref('towns/maple/info').get());
    await assertFails(as('gungun').ref().get());
  });

  it('keeps the island closed to everyone else', async () => {
    await assertFails(as('mallory').ref('island').get());
  });
});

it('the rules file is valid JSON', () => {
  expect(() => JSON.parse(readFileSync('database.rules.json', 'utf8'))).not.toThrow();
});
