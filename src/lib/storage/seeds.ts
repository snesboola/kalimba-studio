/**
 * Starter songs. All are traditional or long out of copyright.
 * Tabs use the app's numbered notation (see src/lib/music/tabs.ts).
 */
export interface SeedSong {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  beatsPerBar: number;
  tab: string;
}

export const SEED_SONGS: SeedSong[] = [
  {
    id: "seed-twinkle",
    title: "Twinkle Twinkle Little Star",
    artist: "Traditional",
    bpm: 90,
    beatsPerBar: 4,
    tab: `1 1 5 5 | 6 6 5 - | 4 4 3 3 | 2 2 1 -
5 5 4 4 | 3 3 2 - | 5 5 4 4 | 3 3 2 -
1 1 5 5 | 6 6 5 - | 4 4 3 3 | 2 2 1 -`,
  },
  {
    id: "seed-mary",
    title: "Mary Had a Little Lamb",
    artist: "Traditional",
    bpm: 100,
    beatsPerBar: 4,
    tab: `3 2 1 2 | 3 3 3 - | 2 2 2 - | 3 5 5 -
3 2 1 2 | 3 3 3 3 | 2 2 3 2 | 1 - - -`,
  },
  {
    id: "seed-ode",
    title: "Ode to Joy",
    artist: "Ludwig van Beethoven",
    bpm: 100,
    beatsPerBar: 4,
    tab: `3 3 4 5 | 5 4 3 2 | 1 1 2 3 | 3 -_ 2_ 2 -
3 3 4 5 | 5 4 3 2 | 1 1 2 3 | 2 -_ 1_ 1 -`,
  },
  {
    id: "seed-amazing-grace",
    title: "Amazing Grace",
    artist: "John Newton",
    bpm: 80,
    beatsPerBar: 3,
    tab: `5 | 1° - 3°_ 1°_ | 3° - 2° | 1° - 6 | 5 - 5 |
1° - 3°_ 1°_ | 3° - 2°_ 3°_ | 5° - - | - - 3°_ 5°_ |
5° - 3°_ 1°_ | 3° - 2° | 1° - 6 | 5 - 5 | 1° - 3°_ 1°_ | 3° - 2° | 1° - -`,
  },
  {
    id: "seed-chords",
    title: "First Chords (exercise)",
    artist: "Kalimba Studio",
    bpm: 70,
    beatsPerBar: 4,
    tab: `(1 3 5) - - - | (4 6 1°) - - - | (5 7 2°) - - - | (1 3 5) - - -`,
  },
];
