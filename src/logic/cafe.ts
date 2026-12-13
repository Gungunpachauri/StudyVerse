// The café's chalk menu: drinks and cakes to have now (your drink sits on your desk next session) and things to take
// home. Prices in coins. Pure data, no Phaser or React.

export type MenuKind = 'drink' | 'cake' | 'home';
export interface MenuItem {
  id: string;
  name: string;
  kind: MenuKind;
  price: number;
  /** What the barista says as she hands it over. */
  line: string;
}

export const CAFE_MENU: MenuItem[] = [
  { id: 'cocoa', name: 'Hot chocolate', kind: 'drink', price: 3, line: 'Marshmallows on top. Perfect for a long session.' },
  { id: 'chai', name: 'Chai latte', kind: 'drink', price: 3, line: 'Warm and spicy. Ready for the next chapter?' },
  { id: 'mint', name: 'Mint tea', kind: 'drink', price: 2, line: 'Fresh mint, a ginger biscuit on the side.' },
  { id: 'lemon', name: 'Iced lemonade', kind: 'drink', price: 2, line: 'Ice cold, with a slice of lemon.' },
  { id: 'bun', name: 'Cinnamon bun', kind: 'cake', price: 3, line: 'Still warm from the oven.' },
  { id: 'cake', name: 'Strawberry cake', kind: 'cake', price: 4, line: 'The last slice. Lucky you.' },
  { id: 'beans', name: 'Bag of beans', kind: 'home', price: 6, line: 'For the study desk at home.' },
  { id: 'cookies', name: 'Tin of cookies', kind: 'home', price: 5, line: 'Share them, or don\'t. I won\'t tell.' },
];

export const menuItem = (id: string) => CAFE_MENU.find((m) => m.id === id);

/** Coins left after buying, or null if there are not enough. */
export const afterBuying = (coins: number, item: MenuItem): number | null => (coins >= item.price ? coins - item.price : null);
