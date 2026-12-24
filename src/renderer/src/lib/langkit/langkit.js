/* eslint-disable */
// @ts-nocheck
/**
 * langkit — detecção de linguagem, destaque de sintaxe, formatadores e diff por
 * linha. Funções puras, sem DOM. Vem do "Visualizador de JSON moderno" e foi
 * mantido como JavaScript; os tipos públicos estão em langkit.d.ts.
 */
// ============ CATÁLOGO ============
const LANGS = [
  { id: 'json', label: 'JSON', ext: 'json' },
  { id: 'sql', label: 'SQL', ext: 'sql' },
  { id: 'javascript', label: 'JavaScript', ext: 'js' },
  { id: 'typescript', label: 'TypeScript', ext: 'ts' },
  { id: 'html', label: 'HTML', ext: 'html' },
  { id: 'xml', label: 'XML', ext: 'xml' },
  { id: 'css', label: 'CSS', ext: 'css' },
  { id: 'yaml', label: 'YAML', ext: 'yaml' },
  { id: 'markdown', label: 'Markdown', ext: 'md' },
  { id: 'text', label: 'Texto', ext: 'txt' },
];
const EXT_MAP = {
  json: 'json', jsonc: 'json', sql: 'sql', js: 'javascript', mjs: 'javascript', cjs: 'javascript',
  jsx: 'javascript', ts: 'typescript', tsx: 'typescript', html: 'html', htm: 'html', xml: 'xml',
  svg: 'xml', xsd: 'xml', xsl: 'xml', css: 'css', yml: 'yaml', yaml: 'yaml', md: 'markdown',
  markdown: 'markdown', txt: 'text', log: 'text',
};

function langInfo(id) { return LANGS.find(l => l.id === id) || LANGS[LANGS.length - 1]; }
function langLabel(id) { return langInfo(id).label; }
function langExt(id) { return langInfo(id).ext; }
function langFromFilename(p) {
  const m = /\.([A-Za-z0-9]+)$/.exec(String(p || ''));
  return m ? (EXT_MAP[m[1].toLowerCase()] || null) : null;
}

// ============ DETECÇÃO ============
function detectLanguage(text) {
  const t = String(text || '').trim();
  if (!t) return 'json';
  const head = t.slice(0, 20000);
  const first = head[0];

  if (first === '{' || first === '[') return 'json';
  if (/^"(?:[^"\\]|\\.)*"$/.test(head) || /^(?:true|false|null|-?\d+(?:\.\d+)?)$/.test(head)) return 'json';

  if (/^<\?xml\b/i.test(head)) return 'xml';
  if (/^<!doctype html/i.test(head) || /<html[\s>]/i.test(head)) return 'html';
  if (first === '<') {
    if (/<(?:div|span|p|a|ul|ol|li|table|tr|td|th|body|head|script|style|img|br|h[1-6]|form|input|button|section|nav|header|footer|link|meta|label|select|option|svg)\b/i.test(head)) return 'html';
    return 'xml';
  }

  const sqlBody = head.replace(/^(?:\s*(?:--[^\n]*|\/\*[\s\S]*?\*\/))+/, '').trimStart();
  if (/^(?:select\s+(?:distinct\b|top\b|all\b|\*|count\s*\(|@|\d|[\w."`\[\]]+\s*(?:,|\bfrom\b|\bas\b))|select\b[\s\S]*?\bfrom\b|insert\s+into\b|update\s+[\w."`\[\]]+\s+set\b|delete\s+from\b|create\s+(?:or\s+replace\s+)?(?:temp(?:orary)?\s+)?(?:unique\s+)?(?:table|view|index|database|schema|procedure|function|trigger|sequence)\b|alter\s+table\b|drop\s+(?:table|view|index|database|schema|procedure|function|trigger)\b|truncate\s+table\b|with\s+[\w"`\[\]]+(?:\s*\([^)]*\))?\s+as\s*\(|merge\s+into\b|declare\s+@|exec(?:ute)?\s+[\w.\[\]]+|grant\s|revoke\s|explain\s|set\s+(?:@|names\b|character\s+set\b|session\b|global\b|(?:foreign_key_checks|unique_checks|sql_mode|autocommit|search_path|time_zone)\b)|start\s+transaction\b|use\s+[\w`]+\s*;|begin\s+tran|show\s+(?:tables|databases|columns)|pragma\s)/i.test(sqlBody)) return 'sql';

  const tsDecl = /(?:^|\n)\s*(?:export\s+)?(?:interface\s+\w+[^{]*\{|type\s+\w+(?:<[^>]*>)?\s*=|enum\s+\w+\s*\{|declare\s+\w+)/.test(head);
  if (tsDecl) return 'typescript';
  if (/^\s*(?:@(?:import|media|charset|font-face|keyframes|supports|layer|tailwind)\b|:root\s*\{)/.test(head)) return 'css';
  const jsWords = /\b(?:function|const|let|var|return|import\s+[\w{*]|export\s+(?:default|const|function|class|type|interface)|require\(|module\.exports|console\.|async\s|await\s|class\s+\w+|new\s+\w+\(|document\.|window\.)|=>/;
  if (/^[^{}=;()'"`@]*\{\s*(?:[-\w]+\s*:[^;{}]+;?\s*)+\}/m.test(head) && !jsWords.test(head)) return 'css';

  const tsHit = /(?:\bimplements\s|\breadonly\s|\bas\s+const\b|:\s*(?:string|number|boolean|any|unknown|void|never)\b|\b(?:private|public|protected)\s+\w|<\w+(?:,\s*\w+)*>\s*\()/.test(head);
  const jsHit = jsWords.test(head);
  if (jsHit && /[;{}()=]/.test(head)) return tsHit ? 'typescript' : 'javascript';

  const lines = head.split('\n').filter(l => l.trim());
  const nonComment = lines.filter(l => !/^\s*#/.test(l));
  const kv = nonComment.filter(l => /^\s*(?:-\s+)?[\w."'\/ -]+:(?:\s|$)/.test(l)).length;
  const dash = nonComment.filter(l => /^\s*-\s+\S/.test(l)).length;
  const yamlLike = nonComment.length > 0 && kv >= 1 && (kv + dash) / nonComment.length >= 0.6
    && (nonComment.length >= 2 || /^---/.test(lines[0] || ''));
  const heading = /^#{1,6}\s+\S/.test(head);
  if (/^---\s*(?:\n|$)/.test(head) && kv >= 1) return 'yaml';
  if (/^#/.test(head) && yamlLike && !heading) return 'yaml';
  if (/^#/.test(head) && yamlLike && kv >= 2) return 'yaml';
  const mdHits = (heading ? 1 : 0) + (/^```/m.test(head) ? 1 : 0) + (/^\s*(?:[-*+]|\d+\.)\s+\S/m.test(head) ? 1 : 0)
    + (/\[[^\]]+\]\([^)]+\)/.test(head) ? 1 : 0) + (/\*\*[^*]+\*\*/.test(head) ? 1 : 0) + (/^>\s/m.test(head) ? 1 : 0);
  if (heading || /^```/.test(head)) return 'markdown';
  if (yamlLike) return 'yaml';
  if (mdHits >= 2) return 'markdown';
  return 'text';
}

// ============ HIGHLIGHT ============
function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function span(cls, s) { return '<span class="' + cls + '">' + esc(s) + '</span>'; }

function buildHighlighter(rules, flags) {
  const re = new RegExp(rules.map(r => '(' + r.re.source + ')').join('|'), flags || 'g');
  return function (text) {
    let out = '', last = 0, m;
    re.lastIndex = 0;
    while ((m = re.exec(text)) !== null) {
      if (m[0] === '') { re.lastIndex++; continue; }
      let gi = 0;
      for (let i = 1; i < m.length; i++) { if (m[i] !== undefined) { gi = i - 1; break; } }
      if (m.index > last) out += esc(text.slice(last, m.index));
      const r = rules[gi];
      out += r.render ? r.render(m[0]) : span(r.cls, m[0]);
      last = m.index + m[0].length;
    }
    return out + esc(text.slice(last));
  };
}

const STR_DQ = /"(?:\\.|[^"\\\n])*"/;
const STR_SQ = /'(?:\\.|[^'\\\n])*'/;
const CMT_BLOCK = /\/\*[\s\S]*?(?:\*\/|(?![\s\S]))/;

const jsonRules = [
  { re: /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S]))/, cls: 'tok-comment' },
  { re: /"(?:\\.|[^"\\\n])*"(?=\s*:)/, cls: 'tree-key' },
  { re: /"(?:\\.|[^"\\\n])*"/, cls: 'tree-string' },
  { re: /'(?:\\.|[^'\\\n])*'(?=\s*:)/, cls: 'tree-key' },
  { re: /'(?:\\.|[^'\\\n])*'/, cls: 'tree-string' },
  { re: /(?<![\w$.])-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w$])/, cls: 'tree-number' },
  { re: /(?<![\w$])(?:true|false)(?![\w$])/, cls: 'tree-boolean' },
  { re: /(?<![\w$])(?:null|undefined|NaN|Infinity)(?![\w$])/, cls: 'tree-null' },
  { re: /[A-Za-z_$][\w$]*(?=\s*:)/, cls: 'tree-key' },
];

const SQL_KW = 'select|from|where|and|or|not|in|is|null|as|on|join|inner|left|right|full|outer|cross|natural|using|group|by|order|having|limit|offset|union|all|distinct|insert|into|values|update|set|delete|create|alter|drop|table|view|index|unique|primary|key|foreign|references|constraint|default|check|database|schema|procedure|function|trigger|begin|end|declare|if|else|elsif|then|case|when|while|loop|return|returns|exec|execute|exists|between|like|ilike|rlike|regexp|asc|desc|top|with|recursive|over|partition|rows|range|preceding|following|unbounded|current|row|fetch|next|first|only|truncate|grant|revoke|commit|rollback|savepoint|transaction|tran|use|go|identity|auto_increment|add|column|rename|to|cascade|restrict|temp|temporary|replace|merge|matched|any|some|escape|collate|explain|analyze|pragma|show|describe|print|raiserror|try|catch|throw|output|inserted|deleted|returning|lateral|window|intersect|except|minus|for|each|of|after|before|instead|materialized|lock|engine|charset|apply|pivot|unpivot|sequence';
const SQL_TYPES = 'int|integer|bigint|smallint|tinyint|decimal|numeric|float|real|double|money|bit|char|varchar|nvarchar|nchar|text|ntext|date|datetime|datetime2|smalldatetime|timestamp|time|boolean|bool|blob|clob|uuid|uniqueidentifier|json|jsonb|xml|binary|varbinary|image|number|varchar2|nvarchar2|bytea|serial|bigserial';
const SQL_FUNCS = 'count|sum|avg|min|max|coalesce|isnull|nullif|ifnull|nvl|concat|concat_ws|substring|substr|left|right|len|length|lower|upper|trim|ltrim|rtrim|replace|round|floor|ceil|ceiling|abs|power|sqrt|mod|now|getdate|sysdate|current_timestamp|current_date|dateadd|datediff|datepart|date_trunc|extract|to_char|to_date|to_number|cast|convert|row_number|rank|dense_rank|ntile|lag|lead|first_value|last_value|string_agg|group_concat|listagg|json_value|json_query|openjson|newid|iif|charindex|patindex|stuff|format|try_cast|try_convert|object_id|scope_identity|year|month|day|datename|eomonth|isnumeric|isdate|string_split|greatest|least|array_agg|unnest|generate_series';

const sqlRules = [
  { re: /--[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S]))/, cls: 'tok-comment' },
  { re: /[Nn]?'(?:''|[^'])*'?/, cls: 'tok-string' },
  { re: /"[^"\n]*"|\[[^\]\n]+\]|`[^`\n]*`/, cls: 'tok-ident' },
  { re: /(?<![\w@#$.])\d+(?:\.\d+)?(?![\w@#$])/, cls: 'tok-number' },
  { re: /@{1,2}[A-Za-z_]\w*|(?<!:):[A-Za-z_]\w*|#{1,2}[A-Za-z_]\w*/, cls: 'tok-var' },
  { re: new RegExp('(?<![\\w$.@#])(?:' + SQL_FUNCS + ')(?=\\s*\\()'), cls: 'tok-func' },
  { re: new RegExp('(?<![\\w$.@#])(?:' + SQL_KW + ')(?![\\w$@#])'), cls: 'tok-keyword' },
  { re: new RegExp('(?<![\\w$.@#])(?:' + SQL_TYPES + ')(?![\\w$@#])'), cls: 'tok-type' },
  { re: /(?<![\w$.@#])[A-Za-z_][\w$]*(?=\s*\()/, cls: 'tok-func' },
];

const JS_KW = 'break|case|catch|class|const|continue|debugger|default|delete|do|else|export|extends|finally|for|function|if|import|in|instanceof|let|new|return|super|switch|this|throw|try|typeof|var|void|while|with|yield';
const TS_KW = 'interface|enum|implements|namespace|declare|abstract|readonly|private|public|protected|keyof|infer|satisfies|override';
const TS_TYPES = 'string|number|boolean|any|unknown|void|never|object|symbol|bigint';
const REGEX_LIT = /(?<=[(=:,!&|?{};\[]\s*|^\s*|return\s+)\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n\[])+\/[dgimsuyv]*/;
function jsRules(ts) {
  const rules = [
    { re: /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S]))/, cls: 'tok-comment' },
    { re: /`(?:\\[\s\S]|[^`\\])*`?/, cls: 'tok-string' },
    { re: /"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/, cls: 'tok-string' },
    { re: REGEX_LIT, cls: 'tok-string' },
    { re: /(?<![\w$])(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*\.?\d*(?:[eE][+-]?\d+)?)n?(?![\w$])/, cls: 'tok-number' },
    { re: /(?<![\w$.])(?:true|false|null|undefined|NaN|Infinity)(?![\w$])/, cls: 'tree-boolean' },
    { re: new RegExp('(?<![\\w$.])(?:' + JS_KW + ')(?![\\w$])'), cls: 'tok-keyword' },
    { re: /(?<![\w$.])(?:async|await|static|from|as|of)(?![\w$])(?!\s*[:=,;)(.])/, cls: 'tok-keyword' },
  ];
  if (ts) {
    rules.push({ re: new RegExp('(?<![\\w$.])(?:' + TS_KW + ')(?![\\w$])'), cls: 'tok-keyword' });
    rules.push({ re: /(?<![\w$.])type(?=\s+[A-Za-z_$][\w$]*\s*(?:<[^>\n]*>)?\s*=)/, cls: 'tok-keyword' });
    rules.push({ re: new RegExp('(?<![\\w$.])(?:' + TS_TYPES + ')(?![\\w$])'), cls: 'tok-type' });
  }
  rules.push({ re: /(?<![\w$.])[A-Z][\w$]*(?![\w$])/, cls: 'tok-type' });
  rules.push({ re: /[A-Za-z_$][\w$]*(?=\s*\()/, cls: 'tok-func' });
  return rules;
}

function renderTag(s) {
  const m = /^(<\/?)([A-Za-z][\w:.-]*)([\s\S]*?)(\/?>)$/.exec(s);
  if (!m) return esc(s);
  let out = '<span class="tok-punct">' + esc(m[1]) + '</span><span class="tok-tag">' + esc(m[2]) + '</span>';
  const re = /("[^"]*"|'[^']*')|([^\s=\/"'<>]+)|([\s\S])/g;
  let a;
  while ((a = re.exec(m[3])) !== null) {
    if (a[1] !== undefined) out += span('tok-string', a[1]);
    else if (a[2] !== undefined) out += span('tok-attr', a[2]);
    else out += esc(a[3]);
  }
  return out + '<span class="tok-punct">' + esc(m[4]) + '</span>';
}
const markupRules = [
  { re: /<!--[\s\S]*?(?:-->|(?![\s\S]))/, cls: 'tok-comment' },
  { re: /<!\[CDATA\[[\s\S]*?(?:\]\]>|(?![\s\S]))/, cls: 'tok-string' },
  { re: /<[!?][^>]*>/, cls: 'tok-keyword' },
  { re: /<\/?[A-Za-z][\w:.-]*(?:"[^"]*"|'[^']*'|[^'">])*>/, render: renderTag },
  { re: /&(?:#\d+|#x[\da-fA-F]+|[A-Za-z]\w*);/, cls: 'tok-number' },
];

const cssRules = [
  { re: CMT_BLOCK, cls: 'tok-comment' },
  { re: /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/, cls: 'tok-string' },
  { re: /@[\w-]+[^{;\n]*/, cls: 'tok-keyword' },
  { re: /#[0-9a-fA-F]{3,8}\b(?=\s*[;,)}\n])/, cls: 'tok-number' },
  { re: /[\w-]+(?=\s*:\s*[^;{}]*[;}])/, cls: 'tok-attr' },
  { re: /[^{};\n]+(?=\s*\{)/, cls: 'tok-tag' },
  { re: /[\w-]+(?=\()/, cls: 'tok-func' },
  { re: /!important\b/, cls: 'tok-keyword' },
  { re: /(?<![\w#-])-?(?:\d*\.)?\d+(?:%|[a-zA-Z]+)?/, cls: 'tok-number' },
];

const yamlRules = [
  { re: /(?<![^\s])#[^\n]*/, cls: 'tok-comment' },
  { re: /^(?:---|\.\.\.)(?=\s|$)/, cls: 'tok-keyword' },
  { re: /(?:"(?:\\.|[^"\\\n])*"|'[^'\n]*')(?=[ \t]*:(?:[ \t]|$))/, cls: 'tree-key' },
  { re: /"(?:\\.|[^"\\\n])*"|'(?:''|[^'\n])*'/, cls: 'tok-string' },
  { re: /(?<=^[ \t]*(?:-[ \t]+)*)[^\s#:"'\[\]{},&*!|>%@`-][^:\n#]*?(?=[ \t]*:(?:[ \t]|$))/, cls: 'tree-key' },
  { re: /[&*][\w-]+/, cls: 'tok-attr' },
  { re: /(?<![\w.-])(?:true|false|yes|no|on|off|null|~)(?![\w.-])/i, cls: 'tree-boolean' },
  { re: /(?<![\w.-])[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w.-])/, cls: 'tok-number' },
];

const mdRules = [
  { re: /^(?:```|~~~)[^\n]*\n[\s\S]*?(?:^(?:```|~~~)[^\n]*$|(?![\s\S]))/, cls: 'tok-string' },
  { re: /^#{1,6}[ \t][^\n]*/, cls: 'tok-keyword' },
  { re: /^>[^\n]*/, cls: 'tok-comment' },
  { re: /^(?:-{3,}|\*{3,}|_{3,})[ \t]*$/, cls: 'tok-comment' },
  { re: /`[^`\n]+`/, cls: 'tok-string' },
  { re: /\*\*[^*\n]+\*\*|__[^_\n]+__/, cls: 'tok-func' },
  { re: /\[[^\]\n]*\]\([^)\n]*\)/, cls: 'tok-attr' },
  { re: /^[ \t]*(?:[-*+]|\d+[.)])(?=[ \t])/, cls: 'tok-number' },
];

// Mermaid: só para o editor de diagramas (não aparece na lista de linguagens do Código).
const MERMAID_HEAD = 'sequenceDiagram|flowchart|graph|classDiagram|stateDiagram(?:-v2)?|erDiagram|gantt|mindmap|journey|pie|timeline|gitGraph|quadrantChart|C4Context|block-beta|architecture-beta|requirementDiagram|sankey-beta|xychart-beta';
const MERMAID_KW = 'participant|actor|as|alt|else|opt|loop|par|and|critical|break|end|rect|box|note|over|left of|right of|activate|deactivate|autonumber|title|section|dateFormat|axisFormat|class|state|direction|subgraph|click|style|classDef|linkStyle|root|accTitle|accDescr|create|destroy';
const mermaidRules = [
  { re: /%%[^\n]*/, cls: 'tok-comment' },
  { re: new RegExp('^[ \\t]*(?:' + MERMAID_HEAD + ')\\b[^\\n]*'), cls: 'tok-keyword' },
  { re: /"(?:[^"\\\n]|\\.)*"/, cls: 'tok-string' },
  { re: new RegExp('(?<![\\w-])(?:' + MERMAID_KW + ')(?![\\w-])'), cls: 'tok-keyword' },
  { re: /(?:<<)?[-=.ox<>|*}{]*(?:-{2,}|={2,}|-\.+-|->>?|-[x)]|\.\.>?)[-=.ox<>|*}{]*/, cls: 'tok-punct' },
  { re: /(?<=:)[^\n]+/, cls: 'tok-string' },
  { re: /\[[^\]\n]*\]|\([^)\n]*\)|\{[^}\n]*\}/, cls: 'tok-attr' },
];

// Shell: comando no início da linha, opções (--x), variáveis ($X, ${X}, %X%), textos e comentários.
const shellRules = [
  { re: /(?<![^\s])#[^\n]*/, cls: 'tok-comment' },
  { re: /"(?:\\.|[^"\\])*"|'[^']*'/, cls: 'tok-string' },
  { re: /\$\{[^}\n]*\}|\$[\w@*#?$!]+|%\w+%/, cls: 'tok-attr' },
  { re: /(?<=^[ \t]*(?:\$[ \t]+)?|(?:&&|\|\||[|;])[ \t]*)[\w./~][\w./~-]*/, cls: 'tok-func' },
  { re: /(?<![\w-])--?[A-Za-z][\w-]*/, cls: 'tok-keyword' },
  { re: /https?:\/\/[^\s"']+/, cls: 'tok-tag' },
  { re: /(?<![\w.])v?\d+(?:[.:]\d+)*(?![\w])/, cls: 'tok-number' },
  { re: /&&|\|\||[|;\\]/, cls: 'tok-punct' },
];

// Expressão regular solta, consulta do CloudWatch Logs e teclas de atalho (usadas nos snippets).
const regexRules = [
  { re: /\\[\s\S]/, cls: 'tok-tag' },
  { re: /\((?:\?(?:<?[=!]|:|<\w+>))?|[)[\]]/, cls: 'tok-cmd' },
  { re: /[+*?^$|]|\{\d+(?:,\d*)?\}/, cls: 'tok-number' },
];
const logsRules = [
  { re: /#[^\n]*/, cls: 'tok-comment' },
  { re: /"(?:\\.|[^"\\\n])*"|'[^'\n]*'|(?<=(?:like|=~)\s+)\/(?:\\.|[^/\\\n])+\//, cls: 'tok-string' },
  { re: /@\w+/, cls: 'tok-attr' },
  { re: /(?<![\w@.])(?:source|fields|filter|sort|stats|limit|parse|display|dedup)(?!\w)/, cls: 'tok-cmd' },
  { re: /(?<![\w@.])(?:like|not|in|and|or|by|as|asc|desc)(?!\w)/, cls: 'tok-keyword' },
  { re: /(?<![\w.])\d+(?:\.\d+)?(?!\w)/, cls: 'tok-number' },
  { re: /\|/, cls: 'tok-punct' },
];
const keysRules = [
  { re: /\([^)\n]*\)/, cls: 'tok-comment' },
  { re: /[^\s+]+/, cls: 'tok-kbd' },
  { re: /\+/, cls: 'tok-punct' },
];

const highlighters = {};
function getHighlighter(lang) {
  if (highlighters[lang]) return highlighters[lang];
  let h;
  switch (lang) {
    case 'json': h = buildHighlighter(jsonRules, 'g'); break;
    case 'sql': h = buildHighlighter(sqlRules, 'gi'); break;
    case 'javascript': h = buildHighlighter(jsRules(false), 'gm'); break;
    case 'typescript': h = buildHighlighter(jsRules(true), 'gm'); break;
    case 'html': case 'xml': h = buildHighlighter(markupRules, 'g'); break;
    case 'css': h = buildHighlighter(cssRules, 'g'); break;
    case 'yaml': h = buildHighlighter(yamlRules, 'gm'); break;
    case 'markdown': h = buildHighlighter(mdRules, 'gm'); break;
    case 'mermaid': h = buildHighlighter(mermaidRules, 'gm'); break;
    case 'shell': h = buildHighlighter(shellRules, 'gm'); break;
    case 'regex': h = buildHighlighter(regexRules, 'g'); break;
    case 'logs': h = buildHighlighter(logsRules, 'gi'); break;
    case 'keys': h = buildHighlighter(keysRules, 'g'); break;
    default: h = esc;
  }
  highlighters[lang] = h;
  return h;
}

const MAX_HIGHLIGHT = 400000;
function highlightCode(text, lang) {
  text = String(text == null ? '' : text);
  if (text.length > MAX_HIGHLIGHT) return esc(text);
  try { return getHighlighter(lang)(text); } catch (e) { return esc(text); }
}

// ============ FORMATADORES ============
// ---- SQL ----
function tokenizeSQL(sql) {
  const re = /(--[^\n]*|\/\*[\s\S]*?(?:\*\/|(?![\s\S])))|([Nn]?'(?:''|[^'])*'?)|("(?:""|[^"])*"?|\[[^\]\n]*\]?|`[^`]*`?)|(\s+)|([A-Za-z_@#$][\w@#$]*(?:\.[A-Za-z_@#$*][\w@#$]*)*)|(\d+(?:\.\d+)?)|(::|<>|<=|>=|!=|\|\||[\s\S])/g;
  const toks = [];
  let m;
  while ((m = re.exec(sql)) !== null) {
    if (m[1] !== undefined) toks.push({ k: 'com', v: m[1] });
    else if (m[2] !== undefined) toks.push({ k: 'str', v: m[2] });
    else if (m[3] !== undefined) toks.push({ k: 'id', v: m[3] });
    else if (m[4] !== undefined) toks.push({ k: 'ws', v: m[4] });
    else if (m[5] !== undefined) toks.push({ k: 'word', v: m[5], up: m[5].toUpperCase() });
    else if (m[6] !== undefined) toks.push({ k: 'num', v: m[6] });
    else toks.push({ k: 'op', v: m[7] });
  }
  return toks;
}

function mergeSQLTokens(toks) {
  const out = [];
  const wordAt = (i) => (toks[i] && toks[i].k === 'word' ? toks[i].up : null);
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.k === 'word') {
      const u = t.up, n1 = wordAt(i + 1), n2 = wordAt(i + 2);
      let merged = null, skip = 0;
      if ((u === 'GROUP' || u === 'ORDER') && n1 === 'BY') { merged = u + ' BY'; skip = 1; }
      else if (u === 'INSERT' && n1 === 'INTO') { merged = 'INSERT INTO'; skip = 1; }
      else if (u === 'DELETE' && n1 === 'FROM') { merged = 'DELETE FROM'; skip = 1; }
      else if (u === 'UNION' && n1 === 'ALL') { merged = 'UNION ALL'; skip = 1; }
      else if (['LEFT', 'RIGHT', 'FULL', 'INNER', 'CROSS', 'NATURAL'].includes(u)) {
        if (n1 === 'JOIN') { merged = u + ' JOIN'; skip = 1; }
        else if (n1 === 'OUTER' && n2 === 'JOIN') { merged = u + ' OUTER JOIN'; skip = 2; }
      }
      if (merged) { out.push({ k: 'word', v: merged, up: merged }); i += skip; continue; }
    }
    out.push(t);
  }
  return out;
}

const SQL_UPPER = new Set('SELECT FROM WHERE AND OR NOT NULL IS IN AS ON JOIN LEFT RIGHT INNER OUTER FULL CROSS NATURAL USING GROUP BY ORDER HAVING LIMIT OFFSET UNION ALL DISTINCT INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE ALTER DROP WITH CASE WHEN THEN ELSE END EXISTS BETWEEN LIKE ASC DESC INTERSECT EXCEPT PRIMARY KEY FOREIGN REFERENCES UNIQUE CONSTRAINT OVER PARTITION TOP'.split(' '));
const SQL_SPACE_BEFORE_PAREN = new Set('IN AS ON VALUES EXISTS AND OR NOT WHERE FROM JOIN USING OVER ANY ALL SOME BETWEEN WHEN THEN ELSE SELECT UNION INTERSECT EXCEPT HAVING SET LIKE WITH'.split(' '));
const SQL_BASE_CLAUSES = new Set(['FROM', 'WHERE', 'GROUP BY', 'HAVING', 'ORDER BY', 'LIMIT', 'OFFSET', 'VALUES', 'UNION', 'UNION ALL', 'INTERSECT', 'EXCEPT', 'DELETE FROM', 'INSERT INTO', 'UPDATE']);
const SQL_LIST_END = new Set(['FROM', 'WHERE', 'GROUP BY', 'HAVING', 'ORDER BY', 'LIMIT', 'OFFSET', 'UNION', 'UNION ALL', 'INTERSECT', 'EXCEPT', 'INTO', 'VALUES']);
const isJoinWord = (u) => u === 'JOIN' || /\bJOIN$/.test(u);

function formatSQL(sql) {
  const T = mergeSQLTokens(tokenizeSQL(sql).filter(t => t.k !== 'ws'));
  const IND = '    ';
  const lines = [];
  let cur = '', curIndent = 0, prev = null, noSpace = true, pendingList = null;
  const newFrame = (o) => Object.assign({ inline: false, base: 0, clause: '', listBreak: false, cases: [], between: false, closeIndent: null, listIndent: 0 }, o);
  let stack = [newFrame({})];
  const top = () => stack[stack.length - 1];
  const flush = () => { if (cur !== '') lines.push(IND.repeat(curIndent) + cur); cur = ''; };
  const nl = (ind) => { flush(); curIndent = ind; noSpace = true; };
  const put = (txt, tight) => {
    if (cur === '') cur = txt;
    else if (tight || noSpace) cur += txt;
    else cur += ' ' + txt;
    noSpace = false;
  };
  function hasListCommas(i) {
    let depth = 0;
    for (let j = i + 1; j < T.length; j++) {
      const t = T[j];
      if (t.k === 'op') {
        if (t.v === '(') depth++;
        else if (t.v === ')') { if (depth === 0) return false; depth--; }
        else if (t.v === ',' && depth === 0) return true;
        else if (t.v === ';' && depth === 0) return false;
      } else if (t.k === 'word' && depth === 0 && SQL_LIST_END.has(t.up)) return false;
    }
    return false;
  }

  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    let f = top();
    const isSelMod = t.k === 'word' && (t.up === 'DISTINCT' || t.up === 'ALL' || t.up === 'TOP');
    if (pendingList && !isSelMod && t.k !== 'com') { nl(pendingList.indent); pendingList = null; }

    if (t.k === 'com') {
      put(t.v);
      if (t.v.startsWith('--')) nl(curIndent);
      prev = t; continue;
    }

    if (t.k === 'word') {
      const u = t.up;
      const display = SQL_UPPER.has(u) || u.includes(' ') ? u : t.v;
      if (u === 'SELECT') {
        if (cur !== '') nl(f.base);
        put('SELECT'); f.clause = 'SELECT'; f.between = false;
        f.listBreak = hasListCommas(i);
        if (f.listBreak) { f.listIndent = f.base + 1; pendingList = { indent: f.base + 1 }; }
      } else if (u === 'TOP' && pendingList !== undefined) {
        put('TOP');
        const n = T[i + 1];
        if (n && n.k === 'num') { put(n.v); i++; }
        else if (n && n.k === 'op' && n.v === '(') {
          let j = i + 1, s = '';
          while (j < T.length) { s += T[j].v; if (T[j].k === 'op' && T[j].v === ')') break; j++; }
          put(s); i = j;
        }
      } else if (SQL_BASE_CLAUSES.has(u)) {
        if (cur !== '') nl(f.base);
        put(u); f.clause = u; f.listBreak = false; f.between = false;
        if (u === 'UNION' || u === 'UNION ALL' || u === 'INTERSECT' || u === 'EXCEPT') nl(f.base);
      } else if (isJoinWord(u)) {
        if (cur !== '') nl(f.base);
        put(u); f.clause = 'JOIN';
      } else if (u === 'SET' && (f.clause === 'UPDATE' || f.clause === 'SET' || f.clause === '')) {
        if (cur !== '') nl(f.base);
        put('SET'); f.clause = 'SET';
        f.listBreak = hasListCommas(i);
        if (f.listBreak) { f.listIndent = f.base + 1; pendingList = { indent: f.base + 1 }; }
      } else if (u === 'WITH' && !(T[i + 1] && T[i + 1].k === 'op' && T[i + 1].v === '(') && (cur === '' || f.clause === '')) {
        put('WITH'); f.clause = 'WITH'; f.listBreak = true; f.listIndent = f.base;
      } else if (u === 'ON') {
        put('ON'); f.clause = 'ON';
      } else if (u === 'AND' || u === 'OR') {
        if (u === 'AND' && f.between) { put('AND'); f.between = false; }
        else if (!f.inline && f.cases.length === 0 && (f.clause === 'WHERE' || f.clause === 'HAVING' || f.clause === 'ON')) {
          nl(f.base + 1); put(u);
        } else put(u);
      } else if (u === 'BETWEEN') { f.between = true; put('BETWEEN'); }
      else if (u === 'CASE') { put('CASE'); f.cases.push({ indent: curIndent }); }
      else if ((u === 'WHEN' || u === 'ELSE') && f.cases.length) {
        nl(f.cases[f.cases.length - 1].indent + 1); put(u);
      } else if (u === 'END' && f.cases.length) {
        const c = f.cases.pop(); nl(c.indent); put('END');
      } else if (u === 'CREATE') {
        if (cur !== '') nl(f.base);
        put('CREATE'); f.clause = 'CREATE'; f.createBody = false;
      } else {
        put(display);
      }
      prev = t; continue;
    }

    if (t.k === 'op') {
      const v = t.v;
      if (v === '(') {
        const nx = T[i + 1];
        const isBlock = nx && nx.k === 'word' && (nx.up === 'SELECT' || nx.up === 'WITH');
        const createBody = f.clause === 'CREATE' && !f.createBody && !f.inline;
        const sp = !!prev && ((prev.k === 'op' && (prev.v === ')' || prev.v === ',')) || (prev.k === 'word' && SQL_SPACE_BEFORE_PAREN.has(prev.up))
          || ((f.clause === 'INSERT INTO' || f.clause === 'CREATE') && (prev.k === 'word' || prev.k === 'id')));
        noSpace = !sp;
        put('(');
        noSpace = true;
        if (isBlock) {
          const nb = curIndent + 1;
          stack.push(newFrame({ base: nb, closeIndent: curIndent }));
          nl(nb);
        } else if (createBody) {
          f.createBody = true;
          const nb = curIndent + 1;
          stack.push(newFrame({ base: nb, clause: 'CREATEBODY', listBreak: true, listIndent: nb, closeIndent: curIndent }));
          nl(nb);
        } else {
          stack.push(newFrame({ inline: true, base: f.base, clause: f.clause }));
        }
      } else if (v === ')') {
        if (stack.length > 1) {
          const fr = stack.pop();
          if (fr.closeIndent !== null) { nl(fr.closeIndent); put(')'); } else put(')', true);
        } else put(')', true);
      } else if (v === ',') {
        const f2 = top();
        put(',', true);
        if (!f2.inline && f2.listBreak && f2.cases.length === 0) nl(f2.listIndent);
      } else if (v === ';') {
        put(';', true); flush();
        lines.push('');
        curIndent = 0; noSpace = true;
        stack = [newFrame({})];
      } else if (v === '.' || v === '::') {
        put(v, true); noSpace = true;
      } else {
        put(v);
      }
      prev = t; continue;
    }

    put(t.v);
    prev = t;
  }
  flush();
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

function minifySQL(sql) {
  const toks = tokenizeSQL(sql).filter(t => t.k !== 'ws' && t.k !== 'com');
  const wordy = (t) => t && (t.k === 'word' || t.k === 'num' || t.k === 'str' || t.k === 'id');
  let out = '';
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i], p = toks[i - 1];
    if (p && ((wordy(p) && wordy(t)) || (/[-\/*]$/.test(p.v) && /^[-\/*]/.test(t.v)))) out += ' ';
    out += t.v;
  }
  return out;
}

// ---- JS / TS ----
function tokenizeJS(src) {
  const re = new RegExp([
    '(\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?(?:\\*\\/|(?![\\s\\S])))',
    '(`(?:\\\\[\\s\\S]|[^`\\\\])*`?)',
    '("(?:\\\\.|[^"\\\\\\n])*"?|\'(?:\\\\.|[^\'\\\\\\n])*\'?)',
    '(' + REGEX_LIT.source + ')',
    '(\\s+)',
    '([A-Za-z_$][\\w$]*)',
    '(\\d[\\w.]*)',
    '(\\.\\.\\.|=>|===|!==|\\*\\*=?|\\?\\?=?|\\?\\.|&&=?|\\|\\|=?|[+\\-*\\/%&|^<>!=]=|<<=?|>>>?=?|\\+\\+|--|[\\s\\S])',
  ].join('|'), 'g');
  const toks = [];
  let m;
  while ((m = re.exec(src)) !== null) {
    if (m[1] !== undefined) toks.push({ k: 'com', v: m[1] });
    else if (m[2] !== undefined) toks.push({ k: 'str', v: m[2] });
    else if (m[3] !== undefined) toks.push({ k: 'str', v: m[3] });
    else if (m[4] !== undefined) toks.push({ k: 're', v: m[4] });
    else if (m[5] !== undefined) toks.push({ k: 'ws', v: m[5] });
    else if (m[6] !== undefined) toks.push({ k: 'w', v: m[6] });
    else if (m[7] !== undefined) toks.push({ k: 'n', v: m[7] });
    else toks.push({ k: 'p', v: m[8] });
  }
  return toks;
}

const JS_BINOPS = new Set(['=', '==', '===', '!=', '!==', '<=', '>=', '&&', '||', '??', '+=', '-=', '*=', '/=', '%=', '=>', '&&=', '||=', '??=']);
function formatJS(src) {
  const toks = tokenizeJS(src);
  const S = [];
  let nlc = 0, sp = false;
  for (const t of toks) {
    if (t.k === 'ws') { nlc += (t.v.match(/\n/g) || []).length; sp = true; continue; }
    S.push({ k: t.k, v: t.v, nl: nlc, sp });
    nlc = 0; sp = false;
  }
  const spansLines = (i) => {
    let d = 0;
    for (let j = i; j < S.length; j++) {
      const v = S[j].k === 'p' ? S[j].v : '';
      if (v === '(' || v === '[' || v === '{') d++;
      else if (v === ')' || v === ']' || v === '}') { d--; if (d === 0) return false; }
      if (j > i && S[j].nl > 0) return true;
    }
    return false;
  };
  const IND = '  ';
  const lines = [];
  let cur = '', lineLvl = 0, lvl = 0, pendingBreak = false, parenDepth = 0;
  let sawClass = false, sawFunc = false, prev = null, prevClosedExpanded = false, retType = false, prevOptional = false;
  const stack = [];
  const flush = () => { if (cur.trim() !== '') lines.push(IND.repeat(Math.max(0, lineLvl)) + cur); cur = ''; };

  for (let i = 0; i < S.length; i++) {
    const t = S[i], next = S[i + 1], v = t.v;
    const isP = t.k === 'p';
    const isOpen = isP && (v === '{' || v === '(' || v === '[');
    const isClose = isP && (v === '}' || v === ')' || v === ']');
    let frame = null;
    if (isClose) {
      frame = stack.pop() || {};
      if (frame.inc) lvl--;
      if (v === ')') parenDepth = Math.max(0, parenDepth - 1);
    }
    let breakBefore = t.nl > 0 || pendingBreak || (v === '}' && frame && frame.expanded);
    if (prevClosedExpanded && t.k === 'w' && /^(?:else|catch|finally|while)$/.test(v)) breakBefore = false;
    pendingBreak = false; prevClosedExpanded = false;
    if (breakBefore && cur !== '') {
      flush();
      if (t.nl >= 2 && lines.length && lines[lines.length - 1] !== '') lines.push('');
    } else if (breakBefore && t.nl >= 2 && lines.length && lines[lines.length - 1] !== '') lines.push('');

    const isOptQ = isP && v === '?' && next && next.k === 'p' && next.v === ':';
    if (cur === '') { lineLvl = lvl; cur = v; }
    else {
      let space = t.sp;
      if (!space && prev) {
        const pv = prev.v;
        if (isOptQ || (v === ':' && prevOptional)) space = false;
        else if (pv === ',' || (pv === ';' && parenDepth > 0)) space = true;
        else if (v === '{' && (pv === ')' || pv === '=>' || prev.k === 'w')) space = true;
        else if (pv === '}' && t.k === 'w') space = true;
        else if (JS_BINOPS.has(v) || JS_BINOPS.has(pv)) space = true;
        else if (pv === ':' && !prevOptional) space = true;
        else if (pv === ':' && prevOptional) space = true;
        else if ((v === '?' || pv === '?') && !isOptQ && !prevOptional) space = true;
        else if (v === '(' && prev.k === 'w' && /^(?:if|for|while|switch|catch)$/.test(pv)) space = true;
      }
      cur += (space ? ' ' : '') + v;
    }
    prevOptional = isOptQ;

    if (t.k === 'w') {
      if (/^(?:class|interface|enum|namespace)$/.test(v)) sawClass = true;
      if (v === 'function') sawFunc = true;
    }
    // anotação de tipo de retorno: ") : Tipo {"
    const retTypeNow = retType;
    if (isP && v === ')' && parenDepth === 0) retType = true;
    else if (retType && !(isP && /^[:.<>\[\]|&,]$/.test(v)) && t.k !== 'w') retType = false;

    if (isOpen) {
      const hug = next && next.nl === 0 && next.k === 'p' && /^[{(\[]$/.test(next.v);
      if (v === '{') {
        const blockLike = parenDepth === 0 && prev && ((prev.k === 'p' && (prev.v === ')' || prev.v === '=>'))
          || (prev.k === 'w' && /^(?:else|try|finally|do)$/.test(prev.v)) || sawClass || sawFunc || (retTypeNow && prev && prev.k === 'w'));
        const empty = next && next.k === 'p' && next.v === '}';
        const expanded = !empty && (blockLike || (next && next.nl > 0));
        stack.push({ expanded, inc: true });
        lvl++;
        if (expanded) pendingBreak = true;
        sawClass = false; sawFunc = false; retType = false;
      } else {
        if (v === '(') parenDepth++;
        const inc = !hug && spansLines(i);
        stack.push({ inc }); if (inc) lvl++;
      }
    }
    if (isP && v === ';' && parenDepth === 0) {
      if (!(next && next.k === 'com' && next.nl === 0)) pendingBreak = true;
      sawClass = false; sawFunc = false;
    }
    if (isP && v === '}') {
      if (frame && frame.expanded) {
        const nextIsElse = next && next.k === 'w' && /^(?:else|catch|finally|while)$/.test(next.v);
        const joins = nextIsElse || (next && next.k === 'p' && /^[),;.\]]$/.test(next.v));
        if (nextIsElse) prevClosedExpanded = true;
        if (!joins) pendingBreak = true;
      }
      sawClass = false; sawFunc = false;
    }
    if (t.k === 'com' && v.startsWith('//')) pendingBreak = true;
    prev = t;
  }
  flush();
  let out = lines.join('\n');
  if (/\n$/.test(src)) out += '\n';
  return out;
}

function minifyJS(src) {
  const toks = tokenizeJS(src);
  const S = [];
  let nlc = 0, ws = false;
  for (const t of toks) {
    if (t.k === 'ws') { nlc += (t.v.match(/\n/g) || []).length; ws = true; continue; }
    if (t.k === 'com') { if (t.v.startsWith('//')) nlc = Math.max(nlc, 1); ws = true; continue; }
    S.push({ k: t.k, v: t.v, nl: nlc, ws });
    nlc = 0; ws = false;
  }
  let out = '';
  for (let i = 0; i < S.length; i++) {
    const t = S[i], p = S[i - 1];
    if (p) {
      const pe = p.v[p.v.length - 1], ts = t.v[0];
      const joinStart = /^[{(\[,;:]$/.test(p.v);
      const joinEnd = /^[})\].,;:]/.test(t.v);
      if (t.nl > 0 && !joinStart && !joinEnd) out += '\n';
      else if (t.ws || t.nl > 0) {
        const wordy = (c) => /[\w$]/.test(c);
        if ((wordy(pe) && wordy(ts)) || (p.k === 'w' && t.k === 're') || (pe === '+' && ts === '+') || (pe === '-' && ts === '-')
          || (pe === '/' && ts === '/') || (p.k === 'n' && ts === '.')) out += ' ';
      }
    }
    out += t.v;
  }
  return out;
}

// ---- CSS ----
const CSS_TOKEN = /(\/\*[\s\S]*?(?:\*\/|(?![\s\S])))|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(url\([^)"']*\))|([{};])|([\s\S])/g;
function formatCSS(src) {
  const re = new RegExp(CSS_TOKEN.source, 'g');
  const IND = '  ';
  const lines = [];
  let depth = 0, buf = '', m;
  const push = (s) => lines.push(IND.repeat(depth) + s);
  const flushDecl = (semi) => {
    let s = buf.replace(/\s+/g, ' ').trim(); buf = '';
    if (!s) return;
    if (!s.startsWith('@')) s = s.replace(/^([^:]+?)\s*:\s*/, '$1: ');
    push(s + (semi ? ';' : ''));
  };
  while ((m = re.exec(src)) !== null) {
    if (m[1] !== undefined) {
      if (buf.trim() === '') {
        m[1].split('\n').forEach((l, idx) => push(idx === 0 ? l.trim() : ' ' + l.trim()));
        buf = '';
      } else buf += m[1];
    } else if (m[4] !== undefined) {
      const c = m[4];
      if (c === '{') {
        const sel = buf.replace(/\s+/g, ' ').trim(); buf = '';
        if (sel.startsWith('@')) push(sel + ' {');
        else {
          const parts = sel.split(/\s*,\s*(?![^(\[]*[)\]])/);
          parts.forEach((p, idx) => push(p + (idx < parts.length - 1 ? ',' : ' {')));
        }
        depth++;
      } else if (c === '}') {
        flushDecl(true);
        depth = Math.max(0, depth - 1);
        push('}');
        if (depth === 0) lines.push('');
      } else flushDecl(true);
    } else buf += m[0];
  }
  flushDecl(false);
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  let out = lines.join('\n');
  if (/\n$/.test(src)) out += '\n';
  return out;
}

function minifyCSS(src) {
  const re = new RegExp(CSS_TOKEN.source, 'g');
  let out = '', pendingSpace = false, m;
  while ((m = re.exec(src)) !== null) {
    if (m[1] !== undefined) continue;
    const tok = m[0];
    if (m[5] !== undefined && /\s/.test(tok)) { pendingSpace = true; continue; }
    if (pendingSpace && out && !/[{};,]$/.test(out) && !/^[{};,]/.test(tok)) out += ' ';
    pendingSpace = false;
    if (tok === '}' && out.endsWith(';')) out = out.slice(0, -1);
    out += tok;
  }
  return out;
}

// ---- HTML / XML ----
const VOID_TAGS = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const RAW_TAGS = new Set(['script', 'style', 'textarea', 'pre']);
function tokenizeMarkup(src, isHtml) {
  const tagRe = /<(?:!--[\s\S]*?-->|!\[CDATA\[[\s\S]*?\]\]>|[!?][^>]*>|\/?[A-Za-z][\w:.-]*(?:"[^"]*"|'[^']*'|[^'">])*>)/y;
  const toks = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt === -1) { toks.push({ k: 'text', v: src.slice(i) }); break; }
    if (lt > i) toks.push({ k: 'text', v: src.slice(i, lt) });
    tagRe.lastIndex = lt;
    const m = tagRe.exec(src);
    if (!m) { toks.push({ k: 'text', v: '<' }); i = lt + 1; continue; }
    const raw = m[0];
    i = lt + raw.length;
    if (raw.startsWith('<!--')) toks.push({ k: 'comment', v: raw });
    else if (raw.startsWith('<![CDATA[') || raw[1] === '!' || raw[1] === '?') toks.push({ k: 'decl', v: raw });
    else {
      const nm = /^<\/?([A-Za-z][\w:.-]*)/.exec(raw)[1];
      const name = isHtml ? nm.toLowerCase() : nm;
      if (raw[1] === '/') toks.push({ k: 'close', v: raw, name });
      else if (/\/>$/.test(raw) || (isHtml && VOID_TAGS.has(name))) toks.push({ k: 'self', v: raw, name });
      else {
        toks.push({ k: 'open', v: raw, name });
        if (isHtml && RAW_TAGS.has(name)) {
          const closeRe = new RegExp('</' + name + '\\s*>', 'i');
          const rest = src.slice(i);
          const cm = closeRe.exec(rest);
          const inner = cm ? rest.slice(0, cm.index) : rest;
          if (inner) toks.push({ k: 'raw', v: inner, name });
          i += inner.length;
        }
      }
    }
  }
  return toks;
}

function dedentBlock(s) {
  const ls = s.replace(/\r\n?/g, '\n').split('\n');
  while (ls.length && !ls[0].trim()) ls.shift();
  while (ls.length && !ls[ls.length - 1].trim()) ls.pop();
  const ind = Math.min.apply(null, ls.filter(l => l.trim()).map(l => /^\s*/.exec(l)[0].length).concat([Infinity]));
  return ls.map(l => l.slice(isFinite(ind) ? ind : 0));
}

const INLINE_TAGS = new Set('a b i u em strong span code small sub sup mark abbr label kbd var cite q s del ins br img'.split(' '));
function tryInlineRun(T, i, isHtml) {
  const t = T[i];
  let depth = 0, parts = '';
  for (let j = i; j < T.length; j++) {
    const x = T[j];
    if (x.k === 'text') parts += x.v.replace(/\s+/g, ' ');
    else if (x.k === 'open' || x.k === 'close' || x.k === 'self') {
      if (j > i && x.name !== t.name && !(isHtml && INLINE_TAGS.has(x.name))) return null;
      if (x.name === t.name) {
        if (x.k === 'open') depth++;
        else if (x.k === 'close') depth--;
      }
      parts += x.v;
      if (x.k === 'close' && x.name === t.name && depth === 0) { const line = parts.replace(/\s+</g, ' <').trim(); return line.length <= 120 ? { line, end: j } : null; }
    } else return null;
  }
  return null;
}

function formatMarkup(src, isHtml) {
  const T = tokenizeMarkup(src, isHtml);
  const IND = '  ';
  const lines = [];
  let depth = 0;
  const push = (s) => lines.push(IND.repeat(depth) + s);
  for (let i = 0; i < T.length; i++) {
    const t = T[i];
    if (t.k === 'text') {
      const s = t.v.replace(/\s+/g, ' ').trim();
      if (s) push(s);
    } else if (t.k === 'comment' || t.k === 'decl' || t.k === 'self') {
      t.v.trim().split('\n').forEach((l, idx) => push(idx === 0 ? l.trim() : l.replace(/\s+$/, '')));
    } else if (t.k === 'open') {
      if (isHtml && (t.name === 'pre' || t.name === 'textarea')) {
        let j = i + 1, inner = '';
        if (T[j] && T[j].k === 'raw') { inner = T[j].v; j++; }
        if (T[j] && T[j].k === 'close' && T[j].name === t.name) { push(t.v + inner + T[j].v); i = j; continue; }
      }
      if (isHtml && (t.name === 'script' || t.name === 'style') && T[i + 1] && T[i + 1].k === 'raw') {
        const closeTok = T[i + 2] && T[i + 2].k === 'close' && T[i + 2].name === t.name ? T[i + 2] : null;
        let body = T[i + 1].v, formatted = null;
        const isJsType = t.name === 'script' && !/type\s*=\s*["']?(?!module|text\/javascript|application\/javascript)/i.test(t.v);
        try {
          if (t.name === 'style') formatted = formatCSS(body).split('\n');
          else if (isJsType) formatted = formatJS(body).split('\n');
        } catch (e) { formatted = null; }
        if (!formatted) formatted = dedentBlock(body);
        push(t.v);
        depth++;
        formatted.forEach(l => { if (l.trim()) push(l); });
        depth--;
        push(closeTok ? closeTok.v : '</' + t.name + '>');
        i += closeTok ? 2 : 1;
        continue;
      }
      const il = tryInlineRun(T, i, isHtml);
      if (il) { push(il.line); i = il.end; continue; }
      push(t.v);
      depth++;
    } else if (t.k === 'close') {
      depth = Math.max(0, depth - 1);
      push(t.v);
    } else if (t.k === 'raw') {
      dedentBlock(t.v).forEach(l => { if (l.trim()) push(l); });
    }
  }
  let out = lines.join('\n');
  if (/\n$/.test(src)) out += '\n';
  return out;
}

function minifyMarkup(src, isHtml) {
  const T = tokenizeMarkup(src, isHtml);
  let out = '';
  for (const t of T) {
    if (t.k === 'comment') continue;
    if (t.k === 'text') {
      if (!t.v.trim()) { if (!/\n/.test(t.v) && t.v.length) out += ' '; continue; }
      out += t.v.replace(/\s+/g, ' ');
    } else if (t.k === 'raw') out += t.v;
    else out += t.v;
  }
  return out.trim();
}

// ---- YAML / Markdown / Texto ----
function formatLoose(src, lang) {
  let s = String(src).replace(/\r\n?/g, '\n');
  s = s.split('\n').map(l => {
    let line = l;
    if (lang === 'markdown') line = line.replace(/(?<! ) ?[ \t]+$/g, (m0) => (/^ {2}$/.test(m0) ? m0 : ''));
    else line = line.replace(/[ \t]+$/g, '');
    if (lang === 'yaml') line = line.replace(/^\t+/, (t0) => '  '.repeat(t0.length));
    return line;
  }).join('\n');
  s = s.replace(/\n{3,}/g, '\n\n').replace(/^\n+/, '');
  return s.replace(/\s+$/, '') + '\n';
}

function formatCode(lang, text) {
  const src = String(text == null ? '' : text);
  switch (lang) {
    case 'sql': return formatSQL(src);
    case 'javascript': case 'typescript': return formatJS(src);
    case 'css': return formatCSS(src);
    case 'html': return formatMarkup(src, true);
    case 'xml': return formatMarkup(src, false);
    case 'yaml': case 'markdown': case 'text': return formatLoose(src, lang);
    default: return src;
  }
}

function minifyCode(lang, text) {
  const src = String(text == null ? '' : text);
  switch (lang) {
    case 'sql': return minifySQL(src);
    case 'javascript': case 'typescript': return minifyJS(src);
    case 'css': return minifyCSS(src);
    case 'html': return minifyMarkup(src, true);
    case 'xml': return minifyMarkup(src, false);
    default: throw new Error('Minificar não se aplica a ' + langLabel(lang));
  }
}

// ============ DIFF POR LINHA ============
function splitLines(text) {
  const t = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  const ls = t.split('\n');
  if (t.endsWith('\n') && ls.length > 1) ls.pop();
  return ls;
}

function myers(A, B) {
  const N = A.length, M = B.length;
  if (!N && !M) return [];
  if (!N) return B.map((_, j) => ({ t: 'add', b: j }));
  if (!M) return A.map((_, i) => ({ t: 'del', a: i }));
  const MAX = N + M, off = MAX + 1;
  const v = new Int32Array(2 * MAX + 3);
  const trace = [];
  const LIMIT = Math.min(MAX, 4000);
  for (let d = 0; d <= LIMIT; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x;
      if (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) x = v[off + k + 1];
      else x = v[off + k - 1] + 1;
      let y = x - k;
      while (x < N && y < M && A[x] === B[y]) { x++; y++; }
      v[off + k] = x;
      if (x >= N && y >= M) return backtrack(trace, N, M, d);
    }
  }
  return null;
}
function backtrack(trace, N, M, D) {
  let x = N, y = M;
  const ops = [];
  for (let d = D; d > 0; d--) {
    const vv = trace[d];
    const get = (k) => vv[k + d + 1];
    const k = x - y;
    let prevK;
    if (k === -d || (k !== d && get(k - 1) < get(k + 1))) prevK = k + 1; else prevK = k - 1;
    const prevX = get(prevK), prevY = prevX - prevK;
    while (x > prevX && y > prevY) { x--; y--; ops.push({ t: 'eq', a: x, b: y }); }
    if (x === prevX) { y--; ops.push({ t: 'add', b: y }); } else { x--; ops.push({ t: 'del', a: x }); }
  }
  while (x > 0 && y > 0) { x--; y--; ops.push({ t: 'eq', a: x, b: y }); }
  return ops.reverse();
}

function diffLines(aLines, bLines, ignoreWs) {
  const key = ignoreWs ? (l) => l.replace(/\s+/g, ' ').trim() : (l) => l;
  const ak = aLines.map(key), bk = bLines.map(key);
  let start = 0;
  while (start < ak.length && start < bk.length && ak[start] === bk[start]) start++;
  let ea = ak.length, eb = bk.length;
  while (ea > start && eb > start && ak[ea - 1] === bk[eb - 1]) { ea--; eb--; }
  const ops = [];
  for (let i = 0; i < start; i++) ops.push({ t: 'eq', a: i, b: i });
  let mid = myers(ak.slice(start, ea), bk.slice(start, eb));
  if (mid === null) {
    mid = [];
    for (let i = 0; i < ea - start; i++) mid.push({ t: 'del', a: i });
    for (let j = 0; j < eb - start; j++) mid.push({ t: 'add', b: j });
  }
  for (const o of mid) {
    if (o.t === 'eq') ops.push({ t: 'eq', a: o.a + start, b: o.b + start });
    else if (o.t === 'del') ops.push({ t: 'del', a: o.a + start });
    else ops.push({ t: 'add', b: o.b + start });
  }
  const tailA = ak.length - ea;
  for (let i = 0; i < tailA; i++) ops.push({ t: 'eq', a: ea + i, b: eb + i });
  return ops;
}

function buildRows(aLines, bLines, ops) {
  const rows = [];
  let i = 0;
  while (i < ops.length) {
    const o = ops[i];
    if (o.t === 'eq') {
      rows.push({ type: 'eq', aNo: o.a + 1, bNo: o.b + 1, aText: aLines[o.a], bText: bLines[o.b] });
      i++; continue;
    }
    const dels = [], adds = [];
    while (i < ops.length && ops[i].t !== 'eq') { (ops[i].t === 'del' ? dels : adds).push(ops[i]); i++; }
    const pairs = Math.min(dels.length, adds.length);
    for (let k = 0; k < pairs; k++) rows.push({ type: 'chg', aNo: dels[k].a + 1, bNo: adds[k].b + 1, aText: aLines[dels[k].a], bText: bLines[adds[k].b] });
    for (let k = pairs; k < dels.length; k++) rows.push({ type: 'del', aNo: dels[k].a + 1, aText: aLines[dels[k].a] });
    for (let k = pairs; k < adds.length; k++) rows.push({ type: 'add', bNo: adds[k].b + 1, bText: bLines[adds[k].b] });
  }
  return rows;
}

function splitHtmlLines(html) {
  const lines = [];
  const stack = [];
  let cur = '';
  const re = /(<span class="[^"]*">)|(<\/span>)|(\n)|([^<\n]+)/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (m[1] !== undefined) { stack.push(m[1]); cur += m[1]; }
    else if (m[2] !== undefined) { stack.pop(); cur += m[2]; }
    else if (m[3] !== undefined) { cur += '</span>'.repeat(stack.length); lines.push(cur); cur = stack.join(''); }
    else cur += m[4];
  }
  lines.push(cur);
  return lines;
}

function highlightLines(text, lang) {
  const t = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  const ls = splitHtmlLines(highlightCode(t, lang));
  if (t.endsWith('\n') && ls.length > 1) ls.pop();
  return ls;
}

function markInHtml(html, s, e) {
  if (e <= s) return html;
  let out = '', pos = 0, open = false, m;
  const re = /<[^>]+>|&(?:amp|lt|gt);|[\s\S]/g;
  while ((m = re.exec(html)) !== null) {
    const tok = m[0];
    if (tok[0] === '<') { out += open ? '</mark>' + tok + '<mark>' : tok; continue; }
    if (open && pos === e) { out += '</mark>'; open = false; }
    if (!open && pos === s) { out += '<mark>'; open = true; }
    out += tok; pos++;
  }
  if (open) out += '</mark>';
  return out;
}

function createLineDiff(aText, bText, lang, opts) {
  opts = opts || {};
  const aLines = splitLines(aText), bLines = splitLines(bText);
  const ops = diffLines(aLines, bLines, !!opts.ignoreWs);
  const rows = buildRows(aLines, bLines, ops);
  const aHl = highlightLines(aText, lang), bHl = highlightLines(bText, lang);
  const stats = { added: 0, removed: 0, changed: 0, equal: 0 };
  rows.forEach(r => {
    if (r.type === 'add') stats.added++;
    else if (r.type === 'del') stats.removed++;
    else if (r.type === 'chg') stats.changed++;
    else stats.equal++;
  });

  function cell(side, no, html) {
    if (no === undefined) return '<div class="ldiff-cell ldiff-' + side + ' ldiff-empty"><span class="ldiff-no"></span><span class="ldiff-code">&nbsp;</span></div>';
    return '<div class="ldiff-cell ldiff-' + side + '"><span class="ldiff-no">' + no + '</span><span class="ldiff-code">' + (html === '' ? '&nbsp;' : html) + '</span></div>';
  }
  function rowHTML(r) {
    let ah = r.aNo !== undefined ? (aHl[r.aNo - 1] || '') : '';
    let bh = r.bNo !== undefined ? (bHl[r.bNo - 1] || '') : '';
    if (r.type === 'chg') {
      const a = r.aText, b = r.bText;
      let p = 0;
      while (p < a.length && p < b.length && a[p] === b[p]) p++;
      let s = 0;
      while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
      ah = markInHtml(ah, p, a.length - s);
      bh = markInHtml(bh, p, b.length - s);
    }
    return '<div class="ldiff-row ldiff-' + r.type + '">' + cell('a', r.aNo, ah) + cell('b', r.bNo, bh) + '</div>';
  }
  function rangeHTML(from, to) {
    let s = '';
    for (let i = from; i < to; i++) s += rowHTML(rows[i]);
    return s;
  }
  function html(context) {
    const ctx = context === undefined ? 3 : context;
    const n = rows.length;
    const keep = new Uint8Array(n);
    if (ctx === Infinity) keep.fill(1);
    else {
      for (let i = 0; i < n; i++) {
        if (rows[i].type !== 'eq') for (let j = Math.max(0, i - ctx); j <= Math.min(n - 1, i + ctx); j++) keep[j] = 1;
      }
    }
    let out = '<div class="ldiff">';
    let i = 0;
    while (i < n) {
      if (keep[i]) { out += rowHTML(rows[i]); i++; continue; }
      let j = i;
      while (j < n && !keep[j]) j++;
      if (j - i <= 1) { out += rowHTML(rows[i]); i++; continue; }
      out += '<div class="ldiff-fold" data-from="' + i + '" data-to="' + j + '" title="Clique para expandir">⋯ ' + (j - i) + ' linhas sem alterações</div>';
      i = j;
    }
    return out + '</div>';
  }
  return { rows, stats, html, rangeHTML, identical: stats.added + stats.removed + stats.changed === 0 };
}

export {
  LANGS,
  langInfo,
  langLabel,
  langExt,
  langFromFilename,
  detectLanguage,
  highlightCode,
  formatCode,
  minifyCode,
  formatSQL,
  formatJS,
  formatCSS,
  formatMarkup,
  splitLines,
  diffLines,
  buildRows,
  highlightLines,
  markInHtml,
  splitHtmlLines,
  createLineDiff,
  esc,
}
