import type { ProviderOptionSelection } from "@t3tools/contracts/model";
import { ProviderDriverKind, ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import type { ServerProviderModel } from "@t3tools/contracts/server";
import { createModelCapabilities } from "@t3tools/shared/model";
import { StrictMode, useState } from "react";
import { createPortal } from "react-dom";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { act, render } from "../../../test/render";
import { OwnerWindowContext } from "../../lib/ownerWindow";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { PortalContainerContext } from "../ui/portal-container";
import { ComposerEffortColumn, describeComposerEffort } from "./ComposerModelEffort";
import { EffortSlider } from "./EffortSlider";
import { modelPickerModelKey } from "./modelPickerKeys";
import { DockedPickerContext, type DockedPickerModel } from "./ProviderModelPicker";
import type { TraitsSelectionInput } from "./TraitsPicker";

// Shaped like Devin over ACP: its session mode comes first, and its reasoning id is its own.
const models: ReadonlyArray<ServerProviderModel> = [
  {
    slug: "fusion",
    name: "Fusion (Claude Opus 5.5 Medium + SWE-2 High)",
    isCustom: false,
    capabilities: createModelCapabilities({
      optionDescriptors: [
        {
          id: "mode",
          label: "Session Mode",
          type: "select",
          currentValue: "bypass",
          options: [
            { id: "code", label: "Code" },
            { id: "plan", label: "Plan" },
            { id: "bypass", label: "Bypass Permissions" },
          ],
        },
        {
          id: "thought_level",
          label: "Thinking",
          type: "select",
          role: "reasoning",
          currentValue: "medium",
          options: [
            { id: "low", label: "Low" },
            { id: "medium", label: "Medium" },
            { id: "high", label: "High" },
          ],
        },
        {
          id: "speed",
          label: "Speed",
          type: "select",
          currentValue: "standard",
          options: [
            { id: "standard", label: "Standard" },
            { id: "fast", label: "Fast" },
          ],
        },
        { id: "auto_approve", label: "Auto-approve tools", type: "boolean", currentValue: false },
      ],
    }),
  },
];

function traitsInput(
  modelOptions: ReadonlyArray<ProviderOptionSelection>,
  onModelOptionsChange: (next: ReadonlyArray<ProviderOptionSelection> | undefined) => void,
): TraitsSelectionInput {
  return {
    provider: ProviderDriverKind.make("acpRegistry"),
    instanceId: ProviderInstanceId.make("devin"),
    models,
    model: "fusion",
    modelOptions,
    onModelOptionsChange,
  };
}

function Column() {
  const [options, setOptions] = useState<ReadonlyArray<ProviderOptionSelection>>([]);
  const traits = traitsInput(options, (next) => setOptions(next ?? []));
  return (
    <>
      <div data-model-picker-effort>
        <ComposerEffortColumn traits={traits} />
      </div>
      <p role="status">{describeComposerEffort(traits, "bars", "sm").suffix}</p>
    </>
  );
}

it("draws an agent's reasoning as bars and keeps its mode out of the levels", async () => {
  await using screen = await render(<Column />, { router: false }); // no routes involved
  const status = screen.getByRole("status");
  expect(status.element().querySelector("[data-composer-effort-glyph]")).not.toBeNull();
  await expect.element(status).toHaveTextContent("");

  const levels = screen.getByRole("radiogroup", { name: "Thinking" });
  await expect.element(levels.getByRole("radio")).toHaveLength(3);
  await expect.element(screen.getByRole("radio", { name: "Plan" })).not.toBeInTheDocument();

  // Up and Down walk from the levels through the option rows without opening their menus.
  await userEvent.tab();
  await expect.element(screen.getByRole("radio", { name: "Medium" })).toHaveFocus();
  await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
  const speed = screen.getByRole("button", { name: "Speed: Standard" });
  await expect.element(speed).toHaveFocus();
  await expect.element(page.getByRole("menuitemradio")).not.toBeInTheDocument();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(page.getByRole("menuitemradio", { name: "Standard" })).toHaveFocus();
  await userEvent.keyboard("{ArrowLeft}");
  await expect.element(page.getByRole("menuitemradio")).not.toBeInTheDocument();
  await expect.element(speed).toHaveFocus();

  await userEvent.click(screen.getByText("Auto-approve tools"));
  await expect
    .element(screen.getByRole("switch", { name: "Auto-approve tools" }))
    .toHaveAttribute("aria-checked", "true");

  await userEvent.click(screen.getByRole("button", { name: "Session Mode: Bypass Permissions" }));
  await userEvent.click(page.getByRole("menuitemradio", { name: "Plan" }));
  await expect
    .element(screen.getByRole("button", { name: "Session Mode: Plan" }))
    .toBeInTheDocument();
  await expect.element(page.getByRole("menuitemradio")).not.toBeInTheDocument();
});
it("steps the effort slider with Left and Right, and picks a level by its dot", async () => {
  await using screen = await render(<Column />, { router: false }); // no routes involved
  await userEvent.tab();
  await expect.element(screen.getByRole("radio", { name: "Medium" })).toHaveFocus();
  await userEvent.keyboard("{ArrowRight}");
  await expect.element(screen.getByRole("radio", { name: "High" })).toHaveFocus();
  await expect
    .element(screen.getByRole("radio", { name: "High" }))
    .toHaveAttribute("aria-checked", "true");
  // The last level holds; Left steps back down.
  await userEvent.keyboard("{ArrowRight}{ArrowLeft}");
  await expect
    .element(screen.getByRole("radio", { name: "Medium" }))
    .toHaveAttribute("aria-checked", "true");

  await userEvent.click(screen.getByRole("radio", { name: "Low" }));
  await expect
    .element(screen.getByRole("radio", { name: "Low" }))
    .toHaveAttribute("aria-checked", "true");
  await expect.element(screen.getByRole("radio", { name: "Low" })).toHaveFocus();
});

const pickerInstanceId = ProviderInstanceId.make("codex");

function reasoningModel(
  slug: string,
  name: string,
  levels: ReadonlyArray<{ id: string; label: string; isDefault?: true }>,
): ServerProviderModel {
  return {
    slug,
    name,
    isCustom: false,
    capabilities: createModelCapabilities({
      optionDescriptors: [
        {
          id: "reasoningEffort",
          label: "Reasoning",
          type: "select",
          role: "reasoning",
          options: levels,
        },
      ],
    }),
  };
}

const pickerModels = [
  reasoningModel("alpha", "Alpha", [
    { id: "low", label: "Low", isDefault: true },
    { id: "high", label: "High" },
  ]),
  reasoningModel("beta", "Beta", [
    { id: "low", label: "Low" },
    { id: "high", label: "High", isDefault: true },
    { id: "max", label: "Max" },
  ]),
];
const [pickerEntry] = deriveProviderInstanceEntries([
  {
    instanceId: pickerInstanceId,
    driver: ProviderDriverKind.make("codex"),
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models: pickerModels,
    slashCommands: [],
    skills: [],
  },
]);

function pickerModel(slug: string, name: string): DockedPickerModel {
  return {
    key: modelPickerModelKey(pickerInstanceId, slug),
    instanceId: pickerInstanceId,
    slug,
    label: name,
    entry: pickerEntry!,
    option: { slug, name },
  };
}

/** The column as the docked picker hosts it, previewing Beta while Alpha is selected. */
function PreviewingColumn(props: { pickable: boolean; onOptionsWrite?: (model: string) => void }) {
  const [model, setModel] = useState("alpha");
  const [options, setOptions] = useState<
    Readonly<Record<string, ReadonlyArray<ProviderOptionSelection>>>
  >({});
  const traits: TraitsSelectionInput = {
    provider: pickerEntry!.driverKind,
    instanceId: pickerInstanceId,
    models: pickerModels,
    model,
    modelOptions: options[model] ?? [],
    onModelOptionsChange: (next) => {
      props.onOptionsWrite?.(model);
      setOptions((current) => ({ ...current, [model]: next ?? [] }));
    },
  };
  const selected = pickerModel(model, model === "beta" ? "Beta" : "Alpha");
  const preview = model === "beta" ? null : pickerModel("beta", "Beta");
  const level = options[model]?.find((option) => option.id === "reasoningEffort")?.value;
  return (
    <DockedPickerContext
      value={{
        modelLabel: selected.label,
        environmentId: null,
        providers: [],
        shown: preview ?? selected,
        preview,
        selectPreview:
          preview && props.pickable
            ? () => {
                setModel("beta");
                return "beta";
              }
            : null,
      }}
    >
      {/* The docked pane's width: the slider picks by where the pointer lands on its track. */}
      <div data-model-picker-effort className="flex w-48 flex-col">
        <ComposerEffortColumn traits={traits} />
      </div>
      <p role="status">{`${model}: ${String(level ?? "default")}`}</p>
    </DockedPickerContext>
  );
}

it("shows a previewed model's levels and picks the model at the level chosen", async () => {
  await using screen = await render(<PreviewingColumn pickable />, { router: false }); // no routes involved
  // Beta's three levels, at its own default, while Alpha stays selected.
  await expect
    .element(screen.getByRole("radiogroup", { name: "Reasoning" }).getByRole("radio"))
    .toHaveLength(3);
  await expect
    .element(screen.getByRole("radio", { name: "High" }))
    .toHaveAttribute("aria-checked", "true");
  await expect.element(screen.getByText("Beta", { exact: true })).toBeInTheDocument();
  await expect.element(screen.getByRole("status")).toHaveTextContent("alpha: default");

  await userEvent.click(screen.getByRole("radio", { name: "Max" }));
  await expect.element(screen.getByRole("status")).toHaveTextContent("beta: max");
  await expect
    .element(screen.getByRole("radio", { name: "Max" }))
    .toHaveAttribute("aria-checked", "true");
});

it("keeps a preview it cannot pick from changing anything", async () => {
  await using screen = await render(<PreviewingColumn pickable={false} />, { router: false }); // no routes involved
  await expect.element(screen.getByRole("radio", { name: "Max" })).toBeDisabled();
  await expect.element(screen.getByRole("status")).toHaveTextContent("alpha: default");
});

it("writes a previewed effort change only once under StrictMode", async () => {
  const onOptionsWrite = vi.fn();
  await using screen = await render(
    <StrictMode>
      <PreviewingColumn pickable onOptionsWrite={onOptionsWrite} />
    </StrictMode>,
    { router: false }, // no routes involved
  );
  await userEvent.click(screen.getByRole("radio", { name: "Max" }));
  await expect.element(screen.getByRole("status")).toHaveTextContent("beta: max");
  expect(onOptionsWrite).toHaveBeenCalledTimes(1);
});

it("remeasures EffortSlider on release when the track moves mid-drag", async () => {
  const onPick = vi.fn();
  const slider = (offsetPx: number) => (
    <div style={{ marginLeft: `${offsetPx}px`, width: "208px" }}>
      <EffortSlider
        label="Reasoning"
        stops={[
          { id: "low", label: "Low" },
          { id: "medium", label: "Medium" },
          { id: "high", label: "High" },
        ]}
        value="low"
        accent={null}
        onPick={onPick}
      />
    </div>
  );
  await using screen = await render(slider(0), { router: false }); // no routes involved
  const track = screen.getByRole("radiogroup", { name: "Reasoning" }).element();
  const initial = track.getBoundingClientRect();
  track.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      button: 0,
      pointerId: 1,
      clientX: initial.left + initial.height / 2,
      clientY: initial.top + initial.height / 2,
    }),
  );
  await screen.rerender(slider(90));
  const moved = track.getBoundingClientRect();
  track.dispatchEvent(
    new PointerEvent("pointerup", {
      bubbles: true,
      button: 0,
      pointerId: 1,
      clientX: moved.left + moved.width / 2,
      clientY: moved.top + moved.height / 2,
    }),
  );
  expect(onPick).toHaveBeenCalledTimes(1);
  expect(onPick).toHaveBeenCalledWith("medium");
});

it("moves between effort and option rows with arrow keys in a thread pop-out", async () => {
  const popoutWindow = window.open("about:blank", "", "popup,width=480,height=320");
  if (popoutWindow === null) throw new Error("expected pop-out window to open");
  using _popout = { [Symbol.dispose]: () => popoutWindow.close() };
  await using _screen = await render(
    createPortal(
      <OwnerWindowContext value={popoutWindow}>
        <PortalContainerContext value={popoutWindow.document.body}>
          <Column />
        </PortalContainerContext>
      </OwnerWindowContext>,
      popoutWindow.document.body,
    ),
    { router: false },
  );

  const medium = popoutWindow.document.querySelector<HTMLButtonElement>(
    '[role="radio"][aria-checked="true"]',
  );
  if (medium === null) throw new Error("expected checked Medium radio");
  medium.focus();
  expect(popoutWindow.document.activeElement).toBe(medium);

  const focusedName = () => {
    const focused = popoutWindow.document.activeElement;
    return focused?.getAttribute("aria-label") ?? focused?.textContent;
  };
  const press = (key: string) =>
    act(async () => {
      const PopoutKeyboardEvent = (popoutWindow as typeof window).KeyboardEvent;
      popoutWindow.document.activeElement?.dispatchEvent(
        new PopoutKeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
      );
    });

  await press("ArrowDown");
  expect(focusedName()).toContain("High");

  await press("ArrowDown");
  expect(focusedName()).toContain("Session Mode");

  await press("ArrowUp");
  expect(focusedName()).toContain("High");
});
