import "~/index.css";
import { EnvironmentId, RunId, ThreadId, TurnItemId } from "@t3tools/contracts/baseSchemas";
import type { OrchestrationV2PendingBackgroundTask } from "@t3tools/contracts/orchestrationV2";
import * as DateTime from "effect/DateTime";
import { expect, it, vi } from "vite-plus/test";
import { mSource } from "gt-react";
import { page } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { backgroundWorkNowItems, runStopNowItem } from "./ThreadActivityBanners";
import { ThreadNow } from "./ThreadNow";

const startedAt = DateTime.makeUnsafe("2026-12-03T10:00:00.000Z");

function work(tasks: ReadonlyArray<OrchestrationV2PendingBackgroundTask>, onStop = vi.fn()) {
  return backgroundWorkNowItems({
    locale: "en",
    environmentId: EnvironmentId.make("test"),
    threadId: ThreadId.make("thread"),
    tasks,
    turnItems: tasks.map((task, index) => ({
      id: TurnItemId.make(task.taskId),
      threadId: ThreadId.make("thread"),
      runId: null,
      nodeId: null,
      providerThreadId: null,
      providerTurnId: null,
      nativeItemRef: null,
      parentItemId: null,
      ordinal: index + 1,
      status: "running" as const,
      title: null,
      startedAt,
      completedAt: null,
      updatedAt: startedAt,
      type: "command_execution" as const,
      input: "bun dev",
      output: "",
    })),
    stopDisabled: false,
    stopping: false,
    onStop: async () => onStop(),
    onOpenThread: () => undefined,
  }).background;
}

const devServer = {
  taskId: "dev-server",
  kind: "command",
  description: "Run the T3 Code dev server (server + web)",
  command: "bun dev",
} as const satisfies OrchestrationV2PendingBackgroundTask;

const orbMode = () =>
  document.querySelector<HTMLElement>("[data-thread-now-line] .activity-orb")?.dataset.orbMode;

it("brings background work to life without doubling its text or controls", async () => {
  const onStop = vi.fn();
  await using screen = await render(
    <ThreadNow attention={null} goal={null} work={work([devServer], onStop)} />,
  );
  const line = document.querySelector<HTMLElement>("[data-thread-now-line]")!;

  // A command left running keeps the work log's wave, and the line's loops pause offscreen.
  expect(orbMode()).toBe("run");
  await vi.waitFor(() =>
    expect(line.style.getPropertyValue("--visible-animation-state")).toBe("running"),
  );

  // The shimmer's copy and the rolling digits stay out of the accessibility tree.
  const copy = line.querySelector(".live-activity-focus")!;
  expect(copy.closest('[aria-hidden="true"]')).not.toBeNull();
  expect(copy.textContent).toBe("Running · Run the T3 Code dev server (server + web)");
  const [spoken, shown] = line.querySelector(".tabular-nums")!.children;
  expect(spoken!.textContent).toMatch(/\d+s$/);
  expect(shown!.getAttribute("aria-hidden")).toBe("true");
  expect(shown!.textContent).toBe(spoken!.textContent);

  // Re-rendering the banner with the same start time keeps the rolling timer DOM mounted.
  await screen.rerender(
    <ThreadNow attention={null} goal={null} work={work([devServer], onStop)} />,
  );
  expect(line.querySelector(".tabular-nums")!.children[1]).toBe(shown);

  await screen.getByRole("button", { name: "Stop", exact: true }).click();
  expect(onStop).toHaveBeenCalledOnce();
  await screen.getByRole("button", { name: "Details", exact: true }).click();
  await expect.element(page.getByRole("region", { name: "Background work" })).toBeVisible();
});

it("dances for what the work is, springing between dances as it changes", async () => {
  await using screen = await render(
    <ThreadNow attention={null} goal={null} work={work([{ ...devServer, awaited: true }])} />,
  );
  expect(orbMode()).toBe("wait");

  await screen.rerender(
    <ThreadNow
      attention={null}
      goal={null}
      work={work([
        {
          taskId: "review",
          kind: "subagent",
          description: "Review refactor diffs",
          childThreadId: ThreadId.make("child"),
        },
      ])}
    />,
  );
  expect(orbMode()).toBe("agent");
  expect(document.querySelectorAll(".activity-orb")).toHaveLength(1);
});

it("leaves the other lines at the end of the timeline still", async () => {
  await using _screen = await render(
    <ThreadNow
      attention={null}
      goal={null}
      work={runStopNowItem({
        threadId: ThreadId.make("thread"),
        stop: {
          state: "stopping",
          runId: RunId.make("run"),
          requestedAt: "2026-12-03T10:00:00.000Z",
          background: true,
        },
        canForceStop: false,
        resolve: mSource,
        locale: "en",
        forceStopping: false,
        onForceStop: () => undefined,
      })}
    />,
  );
  const line = document.querySelector<HTMLElement>("[data-thread-now-line]")!;
  expect(line.dataset.threadNowActivity).toBeUndefined();
  expect(line.querySelector(".activity-orb, .live-activity-focus, .thread-now-glow")).toBeNull();
  expect(line.style.getPropertyValue("--visible-animation-state")).toBe("");
});
