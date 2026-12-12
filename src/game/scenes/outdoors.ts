import { townsEnabled } from '../../net/town';

/** The outdoor scene you start in and come back out to: the town in the test town, the island in the live game. */
export const OUTDOORS: 'Town' | 'Island' = townsEnabled ? 'Town' : 'Island';
