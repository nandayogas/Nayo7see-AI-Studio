import { describe, expect, it } from 'vitest';
import { makeProject, seedState } from '../src/lib/store';
import { languageOf } from '../src/lib/types';

describe('store seed', () => {
  it('seeds a sample project with html/css/js', () => {
    const state = seedState();
    expect(state.projects).toHaveLength(1);
    // Otak AI tidak lagi jadi file project: explorer bersih.
    expect(state.projects[0].files.map((f) => f.path)).toEqual([
      'index.html', 'style.css', 'script.js',
    ]);
    expect(state.brain.agentsMd).toContain('Otak AI');
    expect(state.brain.skills.map((item) => item.name)).toEqual([
      'landing-page', 'ui-design', 'debugging',
    ]);
    expect(state.activeProjectId).toBe(state.projects[0].id);
  });
  it('makeProject without sample still has an entry file', () => {
    expect(makeProject('X', '', false).files[0].path).toBe('index.html');
  });
  it('maps languages for Monaco', () => {
    expect(languageOf('a/b.tsx')).toBe('typescript');
    expect(languageOf('style.css')).toBe('css');
    expect(languageOf('README.md')).toBe('markdown');
    expect(languageOf('file.unknownext')).toBe('plaintext');
  });
});
