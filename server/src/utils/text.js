/**
 * Markdown 正文清洗工具。
 * 订阅摘要与站点字数统计共用同一套规则，避免两处口径不一致。
 */

/** 去掉 front matter：仅当文件以 --- 开头时才处理，避免误伤正文里的分隔线 */
function stripFrontMatter(text) {
  return text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '');
}

/** 去掉首行密码标记（password(密码)），避免密码进入摘要与字数 */
function stripPasswordLine(text) {
  return text.replace(/^\s*password[（(][\s\S]*?[)）]\s*$/gim, '');
}

/**
 * 提取可读纯文本：去掉代码块、图片与链接语法、HTML 标签、标题与列表符号，压平空白。
 * 用于订阅摘要。
 */
export function plainText(markdown) {
  let text = stripFrontMatter(String(markdown || ''));
  text = stripPasswordLine(text);
  text = text.replace(/```[\s\S]*?```/g, ' ');
  text = text.replace(/~~~[\s\S]*?~~~/g, ' ');
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');
  text = text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  text = text.replace(/<[^>]+>/g, ' ');
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, '');
  text = text.replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '');
  text = text.replace(/[`*_>|~]/g, '');
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * 正文字符数：代码块内容计入（只去掉围栏行与语言标记），
 * 图片与链接地址不计，标点与符号保留，最后去掉空白按字符计数。
 */
export function countChars(markdown) {
  let text = stripFrontMatter(String(markdown || ''));
  text = stripPasswordLine(text);
  text = text.replace(/^\s{0,3}(?:```|~~~)[^\n]*$/gm, '');
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, '');
  text = text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  text = text.replace(/<[^>]+>/g, '');
  text = text.replace(/^\s{0,3}#{1,6}\s+/gm, '');
  text = text.replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '');
  text = text.replace(/[`*>~|]/g, '');
  return text.replace(/\s+/g, '').length;
}
