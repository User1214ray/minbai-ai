import {parseText,sourceParagraphs} from './workspace.js';

const KEY = 'mingbai-reading-session';

export function loadReadingSession() {
  try {
    const entry = JSON.parse(sessionStorage.getItem(KEY));
    const article = entry?.article;
    if (typeof article?.title !== 'string' || parseText(article.text).status !== 'ok') return null;
    const paragraph = Math.min(sourceParagraphs(article.text).length,
      Math.max(1,Math.floor(Number(entry.paragraph)) || 1));
    return {article:{title:article.title.slice(0,120),text:article.text,
      category:typeof article.category==='string' ? article.category.slice(0,80) : '自己导入',
      isSample:article.isSample === true},paragraph};
  } catch {return null;}
}

export function saveReadingSession(entry) {
  try {
    if (entry) sessionStorage.setItem(KEY,JSON.stringify(entry));
    else sessionStorage.removeItem(KEY);
    return true;
  } catch {return false;}
}
