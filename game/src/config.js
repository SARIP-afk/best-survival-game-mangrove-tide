// Tuning for Mangrove Tide: one island, one day-night rhythm, one set of costs.
// Every number the other modules read lives here, so balance changes touch one file.
export const WORLD_W = 2400;
export const WORLD_H = 1800;
export const ISLAND_CX = 1200;
export const ISLAND_CY = 900;
export const ISLAND_RX = 1050;
export const ISLAND_RY = 780;

export const DAY_LEN = 90;
export const NIGHT_LEN = 60;
export const CYCLE_LEN = DAY_LEN + NIGHT_LEN;
export const WIN_DAY = 4;

export const STEP = 1 / 60;
export const PLAYER_SPEED = 175;
export const PLAYER_RADIUS = 16;
export const USE_RANGE = 135;
export const SWING_COOLDOWN = 0.35;
export const SWING_DAMAGE = 34;

export const HUNGER_DRAIN = 0.35;
export const STARVE_DAMAGE = 2;
export const FIRE_REGEN = 1.5;
export const FIRE_REGEN_RANGE = 220;

export const CAMPFIRE_LIGHT = 330;
export const TORCH_LIGHT = 230;
export const PLAYER_LIGHT = 130;
export const EEL_FIRE_KEEPOUT = 250;

export const RECIPES = [
  { key: '1', id: 'torch', name: 'Torch', cost: { wood: 2, fiber: 1 }, blurb: 'Light that walks with you' },
  { key: '2', id: 'campfire', name: 'Campfire', cost: { wood: 5, stone: 3 }, blurb: 'Cook, heal, hold the dark back' },
  { key: '3', id: 'palisade', name: 'Palisade stake', cost: { wood: 4 }, blurb: 'A wall the night must chew through' },
  { key: '4', id: 'bandage', name: 'Bandage', cost: { fiber: 2 }, blurb: 'Heal 35 at once' },
  { key: '5', id: 'cooked', name: 'Cook crab meat', cost: { meat: 1 }, blurb: 'Needs a lit campfire nearby' },
];

export const COUNTS = { tree: 46, rock: 20, bush: 18, reed: 22 };
export const RESOURCE_HP = { tree: 3, rock: 3, bush: 2, reed: 2 };
export const RESOURCE_YIELD = {
  tree: { wood: 2 },
  rock: { stone: 2 },
  bush: { fruit: 2, fiber: 1 },
  reed: { fiber: 2 },
};
export const RESOURCE_RADIUS = { tree: 26, rock: 30, bush: 18, reed: 10 };

export const CRAB = { hp: 40, speed: 58, damage: 6, range: 30, aggro: 240, score: 10 };
export const EEL = { hp: 60, speed: 102, damage: 10, range: 34, aggro: 560, score: 25 };

export const BEST_KEY = 'mangrove-tide-best-days';
