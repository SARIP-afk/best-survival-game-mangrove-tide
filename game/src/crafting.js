// Gathering leads to crafting that answers a danger: every recipe spends one
// resource to save another, and the fifth only works beside a lit campfire.
import { RECIPES } from './config.js';
import { distance } from './random.js';
import { litFires } from './world.js';

export function canCraft(state, recipe) {
  for (const [key, amount] of Object.entries(recipe.cost)) {
    if ((state.inv[key] ?? 0) < amount) return false;
  }
  if (recipe.id === 'cooked') {
    const p = state.player;
    return litFires(state).some((f) => f.kind === 'campfire' && distance(p.x, p.y, f.x, f.y) < 220);
  }
  return true;
}

export function craftCostText(recipe) {
  return Object.entries(recipe.cost).map(([key, amount]) => `${amount} ${key}`).join(' + ');
}

// Spend the cost and place or apply the result. Returns a message for the HUD,
// or null when the recipe cannot be made right now.
export function tryCraft(state, index) {
  const recipe = RECIPES[index - 1];
  if (!recipe) return null;
  for (const [key, amount] of Object.entries(recipe.cost)) {
    if ((state.inv[key] ?? 0) < amount) {
      state.message = `Need ${craftCostText(recipe)} for ${recipe.name}.`;
      state.messageT = 2.5;
      return state.message;
    }
  }
  if (recipe.id === 'cooked' && !canCraft(state, recipe)) {
    state.message = 'Cooking needs a lit campfire nearby.';
    state.messageT = 2.5;
    return state.message;
  }
  for (const [key, amount] of Object.entries(recipe.cost)) state.inv[key] -= amount;
  const p = state.player;
  if (recipe.id === 'torch') {
    state.structures.push({ kind: 'torch', x: p.x + Math.cos(p.face) * 46, y: p.y + Math.sin(p.face) * 46, fuel: 90, hp: 1 });
    state.message = 'Torch planted — its light walks with you.';
  } else if (recipe.id === 'campfire') {
    state.structures.push({ kind: 'campfire', x: p.x + Math.cos(p.face) * 70, y: p.y + Math.sin(p.face) * 70, fuel: 240, hp: 1, spent: false });
    state.message = 'Campfire lit — cook here, heal here, hold the dark here.';
  } else if (recipe.id === 'palisade') {
    state.structures.push({ kind: 'palisade', x: p.x + Math.cos(p.face) * 60, y: p.y + Math.sin(p.face) * 60, fuel: 0, hp: 60 });
    state.message = 'Palisade stake driven in.';
  } else if (recipe.id === 'bandage') {
    p.hp = Math.min(100, p.hp + 35);
    state.message = 'Bandaged — +35 health.';
  } else if (recipe.id === 'cooked') {
    state.inv.cooked += 1;
    state.message = 'Crab meat roasted — eat it with Q.';
  }
  state.messageT = 2.5;
  state.built += recipe.id === 'bandage' || recipe.id === 'cooked' ? 0 : 1;
  return state.message;
}
