import type Phaser from 'phaser';

// Name tags (Hearthlight): white with a plum outline normally; a gold plate with the minutes left while someone
// studies, so you can see at a glance who to join; mint while they are on a break. My own tag is always gold-ringed.

interface Status {
  focus?: number | null;
  brk?: number | null;
}

const BASE = { fontFamily: 'Pixelify Sans, sans-serif', fontSize: '6px' };

export function tagLook(tag: Phaser.GameObjects.Text, name: string, st: Status, mine: boolean) {
  const now = Date.now();
  const focusing = !!st.focus && st.focus > now;
  const resting = !focusing && !!st.brk && st.brk > now;
  const text = focusing ? `${name} ${Math.max(1, Math.ceil((st.focus! - now) / 60000))}m` : name;
  const kind = focusing ? 'focus' : resting ? 'break' : mine ? 'mine' : 'plain';
  if (tag.text === text && tag.getData('kind') === kind) return;
  tag.setData('kind', kind);
  if (kind === 'plain') tag.setStyle({ ...BASE, color: '#fbf3df', stroke: '#754c60', strokeThickness: 2, backgroundColor: null }).setPadding(0);
  else
    tag
      .setStyle({
        ...BASE,
        color: '#231520',
        stroke: null,
        strokeThickness: 0,
        backgroundColor: kind === 'focus' ? '#eae178' : kind === 'break' ? '#9bd4c3' : '#fbf3df',
      })
      .setPadding(1, 0, 1, 0);
  tag.setText(text);
}
