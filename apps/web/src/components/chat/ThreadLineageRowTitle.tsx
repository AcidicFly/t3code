import { cn } from "../../lib/utils";
import { textDirection } from "~/textDirection";
import { observeVisibleAnimation } from "../../lib/visibleAnimation";
import { ActivityShimmerOverlay } from "./TimelineRowParts";

// A workflow member's title takes its row's type; other lineage rows set their own.
const TITLE_TYPE_CLASS = {
  row: "text-left text-sm font-medium leading-4",
  member: "",
} as const;

// Like the timeline's live rows, a running title rests a shade dimmer so the sweep reads across it;
// without motion there is no sweep, so it keeps its usual colour.
const TITLE_COLOR_CLASS = {
  row: { calm: "text-foreground/85", live: "text-foreground/70 motion-reduce:text-foreground/85" },
  member: { calm: "", live: "text-foreground/70 motion-reduce:text-inherit" },
} as const;

/** A progress note as one quiet line: providers send it with newlines and runs of spaces. */
export function lineageActivityLine(
  progress: string | null | undefined,
  title: string,
): string | null {
  const line = progress?.replace(/\s+/gu, " ").trim();
  return line && line !== title ? line : null;
}

/**
 * A lineage row's title. While its agent runs, a shimmer sweeps across it, as on the timeline's
 * live rows, and its latest progress note sits beneath. Calm rows render the plain title.
 */
export function ThreadLineageRowTitle({
  title,
  live,
  activity = null,
  variant = "row",
  observeVisibility = true,
}: {
  title: string;
  live: boolean;
  /** The agent's latest progress, from `lineageActivityLine`; shown only while it runs. */
  activity?: string | null;
  variant?: "row" | "member";
  /** False when an ancestor row already observes visibility and provides `--visible-animation-state`. */
  observeVisibility?: boolean;
}) {
  const titleElement = (
    <span
      dir={textDirection(title)}
      className={cn(
        "block truncate text-left",
        TITLE_TYPE_CLASS[variant],
        TITLE_COLOR_CLASS[variant][live ? "live" : "calm"],
      )}
    >
      {title}
    </span>
  );
  return (
    <span className="min-w-0 flex-1">
      {live ? (
        <span
          ref={observeVisibility ? observeVisibleAnimation : undefined}
          className="relative block overflow-hidden"
        >
          {titleElement}
          {/* The shimmer's copy is drawn from an attribute, so the title isn't in the DOM twice. */}
          <ActivityShimmerOverlay
            className={cn("lineage-shimmer-text truncate", TITLE_TYPE_CLASS[variant])}
          >
            <span dir={textDirection(title)} data-shimmer-text={title} />
          </ActivityShimmerOverlay>
        </span>
      ) : (
        titleElement
      )}
      {live && activity ? (
        <span className="mt-0.5 block truncate text-left text-2xs font-normal leading-4 text-muted-foreground">
          {activity}
        </span>
      ) : null}
    </span>
  );
}
