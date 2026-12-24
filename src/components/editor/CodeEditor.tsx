import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import {
  HighlightStyle,
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
} from "@codemirror/language";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import { Compartment, EditorState } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import { tags as t } from "@lezer/highlight";
import { useEffect, useRef } from "react";
import { EDITOR_LANGUAGES } from "./languages";
import { tr } from "../../lib/tr";

const highlightStyle = HighlightStyle.define([
  { tag: [t.comment, t.lineComment, t.blockComment], color: "var(--syn-comment)", fontStyle: "italic" },
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.definitionKeyword, t.operatorKeyword], color: "var(--syn-keyword)", fontWeight: "500" },
  { tag: [t.string, t.special(t.string), t.character], color: "var(--syn-string)" },
  { tag: [t.number, t.integer, t.float, t.unit], color: "var(--syn-number)" },
  { tag: [t.bool, t.null, t.atom, t.constant(t.name)], color: "var(--syn-constant)" },
  { tag: [t.propertyName, t.attributeName, t.definition(t.propertyName)], color: "var(--syn-property)" },
  { tag: [t.function(t.variableName), t.function(t.propertyName), t.standard(t.name), t.macroName], color: "var(--syn-function)" },
  { tag: [t.typeName, t.className, t.namespace, t.tagName, t.heading], color: "var(--syn-type)" },
  { tag: [t.special(t.variableName), t.definition(t.variableName), t.labelName, t.link, t.url], color: "var(--syn-variable)" },
  { tag: [t.meta, t.processingInstruction, t.regexp, t.escape], color: "var(--syn-meta)" },
  { tag: [t.operator, t.punctuation, t.separator, t.bracket], color: "var(--syn-punct)" },
  { tag: t.heading, fontWeight: "600" },
  { tag: t.strong, fontWeight: "600" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.invalid, color: "var(--status-err)", fontWeight: "500" },
]);

const editorTheme = EditorView.theme({
  "&": { height: "100%", fontSize: "13px", color: "var(--ink-primary)", backgroundColor: "var(--bg-card)" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: '"IBM Plex Mono", ui-monospace, monospace', lineHeight: "1.6" },
  ".cm-content": { padding: "10px 0", caretColor: "var(--accent)" },
  ".cm-line": { padding: "0 14px 0 8px" },
  ".cm-cursor": { borderLeftColor: "var(--accent)", borderLeftWidth: "2px" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "var(--syn-selection)",
  },
  ".cm-gutters": {
    backgroundColor: "var(--bg-surface)",
    color: "var(--ink-muted)",
    borderRight: "1px solid var(--border-hairline)",
    fontVariantNumeric: "tabular-nums",
  },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 6px 0 14px" },
  ".cm-foldGutter .cm-gutterElement": { padding: "0 6px 0 2px", cursor: "pointer" },
  ".cm-activeLine": { backgroundColor: "var(--syn-active-line)" },
  ".cm-activeLineGutter": { backgroundColor: "var(--syn-active-line)", color: "var(--ink-primary)" },
  ".cm-matchingBracket, &.cm-focused .cm-matchingBracket": {
    backgroundColor: "transparent",
    outline: "1px solid var(--accent)",
  },
  ".cm-selectionMatch": { backgroundColor: "var(--status-warn-soft)" },
  ".cm-searchMatch": { backgroundColor: "var(--status-warn-soft)", outline: "1px solid var(--status-warn)" },
  ".cm-searchMatch-selected": { backgroundColor: "var(--accent-soft)", outline: "1px solid var(--accent)" },
  ".cm-foldPlaceholder": {
    backgroundColor: "var(--bg-hover)",
    border: "1px solid var(--border-hairline)",
    borderRadius: "2px",
    color: "var(--ink-secondary)",
  },
  ".cm-panels": { backgroundColor: "var(--bg-surface)", color: "var(--ink-primary)" },
  ".cm-panels-top": { borderBottom: "1px solid var(--border-hairline)" },
  ".cm-panel.cm-search": { padding: "8px 28px 8px 12px", fontFamily: '"IBM Plex Sans", sans-serif' },
  ".cm-panel.cm-search label": { fontSize: "12px", marginRight: "8px" },
  ".cm-panel.cm-search input[type=checkbox]": { accentColor: "var(--accent)", marginRight: "4px" },
  ".cm-textfield": {
    backgroundColor: "var(--bg-card)",
    border: "1px solid var(--border-hairline)",
    borderRadius: "2px",
    padding: "4px 8px",
    fontSize: "12px",
  },
  ".cm-button": {
    backgroundColor: "var(--bg-card)",
    backgroundImage: "none",
    border: "1px solid var(--border-hairline)",
    borderRadius: "2px",
    padding: "4px 9px",
    fontSize: "12px",
    cursor: "pointer",
  },
  ".cm-button:hover": { borderColor: "var(--border-hard)" },
  ".cm-panel.cm-search [name=close]": { fontSize: "18px", cursor: "pointer", color: "var(--ink-secondary)" },
});

/** Arama kutusunun CodeMirror'dan gelen İngilizce metinleri. */
const SEARCH_PHRASES: Record<string, string> = {
  get Find() { return tr("Bul"); },
  get Replace() { return tr("Değiştir"); },
  get next() { return tr("sonraki"); },
  get previous() { return tr("önceki"); },
  get all() { return tr("tümü"); },
  get "match case"() { return tr("büyük/küçük harf"); },
  get "by word"() { return tr("tam kelime"); },
  get regexp() { return tr("düzenli ifade"); },
  get replace() { return tr("değiştir"); },
  get "replace all"() { return tr("tümünü değiştir"); },
  get close() { return tr("kapat"); },
};

/**
 * Dosyanın satır sonunu korur: CRLF dosya CRLF kaydedilir. Karışık dosyada "\r" satırın
 * parçası sayılır, böylece kaydetme dokunulmamış satırları değiştirmez.
 */
export function detectLineSeparator(content: string): "\r\n" | "\n" {
  return /\r\n/.test(content) && !/(^|[^\r])\n/.test(content) ? "\r\n" : "\n";
}

export interface CursorInfo {
  line: number;
  column: number;
  lines: number;
}

export interface CodeEditorProps {
  /** Değişince editör geçmişiyle birlikte baştan kurulur (yeni dosya). */
  documentKey: string;
  value: string;
  languageId: string;
  wrap: boolean;
  ariaLabel: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onCursor: (info: CursorInfo) => void;
}

export function CodeEditor({
  documentKey,
  value,
  languageId,
  wrap,
  ariaLabel,
  onChange,
  onSave,
  onCursor,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const languageSlot = useRef(new Compartment());
  const wrapSlot = useRef(new Compartment());
  /** Editörün son bildirdiği metin; dışarıdan gelen değişikliği ayırt eder. */
  const emittedRef = useRef(value);
  const callbacks = useRef({ onChange, onSave, onCursor });
  callbacks.current = { onChange, onSave, onCursor };
  const initial = useRef({ value, wrap, ariaLabel });
  initial.current = { value, wrap, ariaLabel };

  useEffect(() => {
    if (!hostRef.current) return;
    const separator = detectLineSeparator(initial.current.value);
    emittedRef.current = initial.current.value;

    const reportCursor = (state: EditorState) => {
      const head = state.selection.main.head;
      const line = state.doc.lineAt(head);
      callbacks.current.onCursor({
        line: line.number,
        column: head - line.from + 1,
        lines: state.doc.lines,
      });
    };

    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: initial.current.value,
        extensions: [
          EditorState.lineSeparator.of(separator),
          EditorView.clipboardInputFilter.of((text) =>
            text.replace(/\r\n?|\n/g, separator)
          ),
          EditorState.phrases.of(SEARCH_PHRASES),
          lineNumbers(),
          foldGutter(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          highlightSpecialChars(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          highlightSelectionMatches(),
          search({ top: true }),
          syntaxHighlighting(highlightStyle),
          editorTheme,
          EditorView.contentAttributes.of({
            "aria-label": initial.current.ariaLabel,
            spellcheck: "false",
          }),
          keymap.of([
            {
              key: "Mod-s",
              preventDefault: true,
              run: () => {
                callbacks.current.onSave();
                return true;
              },
            },
            ...searchKeymap,
            ...historyKeymap,
            ...foldKeymap,
            ...defaultKeymap,
            indentWithTab,
          ]),
          languageSlot.current.of([]),
          wrapSlot.current.of(initial.current.wrap ? EditorView.lineWrapping : []),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              const next = update.state.sliceDoc();
              emittedRef.current = next;
              callbacks.current.onChange(next);
            }
            if (update.docChanged || update.selectionSet) reportCursor(update.state);
          }),
        ],
      }),
    });
    viewRef.current = view;
    reportCursor(view.state);
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [documentKey]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || value === emittedRef.current) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
  }, [value]);

  useEffect(() => {
    let cancelled = false;
    const language = EDITOR_LANGUAGES.find((item) => item.id === languageId);
    void (language?.load() ?? Promise.resolve([])).then((extension) => {
      if (!cancelled) {
        viewRef.current?.dispatch({
          effects: languageSlot.current.reconfigure(extension),
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [languageId, documentKey]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: wrapSlot.current.reconfigure(wrap ? EditorView.lineWrapping : []),
    });
  }, [wrap]);

  return <div ref={hostRef} className="h-full min-h-0 overflow-hidden" />;
}
