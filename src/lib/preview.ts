import type { ProjectFile } from './types';
import { imageSrcOf, isImagePath } from './image';


export interface PreviewBuild {
  ok: boolean;
  srcDoc: string;
  error: string | null;
  entry: string | null;
}

export interface PreviewBuildOptions {
  /** Halaman project yang ditampilkan (hasil klik link antar-file). */
  entryPath?: string | null;
  /** Anchor tujuan setelah halaman berganti, mis. "fitur". */
  hash?: string | null;
  /**
   * Export standalone: semua halaman HTML project disematkan agar link
   * antar-file tetap bekerja tanpa aplikasi Studio sebagai induk.
   */
  standalone?: boolean;
}

export type PreviewLinkAction =
  | { kind: 'anchor'; hash: string }
  | { kind: 'page'; path: string; hash: string }
  | { kind: 'external'; url: string }
  | { kind: 'allow' }
  | { kind: 'blocked'; href: string; reason: string };

/**
 * Klasifikasi link/form di dalam Live Preview. Fungsi ini murni dan
 * mandiri (tanpa dependensi luar) karena sumbernya disematkan apa adanya
 * ke skrip penjaga navigasi di dalam iframe preview.
 *
 * Aturan: anchor tetap di halaman, link file project berganti halaman
 * preview, "/" berarti halaman utama project (bukan root Studio),
 * http(s) eksternal dibuka tab baru, skema berbahaya dicegah.
 */
export function classifyPreviewLink(
  href: string,
  currentPath: string,
  pagePaths: string[],
): PreviewLinkAction {
  const raw = String(href ?? '').trim();
  if (raw === '' || raw === '#') return { kind: 'anchor', hash: '' };
  if (raw.charAt(0) === '#') return { kind: 'anchor', hash: raw.slice(1) };
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(raw);
  if (scheme) {
    const name = scheme[1].toLowerCase();
    if (name === 'http' || name === 'https') return { kind: 'external', url: raw };
    if (name === 'mailto' || name === 'tel' || name === 'sms' || name === 'javascript') {
      return { kind: 'allow' };
    }
    return { kind: 'blocked', href: raw, reason: 'skema ' + name + ': tidak diizinkan di preview' };
  }
  if (raw.slice(0, 2) === '//') return { kind: 'external', url: 'https:' + raw };

  const hashAt = raw.indexOf('#');
  const hash = hashAt >= 0 ? raw.slice(hashAt + 1) : '';
  let pathPart = hashAt >= 0 ? raw.slice(0, hashAt) : raw;
  const queryAt = pathPart.indexOf('?');
  if (queryAt >= 0) pathPart = pathPart.slice(0, queryAt);
  try { pathPart = decodeURIComponent(pathPart); } catch (e) { /* biarkan apa adanya */ }

  const pages = pagePaths.slice();
  const rootIndex = pages.indexOf('index.html') >= 0
    ? 'index.html'
    : pages.filter(function (p) { return /(^|\/)index\.html$/i.test(p); })
      .sort(function (a, b) { return a.length - b.length; })[0];

  // "/" dan path kosong berarti halaman utama project, bukan root Studio.
  if (pathPart === '' || pathPart === '/') {
    if (rootIndex) return { kind: 'page', path: rootIndex, hash: hash };
    return { kind: 'anchor', hash: hash };
  }

  const normalize = function (input: string): string {
    const out: string[] = [];
    input.split('/').forEach(function (part) {
      if (part === '' || part === '.') return;
      if (part === '..') { out.pop(); return; }
      out.push(part);
    });
    return out.join('/');
  };
  const currentDir = currentPath.indexOf('/') >= 0
    ? currentPath.slice(0, currentPath.lastIndexOf('/'))
    : '';
  const resolved = pathPart.charAt(0) === '/'
    ? normalize(pathPart)
    : normalize((currentDir ? currentDir + '/' : '') + pathPart);

  const candidates = [resolved, resolved + '.html', resolved + '/index.html'];
  for (let i = 0; i < candidates.length; i += 1) {
    if (pages.indexOf(candidates[i]) >= 0) {
      return { kind: 'page', path: candidates[i], hash: hash };
    }
  }
  // Cadangan nama file unik, sama seperti resolusi css/js builder.
  const base = resolved.split('/').pop() || resolved;
  const byBase = pages.filter(function (p) { return (p.split('/').pop() || p) === base; });
  if (byBase.length === 1) return { kind: 'page', path: byBase[0], hash: hash };
  const byBaseHtml = pages.filter(function (p) { return (p.split('/').pop() || p) === base + '.html'; });
  if (byBaseHtml.length === 1) return { kind: 'page', path: byBaseHtml[0], hash: hash };

  return {
    kind: 'blocked',
    href: raw,
    reason: 'file "' + resolved + '" tidak ada di project',
  };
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
 * Skrip penjaga navigasi di dalam iframe preview. Tanpa ini, link "/"
 * di project pengguna resolve ke origin Studio dan iframe menampilkan
 * halaman login aplikasi utama.
 */
function navGuardScript(
  currentPath: string,
  pagePaths: string[],
  hash: string,
  standalonePages: Record<string, string> | null,
): string {
  const pagesJson = standalonePages
    ? JSON.stringify(standalonePages).replace(/</g, '\\u003c')
    : 'null';
  return `<script>
(function(){
  var classifyPreviewLink = ${classifyPreviewLink.toString()};
  var CURRENT = ${JSON.stringify(currentPath)};
  var PAGES = ${JSON.stringify(pagePaths)};
  var EMBEDDED = ${pagesJson};
  var INITIAL_HASH = ${JSON.stringify(hash)};
  function send(level,message){
    try{ parent.postMessage({source:'nayo7see-preview',level:level,message:message},'*'); }catch(e){}
  }
  function scrollToHash(hash){
    if(!hash){ window.scrollTo(0,0); return; }
    var el = document.getElementById(hash) || document.querySelector('[name="'+hash.replace(/"/g,'')+'"]');
    if(el){ el.scrollIntoView({behavior:'smooth',block:'start'}); }
  }
  function navigate(path,hash){
    var pages = EMBEDDED || window.__NAYO_PAGES__ || null;
    if(pages && pages[path] != null){
      window.__NAYO_PAGES__ = pages;
      window.__NAYO_CURRENT__ = path;
      document.open();
      document.write(pages[path]);
      document.close();
      setTimeout(function(){ scrollToHash(hash); },60);
      return;
    }
    try{
      parent.postMessage({source:'nayo7see-preview-nav',path:path,hash:hash||''},'*');
    }catch(e){ send('warn','Navigasi preview ke '+path+' gagal dikirim ke Studio.'); }
  }
  function handle(action,event){
    if(action.kind==='allow') return;
    if(action.kind==='anchor'){
      event.preventDefault();
      scrollToHash(action.hash);
      return;
    }
    event.preventDefault();
    if(action.kind==='page'){ navigate(action.path,action.hash); return; }
    if(action.kind==='external'){
      var opened = window.open(action.url,'_blank','noopener,noreferrer');
      if(!opened) send('warn','Link eksternal dicegah browser: '+action.url);
      return;
    }
    send('warn','Link dicegah di preview: '+action.href+' ('+action.reason+').');
  }
  document.addEventListener('click',function(event){
    if(event.defaultPrevented) return;
    var node = event.target;
    var anchor = node && node.closest ? node.closest('a[href]') : null;
    if(!anchor) return;
    handle(classifyPreviewLink(anchor.getAttribute('href')||'',CURRENT,PAGES),event);
  });
  document.addEventListener('submit',function(event){
    if(event.defaultPrevented) return;
    var form = event.target;
    var action = form && form.getAttribute ? (form.getAttribute('action')||'') : '';
    var result = classifyPreviewLink(action,CURRENT,PAGES);
    // Form tidak pernah menavigasi keluar preview; handler JS pengguna
    // tetap berjalan karena listener ini di fase bubble.
    event.preventDefault();
    if(result.kind==='page' && action.trim()!=='' && action.trim()!=='#'){
      navigate(result.path,result.hash);
    }else{
      send('info','Form submit dicegah menavigasi keluar preview'+(action?' (action="'+action+'")':'')+'.');
    }
  });
  if(INITIAL_HASH){
    if(document.readyState==='loading'){
      document.addEventListener('DOMContentLoaded',function(){ setTimeout(function(){ scrollToHash(INITIAL_HASH); },30); });
    }else{
      setTimeout(function(){ scrollToHash(INITIAL_HASH); },30);
    }
  }
})();
<\/script>`;
}

function pagePathsOf(files: ProjectFile[]): string[] {
  return files.filter((f) => /\.html?$/i.test(f.path)).map((f) => f.path);
}

function defaultEntry(files: ProjectFile[]): ProjectFile | undefined {
  return files.find((f) => f.path === 'index.html')
    ?? files.find((f) => f.path.endsWith('/index.html'))
    ?? files.find((f) => /\.html?$/i.test(f.path));
}

/** Bangun satu halaman: inline css/js lokal, buang base/meta-refresh. */
function buildPage(
  files: ProjectFile[],
  entry: ProjectFile,
  guard: string,
): string {
  const byPath = new Map(files.map((f) => [f.path, f.content]));
  const entryDir = entry.path.includes('/')
    ? entry.path.slice(0, entry.path.lastIndexOf('/'))
    : '';
  const normalize = (input: string): string => {
    const out: string[] = [];
    for (const part of input.split('/')) {
      if (part === '' || part === '.') continue;
      if (part === '..') { out.pop(); continue; }
      out.push(part);
    }
    return out.join('/');
  };
  const resolvePath = (ref: string, fromDir: string = entryDir): string | null => {
    let clean = ref.split('?')[0].split('#')[0];
    try { clean = decodeURIComponent(clean); } catch { /* biarkan */ }
    const candidates = clean.startsWith('/')
      ? [normalize(clean)]
      : [normalize(fromDir ? `${fromDir}/${clean}` : clean), normalize(clean)];
    for (const candidate of candidates) {
      if (byPath.has(candidate)) return candidate;
    }
    const base = clean.split('/').pop() ?? clean;
    const byBase = [...byPath.keys()].filter((path) => path.split('/').pop() === base);
    return byBase.length === 1 ? byBase[0] : null;
  };
  const resolve = (ref: string): string | null => {
    const path = resolvePath(ref);
    return path === null ? null : byPath.get(path)!;
  };
  /** Referensi gambar project -> data URL agar tampil di sandbox/standalone. */
  const imageDataUrl = (ref: string, fromDir: string = entryDir): string | null => {
    if (!ref || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(ref.trim())) return null;
    const path = resolvePath(ref.trim(), fromDir);
    if (!path || !isImagePath(path)) return null;
    return imageSrcOf(path, byPath.get(path)!);
  };
  const rewriteCssImages = (css: string, cssPath: string | null): string => {
    const cssDir = cssPath && cssPath.includes('/')
      ? cssPath.slice(0, cssPath.lastIndexOf('/'))
      : entryDir;
    return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (whole, quote: string, ref: string) => {
      const dataUrl = imageDataUrl(ref, cssDir);
      return dataUrl ? `url(${quote}${dataUrl}${quote})` : whole;
    });
  };

  let html = entry.content;
  // <base href="/"> dan meta refresh bisa menarik preview keluar ke
  // origin Studio; keduanya tidak punya tempat di sandbox preview.
  html = html.replace(/<base[^>]*>/gi, '');
  html = html.replace(/<meta[^>]+http-equiv=["']?refresh["']?[^>]*>/gi, '');
  html = html.replace(/<link[^>]+href=["']([^"']+\.css)["'][^>]*>/gi, (tag, href: string) => {
    const cssPath = resolvePath(href);
    const css = cssPath === null ? null : byPath.get(cssPath)!;
    return css === null ? tag : `<style>\n${rewriteCssImages(css, cssPath)}\n</style>`;
  });
  // Gambar project (img/source/video poster/favicon/inline style) menjadi
  // data URL: sandbox iframe tidak punya server file project, dan export
  // standalone harus tetap menampilkan gambar tanpa Studio.
  html = html.replace(
    /\b(src|href|poster|data-src)=(["'])([^"']+)\2/gi,
    (whole, attr: string, quote: string, ref: string) => {
      const dataUrl = imageDataUrl(ref);
      return dataUrl ? `${attr}=${quote}${dataUrl}${quote}` : whole;
    },
  );
  html = html.replace(/\bsrcset=(["'])([^"']+)\1/gi, (whole, quote: string, value: string) => {
    const rewritten = value.split(',').map((part) => {
      const bits = part.trim().split(/\s+/);
      const dataUrl = bits[0] ? imageDataUrl(bits[0]) : null;
      return dataUrl ? [dataUrl, ...bits.slice(1)].join(' ') : part.trim();
    }).join(', ');
    return `srcset=${quote}${rewritten}${quote}`;
  });
  html = rewriteCssImages(html, entry.path);
  html = html.replace(/<script[^>]+src=["']([^"']+)["'][^>]*>\s*<\/script>/gi, (tag, src: string) => {
    if (/^https?:\/\//i.test(src)) return tag;
    const js = resolve(src);
    return js === null ? tag : `<script>\n${js}\n<\/script>`;
  });
  // Inject console hook + nav guard as early as possible.
  const inject = CONSOLE_HOOK + guard;
  if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => m + inject);
  else html = inject + html;
  return html;
}

/**
 * Build a single self-contained HTML document from project files.
 * Local <link rel=stylesheet> and <script src> references that match project
 * files are inlined; everything else is left untouched. Klik link dan
 * submit form di dalam preview dijaga agar tidak kabur ke aplikasi Studio.
 */
export function buildPreview(files: ProjectFile[], options: PreviewBuildOptions = {}): PreviewBuild {
  const requested = options.entryPath
    ? files.find((f) => f.path === options.entryPath && /\.html?$/i.test(f.path))
    : undefined;
  const entry = requested ?? defaultEntry(files);
  if (!entry) {
    return { ok: false, srcDoc: '', error: 'Tidak ada file HTML (index.html) di project ini.', entry: null };
  }
  const pagePaths = pagePathsOf(files);
  const hash = options.hash ?? '';

  if (options.standalone) {
    // Setiap halaman disematkan dengan penjaganya sendiri; peta halaman
    // diteruskan lewat window.__NAYO_PAGES__ saat dokumen berganti.
    const pages: Record<string, string> = {};
    for (const path of pagePaths) {
      const file = files.find((f) => f.path === path)!;
      pages[path] = buildPage(files, file, navGuardScript(path, pagePaths, '', null));
    }
    const guard = navGuardScript(entry.path, pagePaths, hash, pages);
    return { ok: true, srcDoc: buildPage(files, entry, guard), error: null, entry: entry.path };
  }

  const guard = navGuardScript(entry.path, pagePaths, hash, null);
  return { ok: true, srcDoc: buildPage(files, entry, guard), error: null, entry: entry.path };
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
