export * from './types.ts';
export * from './icons.ts';
export * from './color.ts';
export * from './cover.ts';
export * from './fonts.ts';
export * from './dates.ts';
export * from './calendar.ts';
export * from './search.ts';
export * from './parse.ts';
export * from './links.ts';
export * from './engine.ts';
export * from './snapshot.ts';
export { WorldIndex, normalizeName } from './world-index.ts';
export { appearances, type Appearance } from './appearances.ts';
export { references, type Reference } from './rules/references.ts';
export * from './lifecycle.ts';
export * from './looks.ts';
export * from './details.ts';
export { CUSTOM_FIELD_KINDS, customFields, fieldKey, fieldValueProblem, fieldValueText, parseCustomFields } from './fields.ts';
export * from './entry-icons.ts';
export * from './relation-kinds.ts';
export * from './mentions.ts';
export { applyRename, planRename, turkishEnding, type RenameHit, type RenameResult } from './rename.ts';
export { findAll, findPattern, replaceFound, textAround, type FindOptions, type Found } from './replace.ts';
export * from './story.ts';
export * from './story-pictures.ts';
export * from './extract.ts';
export * from './story-check.ts';
export * from './rules/index.ts';
export { msg, recordMessages, localize, localizeDoc } from './i18n.ts';
export { CORE_TR } from './i18n-tr.ts';

import { checkWorld, sortWarnings } from './engine.ts';
import { analyzeStory } from './story-check.ts';
import { builtinRules } from './rules/index.ts';
import type { Warning, World } from './types.ts';

/** Check a world with the built-in rules, plus the live story warnings when the world has a story. */
export function check(world: World): Warning[] {
  const base = checkWorld(world, builtinRules);
  return world.story?.length ? sortWarnings([...base, ...analyzeStory(world).warnings]) : base;
}
export { AI_PHRASING, aiPhrasesIn, aiPhrasing, aiPhrasingRule, aiPhrasingWarnings, type AiPhrase } from './prose-check.ts';
export { chapterBrief, type BriefTarget } from './story-brief.ts';
export { CHAPTER_STATUS_LABELS, chapterCast, chapterNames, chapterStatus, type CastGap, type CastRow } from './story-plan.ts';
export { bareChapterTitle, chapterTitle, splitManuscript, type ImportedChapter } from './manuscript.ts';
export * from './publish/doc.ts';
export { artBrief, mapPrompt, PICTURE_VIEW, picturePrompt, scenePrompt, withArtStyle, type ArtBrief, type SceneBrief } from './publish/art.ts';
export { bookSite, type BookSite, type SiteLabels, type SitePage } from './publish/html.ts';
export { worldCodex, CODEX_FORMAT_VERSION, type CodexOptions } from './publish/codex.ts';
/** Old names from before the World Bible became the World Codex (0.3.1); kept so existing callers keep working. */
export { worldCodex as worldBible, CODEX_FORMAT_VERSION as BIBLE_FORMAT_VERSION, type CodexOptions as BibleOptions } from './publish/codex.ts';
export { bookChapters, storyBook, writtenChapters, CHRONICLE_APPENDIX, LORE_AND_LEGENDS, SINGLE_CHAPTER, type BookChapter, type BookPage, type BookOptions, type ChapterGrouping } from './publish/book.ts';
export { isMarkdownCopy, toMarkdown } from './publish/markdown.ts';
export { familyTree, TREE_LAYOUT, type FamilyTree, type TreeNode, type TreeEdge } from './views/family-tree.ts';
export { relationWeb, WEB_LAYOUT, type RelationWeb, type WebOptions, type WebNode, type WebEdge } from './views/relation-web.ts';
export { timelineModel, yearLabel, yearTicks, monthTicks, packRows, involvesEntry, type TimelineModel, type TimelineLane, type TimelineLook, type TimelineGroup, type EraBand } from './views/timeline-model.ts';
export { findMap, mapModel, newMapId, pinNumber, pinOn, withPin, withoutPin, type MapModel, type MapPlace } from './views/map-model.ts';
export { inYear, journeyAt, mapTime, type Journey, type JourneyStop, type JourneyWhy, type MapEvent, type MapSpot, type MapTime } from './views/map-time.ts';
