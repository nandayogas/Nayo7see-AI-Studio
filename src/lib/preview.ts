import type { ProjectFile } from './types';


export interface PreviewBuild {
  ok: boolean;
  srcDoc: string;
  error: string | null;
  entry: string | null;
}

const CONSOLE_HOOK = `<script>
(function(){
  function send(level,args){
    try{ parent.postMessage({source:'nayo7see-preview',level:level,
      message:args.map(function(a){ try{return typeof a==='string'?a:JSON.stringify(a);}catch(e){return String(a);} }).join(' ')},'*'); }catch(e){}
  }
  ['log','info','warn','error'].forEach(function(level){
    var orig=console[level].bind(console);
    console[level]=function(){ send(level==='log'?'info':level,[].slice.call(arguments)); orig.apply(null,arguments); };
  });
  window.addEventListener('error',function(e){ send('error',[e.message+' ('+(e.filename||'inline')+':'+e.lineno+')']); });
  window.addEventListener('unhandledrejection',function(e){ send('error',['Unhandled rejection: '+String(e.reason)]); });
  send('info',['Preview runtime started']);
})();
<\/script>`;

/**
 * Build a single self-contained HTML document from project files.
 * Local <link rel=stylesheet> and <script src> references that match project
 * files are inlined; everything else is left untouched.
 */
export function buildPreview(files: ProjectFile[]): PreviewBuild {
  const entry =
    files.find((f) => f.path === 'index.html') ??
    files.find((f) => f.path.endsWith('/index.html')) ??
    files.find((f) => f.path.endsWith('.html'));
  if (!entry) {
    return { ok: false, srcDoc: '', error: 'Tidak ada file HTML (index.html) di project ini.', entry: null };
  }
  const byPath = new Map(files.map((f) => [f.path, f.content]));
  const resolve = (ref: string): string | null => {
    const clean = ref.replace(/^\.\//, '').replace(/^\//, '').split('?')[0];
    if (byPath.has(clean)) return byPath.get(clean)!;
    const base = clean.split('/').pop() ?? clean;
    for (const [path, content] of byPath) {
      if (path.split('/').pop() === base) return content;
    }
    return null;
  };

  let html = entry.content;
  html = html.replace(/<link[^>]+href=["']([^"']+\.css)["'][^>]*>/gi, (tag, href: string) => {
    const css = resolve(href);
    return css === null ? tag : `<style>\n${css}\n</style>`;
  });
  html = html.replace(/<script[^>]+src=["']([^"']+)["'][^>]*>\s*<\/script>/gi, (tag, src: string) => {
    if (/^https?:\/\//i.test(src)) return tag;
    const js = resolve(src);
    return js === null ? tag : `<script>\n${js}\n<\/script>`;
  });
  // Inject console hook as early as possible so runtime errors are captured.
  if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => m + CONSOLE_HOOK);
  else html = CONSOLE_HOOK + html;
  return { ok: true, srcDoc: html, error: null, entry: entry.path };
}
/**
 * Signature stabil dari isi file project aktif. Dipakai pemicu auto preview:
 * rebuild hanya bila path/isi benar-benar berubah, bukan karena object/array
 * baru dari render, sinkronisasi berkala, atau gema realtime.
 */
export function previewSignature(files: Pick<ProjectFile, 'path' | 'content'>[]): string {
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  let fnv = 0x811c9dc5;
  let djb = 5381;
  const mix = (text: string) => {
    for (let i = 0; i < text.length; i += 1) {
      const code = text.charCodeAt(i);
      fnv ^= code;
      fnv = Math.imul(fnv, 0x01000193);
      djb = Math.imul(djb, 33) ^ code;
    }
  };
  for (const file of sorted) {
    mix(file.path);
    mix('\0');
    mix(String(file.content.length));
    mix('\0');
    mix(file.content);
    mix('\0');
  }
  return `${sorted.length}:${(fnv >>> 0).toString(16)}:${(djb >>> 0).toString(16)}`;
}

export function shouldAutoRebuildPreview(input: {
  autoPreview: boolean;
  previousSignature: string | null;
  nextSignature: string;
}): boolean {
  return input.autoPreview && input.previousSignature !== input.nextSignature;
}

