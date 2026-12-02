// P26 C8: the Vault's 自分で並べた順. Each saved progression may carry `vaultOrder` (a rank; lower is higher in the list).
// A progression without one counts as newly saved: it goes on top, newest first. So a Vault that was never ordered
// shows the 新しい順 order, and a new save lands on top (on top of its folder too, since folders keep this order).
import type { SavedProgressionBlock, SongIdea } from "./types";

type Placed = { ideaId: string; block: SavedProgressionBlock };
export type VaultOrderKey = { ideaId: string; blockId: string };

const captured = (block: SavedProgressionBlock) => Date.parse(block.capturedAt) || 0;

/** The 自分で並べた順 comparison: unranked first (newest first), then by rank, ties newest first. */
export function compareVaultOrder(left: SavedProgressionBlock, right: SavedProgressionBlock): number {
  const a = left.vaultOrder;
  const b = right.vaultOrder;
  if (a === undefined || b === undefined) {
    if (a !== b) return a === undefined ? -1 : 1;
  } else if (a !== b) {
    return a - b;
  }
  return captured(right) - captured(left);
}

function placedBlocks(ideas: readonly SongIdea[]): Placed[] {
  return ideas.flatMap((idea) => (idea.progressionBlocks ?? []).map((block) => ({ ideaId: idea.id, block })))
    .sort((left, right) => compareVaultOrder(left.block, right.block));
}

function withRanks(ideas: readonly SongIdea[], ordered: readonly Placed[]): SongIdea[] {
  const rank = new Map(ordered.map((entry, index) => [`${entry.ideaId}:${entry.block.id}`, index]));
  return ideas.map((idea) => (idea.progressionBlocks?.length
    ? {
        ...idea,
        progressionBlocks: idea.progressionBlocks.map((block) => {
          const vaultOrder = rank.get(`${idea.id}:${block.id}`)!;
          return block.vaultOrder === vaultOrder ? block : { ...block, vaultOrder };
        }),
      }
    : idea));
}

/** On load: once any progression is ranked, missing and repeated ranks are renumbered 0…n-1 in the current order. */
export function normalizeVaultOrder(ideas: SongIdea[]): SongIdea[] {
  const blocks = ideas.flatMap((idea) => idea.progressionBlocks ?? []);
  if (!blocks.some((block) => block.vaultOrder !== undefined)) return ideas;
  const ranks = blocks.map((block) => block.vaultOrder);
  if (ranks.every((rank) => rank !== undefined) && new Set(ranks).size === ranks.length) return ideas;
  return withRanks(ideas, placedBlocks(ideas));
}

const same = (entry: Placed, key: VaultOrderKey) => entry.ideaId === key.ideaId && entry.block.id === key.blockId;

/** Puts `moved` just before / after `anchor` and ranks every progression 0…n-1. */
export function placeInVaultOrder(ideas: readonly SongIdea[], moved: VaultOrderKey, anchor: VaultOrderKey, edge: "before" | "after"): SongIdea[] {
  const ordered = placedBlocks(ideas);
  const from = ordered.findIndex((entry) => same(entry, moved));
  if (from < 0 || !ordered.some((entry) => same(entry, anchor)) || same(ordered[from]!, anchor)) return [...ideas];
  const [entry] = ordered.splice(from, 1);
  const at = ordered.findIndex((candidate) => same(candidate, anchor)) + (edge === "after" ? 1 : 0);
  ordered.splice(at, 0, entry!);
  return withRanks(ideas, ordered);
}

/**
 * A progression that changes group (a folder, or 未分類) goes after the last progression already in that group
 * (`inGroup`); an empty group keeps its place. Every progression is ranked 0…n-1.
 */
export function placeAtGroupEnd(ideas: readonly SongIdea[], moved: VaultOrderKey, inGroup: (block: SavedProgressionBlock) => boolean): SongIdea[] {
  const ordered = placedBlocks(ideas);
  const from = ordered.findIndex((entry) => same(entry, moved));
  if (from < 0) return [...ideas];
  const [entry] = ordered.splice(from, 1);
  let last = -1;
  ordered.forEach((candidate, index) => { if (inGroup(candidate.block)) last = index; });
  ordered.splice(last < 0 ? from : last + 1, 0, entry!);
  return withRanks(ideas, ordered);
}
