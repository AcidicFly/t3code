import { getDescriptorStringValue, isReasoningSelect } from "@t3tools/client-runtime/model-traits";
import type { ModelCapabilities } from "@t3tools/contracts/model";
import type { ModelSelection } from "@t3tools/contracts/modelSelection";
import {
  createModelSelection,
  getProviderOptionDescriptors,
  selectableProviderOptionChoices,
} from "@t3tools/shared/model";

type EffortSource = {
  readonly selection: ModelSelection;
  readonly capabilities: ModelCapabilities | null | undefined;
};

/** A level the picked model lacks, held so the next model that has it gets it back. */
type HeldEffort = {
  readonly instanceId: string;
  readonly model: string;
  /** The level that model landed on instead; a change to it is a new choice. */
  readonly landed: string | null;
  readonly wanted: string;
};

const heldEffortByTarget = new Map<string, HeldEffort>();

function readEffort({ selection, capabilities }: EffortSource) {
  const descriptor =
    getProviderOptionDescriptors({
      caps: capabilities ?? {},
      selections: selection.options,
    }).find(isReasoningSelect) ?? null;
  return { descriptor, level: getDescriptorStringValue(descriptor, selection) };
}

/**
 * The picked model at the effort level the composer already shows. A model without that level
 * keeps its own, and the level returns with the next model that has it.
 */
export function carryEffort(
  targetKey: string,
  shown: EffortSource,
  picked: EffortSource,
): ModelSelection {
  const { selection } = picked;
  const shownLevel = readEffort(shown).level;
  const held = heldEffortByTarget.get(targetKey);
  heldEffortByTarget.delete(targetKey);
  const wanted =
    held?.instanceId === shown.selection.instanceId &&
    held.model === shown.selection.model &&
    held.landed === shownLevel
      ? held.wanted
      : shownLevel;
  if (wanted === null) return selection;
  const { descriptor, level } = readEffort(picked);
  if (
    !descriptor ||
    !selectableProviderOptionChoices(descriptor).some((choice) => choice.id === wanted)
  ) {
    heldEffortByTarget.set(targetKey, {
      instanceId: selection.instanceId,
      model: selection.model,
      landed: level,
      wanted,
    });
    return selection;
  }
  return createModelSelection(selection.instanceId, selection.model, [
    ...(selection.options ?? []).filter((option) => option.id !== descriptor.id),
    { id: descriptor.id, value: wanted },
  ]);
}
