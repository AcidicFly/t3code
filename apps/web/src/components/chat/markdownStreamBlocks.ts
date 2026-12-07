import { githubHeadingSlug } from "./markdownFragments";

// Footnotes, raw HTML, container directives and display math can tie blocks together.
const DOCUMENT_WIDE_LINE_PATTERN = /^ {0,3}(?:<[A-Za-z!?/]|:::|\$\$|\\\[)|\[\^/;
// Link definitions apply document-wide, even inside quotes or list items and with multiline labels.
const REFERENCE_DEFINITION_PATTERN =
  /^[ \t]*(?:(?:>|[-*+](?=[ \t])|\d{1,9}[.)](?=[ \t]))[ \t]*)*\[(?:\\[\s\S]|[^[\]\\])+\]:/m;
// A backtick fence's info string cannot contain a backtick, so "```a``` is inline" is a code span.
const FENCE_PATTERN = /^ {0,3}(`{3,}(?![^`\n]*`)|~{3,})/;
// After a blank line these still continue the previous block: a list item or indented content.
const CONTINUATION_PATTERN = /^(?:[ \t]|(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$))/;
// Claude insight fences render as one callout, so they stay in one block until the closing rule.
const INSIGHT_OPEN_PATTERN = /^( {0,3})(`?)★ Insight[ \t]+─{3,}\2[ \t]*$/u;
const INSIGHT_CLOSE_PATTERN = /^( {0,3})(`?)─{3,}\2[ \t]*$/u;
// An ATX heading, also inside a list item or blockquote; group 1 is its text.
const ATX_HEADING_PATTERN =
  /^(?:[ \t]*(?:>|[-*+](?=[ \t])|\d{1,9}[.)](?=[ \t])))*[ \t]*#{1,6}(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
// Setext headings may span a paragraph and containers, so leave their parsing to the renderer.
const SETEXT_UNDERLINE_PATTERN =
  /^(?:[ \t]*(?:>|[-*+](?=[ \t])|\d{1,9}[.)](?=[ \t])))*[ \t]*(?:=+|-+)[ \t]*$/;

/** Every reference link definition ends with `]:`, so a quick substring check skips the regex on ordinary text. */
export function hasReferenceDefinition(text: string): boolean {
  return text.includes("]:") && REFERENCE_DEFINITION_PATTERN.test(text);
}

function isBlankLine(line: string, start = 0): boolean {
  for (let i = start; i < line.length; i += 1) {
    const ch = line.charCodeAt(i);
    if (ch !== 32 && ch !== 9) return false;
  }
  return true;
}

function matchFenceOpener(line: string): string | undefined {
  let pos = 0;
  while (pos < line.length && pos < 4 && line.charCodeAt(pos) === 32) pos += 1;
  if (pos >= 4 || pos >= line.length) return undefined;
  const ch = line.charCodeAt(pos);
  return ch === 96 || ch === 126 ? FENCE_PATTERN.exec(line)?.[1] : undefined;
}

function hasDocumentWideLineSyntax(line: string): boolean {
  if (line.includes("[^")) return true;
  let pos = 0;
  while (pos < line.length && pos < 4 && line.charCodeAt(pos) === 32) pos += 1;
  if (pos >= 4 || pos >= line.length) return false;
  const ch = line.charCodeAt(pos);
  // Only `<`, `:`, `$`, or `\` can start a document-wide line trigger.
  if (ch !== 60 && ch !== 58 && ch !== 36 && ch !== 92) return false;
  return DOCUMENT_WIDE_LINE_PATTERN.test(line);
}

function isContinuationLine(line: string): boolean {
  if (line.length === 0) return false;
  const ch = line.charCodeAt(0);
  if (ch === 32 || ch === 9) return true;
  if (ch === 45 || ch === 42 || ch === 43 || (ch >= 48 && ch <= 57)) {
    return CONTINUATION_PATTERN.test(line);
  }
  return false;
}

export type MarkdownBlockSplitResult =
  | { readonly blocks: string[] }
  | {
      readonly blocks: null;
      readonly reason: "reference" | "permanent" | "transient";
      /** Prefix length at which a permanent split-stopper was confirmed; appending cannot undo it. */
      readonly permanentUpTo: number | null;
    };

/**
 * Cuts Markdown at blank lines that close every open block, and reports why a split could not be
 * made so streaming replies can skip rescanning once an irrevocable trigger has landed.
 */
export function splitMarkdownBlocksDetailed(text: string): MarkdownBlockSplitResult {
  // Link definitions take precedence over every other stop reason so references above them resolve.
  if (hasReferenceDefinition(text)) {
    return { blocks: null, reason: "reference", permanentUpTo: null };
  }
  // remark-parse strips a leading BOM before recognizing the first heading.
  if (text.startsWith("\ufeff")) {
    return { blocks: null, reason: "permanent", permanentUpTo: 1 };
  }
  const crIndex = text.indexOf("\r");
  if (crIndex !== -1) {
    return { blocks: null, reason: "permanent", permanentUpTo: crIndex + 1 };
  }

  const blocks: string[] = [];
  let blockStart = 0;
  let lineStart = 0;
  let fence: string | null = null;
  let fenceIndent = 0;
  let afterBlankLine = false;
  let insightIndent: string | null = null;
  const headingKeys = new Set<string>();
  const needsWholeHeading = (headingText: string | undefined) => {
    if (headingText === undefined) return false;
    // Inline syntax and path/directive colons need the renderer before their slug is known.
    if (/[`*_~[\]<&\\!$]|:(?!\s|$)/.test(headingText)) return true;
    const key = githubHeadingSlug(headingText);
    if (!key) return false;
    if (headingKeys.has(key)) return true;
    headingKeys.add(key);
    return false;
  };
  const headingNeedsWholeDocument = (line: string, mayUnderline = true) =>
    (mayUnderline &&
      (line.includes("-") || line.includes("=")) &&
      SETEXT_UNDERLINE_PATTERN.test(line)) ||
    (line.includes("#") && needsWholeHeading(ATX_HEADING_PATTERN.exec(line)?.[1]));
  // Only a line right after paragraph text can underline it; elsewhere "---" is a thematic break.
  let afterContentLine = false;
  while (true) {
    const lineEnd = text.indexOf("\n", lineStart);
    const line = lineEnd === -1 ? text.slice(lineStart) : text.slice(lineStart, lineEnd);
    const opener = matchFenceOpener(line);
    const mayUnderline = afterContentLine;
    afterContentLine = false;
    if (fence !== null) {
      // A line left of an indented fence may end the list item holding it, which isn't tracked.
      if (fenceIndent > 0 && /\S/.test(line.slice(0, fenceIndent))) {
        let restStart = lineStart;
        while (true) {
          const restEnd = text.indexOf("\n", restStart);
          const restLine = restEnd === -1 ? text.slice(restStart) : text.slice(restStart, restEnd);
          if (hasDocumentWideLineSyntax(restLine) || headingNeedsWholeDocument(restLine)) {
            return restEnd === -1
              ? { blocks: null, reason: "transient", permanentUpTo: null }
              : { blocks: null, reason: "permanent", permanentUpTo: restEnd + 1 };
          }
          if (restEnd === -1) break;
          restStart = restEnd + 1;
        }
        break;
      }
      if (
        opener &&
        opener[0] === fence[0] &&
        opener.length >= fence.length &&
        isBlankLine(line, line.indexOf(opener) + opener.length)
      ) {
        fence = null;
      }
    } else if (
      insightIndent !== null &&
      line.includes("─") &&
      INSIGHT_CLOSE_PATTERN.exec(line)?.[1] === insightIndent
    ) {
      insightIndent = null;
      afterBlankLine = false;
    } else if (isBlankLine(line)) {
      afterBlankLine = true;
    } else {
      if (hasDocumentWideLineSyntax(line) || headingNeedsWholeDocument(line, mayUnderline)) {
        return lineEnd === -1
          ? { blocks: null, reason: "transient", permanentUpTo: null }
          : { blocks: null, reason: "permanent", permanentUpTo: lineEnd + 1 };
      }
      afterContentLine = opener === undefined;
      if (
        afterBlankLine &&
        insightIndent === null &&
        lineStart > blockStart &&
        !isContinuationLine(line) &&
        // A block starting with a BOM would treat it as the document's leading one.
        !line.startsWith("\ufeff")
      ) {
        blocks.push(text.slice(blockStart, lineStart));
        blockStart = lineStart;
      }
      afterBlankLine = false;
      const insightOpener = line.includes("★") ? INSIGHT_OPEN_PATTERN.exec(line)?.[1] : undefined;
      if (insightIndent === null) insightIndent = insightOpener ?? null;
      // The renderer skips an opener that isn't a quote's first line and may open this one instead.
      else if (insightOpener !== undefined && insightOpener !== insightIndent) {
        return lineEnd === -1
          ? { blocks: null, reason: "transient", permanentUpTo: null }
          : { blocks: null, reason: "permanent", permanentUpTo: lineEnd + 1 };
      }
      fence = opener ?? null;
      if (opener) fenceIndent = line.indexOf(opener);
    }
    if (lineEnd === -1) break;
    lineStart = lineEnd + 1;
  }
  blocks.push(text.slice(blockStart));
  return { blocks };
}

/**
 * Cuts Markdown at blank lines that close every open block, so each piece renders exactly as it
 * would inside the whole text. Returns null when the text uses syntax that spans blocks, such as
 * headings with the same slug, whose ids are numbered across the whole text.
 */
export function splitMarkdownBlocks(text: string): string[] | null {
  return splitMarkdownBlocksDetailed(text).blocks;
}
