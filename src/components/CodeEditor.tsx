import { useEffect, useRef } from 'react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';
import cssWorker from 'monaco-editor/esm/vs/language/css/css.worker?worker';
import htmlWorker from 'monaco-editor/esm/vs/language/html/html.worker?worker';
import tsWorker from 'monaco-editor/esm/vs/language/typescript/ts.worker?worker';
import { languageOf } from '../lib/types';
import { typingFrames, TYPING_FRAME_MS } from '../lib/typing';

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

export interface AiTypingRequest {
  id: number;
  path: string;
  from: string;
  to: string;
}

interface Props {
  fileKey: string;
  path: string;
  content: string;
  revision: number;
  fontSize: number;
  /** Perubahan masuk dari AI/MCP yang ditampilkan seperti diketik. */
  aiTyping?: AiTypingRequest | null;
  onAiTypingDone?: (id: number) => void;
  onChange: (content: string) => void;
  onCursor: (line: number, column: number) => void;
  onReady: (actions: EditorActions) => void;
}

/**
 * Monaco instance bound to one file. External content (new revision from MCP
 * realtime, restore, import) replaces the model only when the buffer is clean;
 * a dirty buffer is never silently overwritten — App surfaces the conflict.
 */
export default function CodeEditor({ fileKey, path, content, revision, fontSize, aiTyping, onAiTypingDone, onChange, onCursor, onReady }: Props) {
  // Font baris kode VISUAL selalu ukuran pilihan user (minimum 16px), juga
  // di Chrome Android mode desktop. Anti auto-zoom fokus ditangani terpisah:
  // textarea tersembunyi Monaco berfont besar via CSS --focus-font
  // (lihat src/lib/zoom.ts), jadi tampilan
  // editor tidak ikut membesar.
  const effectiveFontSize = Math.max(fontSize, 16);
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const stateRef = useRef({ content, revision, dirty: false });
  const callbacksRef = useRef({ onChange, onCursor, onReady, onAiTypingDone });
  callbacksRef.current = { onChange, onCursor, onReady, onAiTypingDone };
  const suppressChangeRef = useRef(false);
  const aiTypingRef = useRef(aiTyping);
  aiTypingRef.current = aiTyping;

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
      mouseWheelZoom: false,
      scrollBeyondLastLine: false,
      wordWrap: 'on',
      padding: { top: 14, bottom: 14 },
      renderLineHighlight: 'gutter',
    });
    editorRef.current = editor;
    const changeSub = editor.onDidChangeModelContent(() => {
      if (suppressChangeRef.current) return; // frame animasi AI, bukan ketikan user
      const value = editor.getValue();
      stateRef.current.dirty = value !== stateRef.current.content;
      callbacksRef.current.onChange(value);
    });
    const cursorSub = editor.onDidChangeCursorPosition((e) => {
      callbacksRef.current.onCursor(e.position.lineNumber, e.position.column);
    });
    // Keyboard virtual HP: viewport visual menyusut. Tandai di <html> agar
    // CSS menyusutkan kotak editor + status bar tetap di atas keyboard,
    // lalu pastikan baris kursor terlihat. Tanpa lompatan layout lain.
    const vv = window.visualViewport;
    // Baseline tinggi tanpa keyboard; layout viewport ikut menyusut di
    // sebagian browser (interactive-widget), jadi bandingkan ke baseline,
    // bukan innerHeight saat ini. Rotasi (lebar berubah) mereset baseline.
    let baseHeight = window.innerHeight;
    let baseWidth = window.innerWidth;
    const syncKeyboard = () => {
      if (!vv) return;
      if (Math.abs(window.innerWidth - baseWidth) > 40) {
        baseWidth = window.innerWidth;
        baseHeight = window.innerHeight;
      }
      baseHeight = Math.max(baseHeight, window.innerHeight);
      const rootEl = document.documentElement;
      rootEl.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
      const keyboardOpen = vv.height < baseHeight * 0.82;
      rootEl.classList.toggle('keyboard-open', keyboardOpen);
      if (keyboardOpen && editor.hasTextFocus()) {
        const pos = editor.getPosition();
        if (pos) editor.revealPositionInCenterIfOutsideViewport(pos);
        hostRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    };
    vv?.addEventListener('resize', syncKeyboard);
    const focusSub = editor.onDidFocusEditorText(() => {
      window.setTimeout(syncKeyboard, 320);
    });
    const blurSub = editor.onDidBlurEditorText(() => {
      window.setTimeout(() => {
        if (!editor.hasTextFocus()) document.documentElement.classList.remove('keyboard-open');
      }, 120);
    });
    callbacksRef.current.onReady({
      undo: () => { editor.focus(); editor.trigger('toolbar', 'undo', null); },
      redo: () => { editor.focus(); editor.trigger('toolbar', 'redo', null); },
      format: () => { void editor.getAction('editor.action.formatDocument')?.run(); },
      findReplace: () => { editor.focus(); void editor.getAction('editor.action.startFindReplaceAction')?.run(); },
      copyAll: async () => { await navigator.clipboard.writeText(editor.getValue()); },
    });
    return () => {
      vv?.removeEventListener('resize', syncKeyboard);
      document.documentElement.classList.remove('keyboard-open');
      changeSub.dispose();
      cursorSub.dispose();
      focusSub.dispose();
      blurSub.dispose();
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
      const animating = aiTypingRef.current?.path === path;
      if (!animating && !stateRef.current.dirty && editor.getValue() !== content) {
        editor.setValue(content);
      }
      stateRef.current = { content, revision, dirty: editor.getValue() !== content };
    }
  }, [content, revision, path]);

  // Animasi AI mengetik: isi baru dari MCP muncul bertahap dengan kursor
  // bergerak + auto-scroll. Klik/ketik user melewati animasi ke hasil akhir.
  useEffect(() => {
    const editor = editorRef.current;
    if (!editor || !aiTyping || aiTyping.path !== path) return;
    const model = editor.getModel();
    if (!model) return;
    // Editor yang baru mount (file baru/tab baru) mulai dari isi akhir;
    // kembalikan dulu ke isi awal agar animasi ketiknya terlihat.
    const startContent = editor.getValue() === aiTyping.to && aiTyping.from !== aiTyping.to
      ? aiTyping.from : editor.getValue();
    const frames = typingFrames(startContent, aiTyping.to);
    let index = 0;
    let finished = false;
    const applyFrame = (frame: { content: string; cursorOffset: number }) => {
      suppressChangeRef.current = true;
      model.applyEdits([{
        range: model.getFullModelRange(), text: frame.content, forceMoveMarkers: true,
      }]);
      suppressChangeRef.current = false;
      const position = model.getPositionAt(Math.min(frame.cursorOffset, frame.content.length));
      editor.setPosition(position);
      editor.revealPositionInCenterIfOutsideViewport(position);
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      window.clearInterval(timer);
      if (editor.getValue() !== aiTyping.to) {
        applyFrame({ content: aiTyping.to, cursorOffset: aiTyping.to.length });
      }
      stateRef.current = { ...stateRef.current, content: aiTyping.to, dirty: false };
      callbacksRef.current.onAiTypingDone?.(aiTyping.id);
    };
    if (editor.getValue() !== startContent) {
      applyFrame({ content: startContent, cursorOffset: 0 });
    }
    const timer = window.setInterval(() => {
      if (index >= frames.length) { finish(); return; }
      applyFrame(frames[index]);
      index += 1;
      if (index >= frames.length) finish();
    }, TYPING_FRAME_MS);
    const host = hostRef.current;
    const skip = () => finish();
    host?.addEventListener('mousedown', skip, true);
    host?.addEventListener('keydown', skip, true);
    host?.addEventListener('touchstart', skip, true);
    return () => {
      window.clearInterval(timer);
      host?.removeEventListener('mousedown', skip, true);
      host?.removeEventListener('keydown', skip, true);
      host?.removeEventListener('touchstart', skip, true);
      suppressChangeRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiTyping?.id, path]);

  return <div ref={hostRef} className="editor-host h-full w-full" aria-label={`Editor ${path}`} />;
}
