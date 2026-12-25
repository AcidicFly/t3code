import type { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { useEffect, useRef, useState } from "react";

import { useComposerDraftStore } from "../../composerDraftStore";
import { modelPickerModelKey } from "./modelPickerKeys";

/** How long a pointer rests on a row before the pane previews it. */
export const MODEL_PICKER_PREVIEW_REST_MS = 120;

/** What the model list reports to the pane that previews the model under the user's attention. */
export type ModelPickerPreviewEvent =
  | {
      readonly kind: "highlight";
      /** The highlighted model row; null when the highlight left the models. */
      readonly modelKey: string | null;
      /** Base UI's highlight reason: "pointer", "keyboard", or "none" for automatic highlights. */
      readonly reason: string;
    }
  | {
      readonly kind: "tab";
      readonly tab: ProviderInstanceId | "favorites";
      /** Pickable models in list order when `selectedKey` is null; may be empty otherwise. */
      readonly modelKeys: ReadonlyArray<string>;
      /** The selected model's key when the tab lists it. */
      readonly selectedKey: string | null;
    }
  | { readonly kind: "pointer-move" };

/**
 * Which model the docked pane previews. Keyboard and automatic highlights show at once; a pointer's
 * once it rests, and it holds while the pointer is over the pane. A switched tab previews its last
 * used model, else its first. Null until then: the pane shows the selected model.
 */
export function useModelPickerPreview() {
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const [tabKey, setTabKey] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The row the running timer will preview; null while it waits to fall back to the tab's model.
  const pendingRef = useRef<{ readonly key: string | null } | null>(null);
  const shownFromPointerRef = useRef(false);
  const paneHoveredRef = useRef(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stops the hover-intent timer when the picker closes
  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    },
    [],
  );

  const cancel = () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    pendingRef.current = null;
  };
  const settle = (key: string | null) => {
    cancel();
    pendingRef.current = { key };
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      pendingRef.current = null;
      // The pointer reached the pane on its way out of the list: keep what it shows.
      if (key === null && paneHoveredRef.current) return;
      shownFromPointerRef.current = key !== null;
      setHighlightKey(key);
    }, MODEL_PICKER_PREVIEW_REST_MS);
  };

  const onEvent = (event: ModelPickerPreviewEvent) => {
    if (event.kind === "pointer-move") {
      // Rest means no movement, so a pointer still gliding over a row keeps the timer waiting.
      if (pendingRef.current?.key) settle(pendingRef.current.key);
      return;
    }
    if (event.kind === "highlight") {
      if (event.reason === "pointer") {
        settle(event.modelKey);
        return;
      }
      cancel();
      shownFromPointerRef.current = false;
      setHighlightKey(event.modelKey);
      return;
    }
    cancel();
    shownFromPointerRef.current = false;
    setHighlightKey(null);
    if (event.selectedKey !== null) {
      setTabKey(event.selectedKey);
      return;
    }
    // Read at the switch, not subscribed: the pane follows the tab, not later picks elsewhere.
    const remembered =
      event.tab === "favorites"
        ? undefined
        : useComposerDraftStore.getState().stickyModelSelectionByProvider[event.tab]?.model;
    const rememberedKey =
      remembered !== undefined && event.tab !== "favorites"
        ? modelPickerModelKey(event.tab, remembered)
        : null;
    setTabKey(
      rememberedKey !== null && event.modelKeys.includes(rememberedKey)
        ? rememberedKey
        : (event.modelKeys[0] ?? null),
    );
  };

  const paneProps = {
    onPointerEnter: () => {
      paneHoveredRef.current = true;
      // A row crossed on the way to the pane does not take over the preview.
      if (pendingRef.current?.key) cancel();
    },
    onPointerLeave: () => {
      paneHoveredRef.current = false;
      // A keyboard highlight stays put; a hovered row's preview ends with the hover.
      if (shownFromPointerRef.current) settle(null);
    },
  };

  return { previewKey: highlightKey ?? tabKey, onEvent, paneProps };
}
