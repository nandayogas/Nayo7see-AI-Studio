import { useEffect, useRef, useState } from 'react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import { languageOf } from '../lib/types';

self.MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    if (label === 'json') return new jsonWorker();
    if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker();
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker();
    if (label === 'typescript' || label === 'javascript') return new tsWorker();
    return new editorWorker();
  },
};

export interface EditorActions {
  undo: () => void;
  redo: () => void;
  format: () => void;
  findReplace: () => void;
  copyAll: () => Promise<void>;
}

interface Props {
  fileKey: string;
  path: string;
  content: string;
  revision: number;
  fontSize: number;
  onChange: (content: string) => void;
  onCursor: (line: number, column: number) => void;
  onReady: (actions: EditorActions) => void;
}

/**
 * Monaco instance bound to one file. External content (new revision from MCP
 * realtime, restore, import) replaces the model only when the buffer is clean;
 * a dirty buffer is never silently overwritten — App surfaces the conflict.
 */
/** True saat viewport sempit (HP). Font editor <16px memicu auto-zoom
 *  browser mobile begitu editor disentuh/fokus, jadi di mobile font
 *  efektif dipaksa minimal 16px; setting user tetap dihormati di desktop. */
function useIsMobileViewport(): boolean {
  const [mobile, setMobile] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChangeMq = (e: MediaQueryListEvent) => setMobile(e.matches);
    setMobile(mq.matches);
    mq.addEventListener('change', onChangeMq);
    return () => mq.removeEventListener('change', onChangeMq);
  }, []);
  return mobile;
}

export default function CodeEditor({ fileKey, path, content, revision, fontSize, onChange, onCursor, onReady }: Props) {
  const isMobile = useIsMobileViewport();
  const effectiveFontSize = isMobile ? Math.max(fontSize, 16) : fontSize;
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const stateRef = useRef({ content, revision, dirty: false });
  const callbacksRef = useRef({ onChange, onCursor, onReady });
  callbacksRef.current = { onChange, onCursor, onReady };

  useEffect(() => {
    if (!hostRef.current) return;
    const editor = monaco.editor.create(hostRef.current, {
      value: stateRef.current.content,
      language: languageOf(path),
      theme: 'vs-dark',
      fontFamily: "'JetBrains Mono', monospace",
      fontSize: effectiveFontSize,
      minimap: { enabled: false },
      automaticLayout: true,
      scrollBeyondLastLine: false,
      wordWrap: 'on',
      padding: { top: 14, bottom: 14 },
      renderLineHighlight: 'gutter',
    });
    editorRef.current = editor;
    const changeSub = editor.onDidChangeModelContent(() => {
      const value = editor.getValue();
      stateRef.current.dirty = value !== stateRef.current.content;
      callbacksRef.current.onChange(value);
    });
    const cursorSub = editor.onDidChangeCursorPosition((e) => {
      callbacksRef.current.onCursor(e.position.lineNumber, e.position.column);
    });
    callbacksRef.current.onReady({
      undo: () => { editor.focus(); editor.trigger('toolbar', 'undo', null); },
      redo: () => { editor.focus(); editor.trigger('toolbar', 'redo', null); },
      format: () => { void editor.getAction('editor.action.formatDocument')?.run(); },
      findReplace: () => { editor.focus(); void editor.getAction('editor.action.startFindReplaceAction')?.run(); },
      copyAll: async () => { await navigator.clipboard.writeText(editor.getValue()); },
    });
    return () => {
      changeSub.dispose();
      cursorSub.dispose();
      editor.dispose();
      editorRef.current = null;
    };
    // One editor instance per fileKey; path/fontSize changes handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileKey]);

  useEffect(() => {
    editorRef.current?.updateOptions({ fontSize: effectiveFontSize });
  }, [effectiveFontSize]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (revision !== stateRef.current.revision) {
      // New saved revision arrived. If buffer matches old saved content it is
      // clean and safe to replace; dirty buffers keep local edits (App shows
      // the conflict banner and lets the user choose).
      if (!stateRef.current.dirty && editor.getValue() !== content) {
        editor.setValue(content);
      }
      stateRef.current = { content, revision, dirty: editor.getValue() !== content };
    }
  }, [content, revision]);

  return <div ref={hostRef} className="editor-host h-full w-full" aria-label={`Editor ${path}`} />;
}
