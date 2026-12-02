// ---------------------------------------------------------------
// Information page: read info/information.md, convert it to HTML
// with marked.js, and put every "## Heading" in its own card.
// ---------------------------------------------------------------

const INFO_DIR = "info/";

async function initInformation() {
  const main = document.querySelector("main");
  let markdown;
  try {
    const response = await fetch(INFO_DIR + "information.md");
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    markdown = await response.text();
  } catch (err) {
    main.innerHTML = "";
    const section = document.createElement("section");
    section.textContent = "Could not load the information text: " + err.message;
    main.appendChild(section);
    return;
  }

  // Drop <!-- comments --> so examples in them are not treated as citations
  markdown = markdown.replace(/<!--[\s\S]*?-->/g, "");

  // Take the LaTeX formulas out before converting the Markdown,
  // otherwise marked.js reads e.g. "_" and "\\" as Markdown formatting
  const { text, formulas } = protectMath(markdown);

  // Replace [@key] citations with numbers and collect the cited works
  const bibliography = await loadBibliography();
  const { text: citedText, cited } = replaceCitations(text, bibliography);

  // Convert Markdown to HTML in a temporary element, then put the formulas back
  const temp = document.createElement("div");
  temp.innerHTML = restoreMath(marked.parse(citedText), formulas);

  // Add a "References" card with the cited works, in order of first citation
  if (cited.length > 0) {
    temp.insertAdjacentHTML("beforeend", referenceListHtml(cited));
  }

  // Image and link paths in the .md file are relative to info/,
  // so rewrite them to work from information.html
  temp.querySelectorAll("img[src]").forEach(img => {
    img.setAttribute("src", fixPath(img.getAttribute("src")));
  });
  temp.querySelectorAll("a[href]").forEach(a => {
    a.setAttribute("href", fixPath(a.getAttribute("href")));
  });

  // Group the content into cards: a new <section> at every <h2>
  main.innerHTML = "";
  let section = null;
  Array.from(temp.childNodes).forEach(node => {
    if (node.nodeName === "H2" || section === null) {
      section = document.createElement("section");
      main.appendChild(section);
    }
    section.appendChild(node);
  });

  // Let MathJax typeset the formulas (see the config in information.html)
  await MathJax.startup.promise;
  await MathJax.typesetPromise([main]);
}

// Formulas that are protected from the Markdown converter:
// $$...$$, \[...\], \begin{...}...\end{...} (display) and $...$, \(...\) (inline).
// Inline $...$ must not start or end with a space, so "$5 and $10" stays text.
const MATH_PATTERN = new RegExp([
  /\$\$[\s\S]+?\$\$/.source,
  /\\\[[\s\S]+?\\\]/.source,
  /\\begin\{([a-z]+\*?)\}[\s\S]+?\\end\{\1\}/.source,
  /\\\([\s\S]+?\\\)/.source,
  /\$(?=\S)(?:\\\$|[^$\n])+?(?<=\S)\$/.source,
].join("|"), "g");

function protectMath(markdown) {
  const formulas = [];
  const text = markdown.replace(MATH_PATTERN, match => {
    formulas.push(match);
    return `MATHFORMULA${formulas.length - 1}END`;
  });
  return { text, formulas };
}

function restoreMath(html, formulas) {
  return html.replace(/MATHFORMULA(\d+)END/g, (_, i) => escapeHtml(formulas[i]));
}

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// ---- Citations ----------------------------------------------------
// info/references.bib is read with citation.js; in the text, cite with
// [@key] or [@key1; @key2]. Works get numbers in order of first citation.

// Returns a Map from BibTeX key to entry, or an empty Map if there is no .bib
async function loadBibliography() {
  const entries = new Map();
  let bibText;
  try {
    const response = await fetch(INFO_DIR + "references.bib");
    if (!response.ok) return entries;
    bibText = await response.text();
  } catch (err) {
    return entries;
  }
  try {
    const Cite = require("citation-js");
    new Cite(bibText).data.forEach(entry => entries.set(entry.id, entry));
  } catch (err) {
    console.error("Could not read info/references.bib:", err);
  }
  return entries;
}

function replaceCitations(text, bibliography) {
  const numbers = new Map();   // key -> reference number
  const cited = [];            // entries in order of first citation

  const result = text.replace(/\[(@[^\]]+)\]/g, (match, inside) => {
    const keys = inside.split(/[;,]/).map(k => k.trim().replace(/^@/, "")).filter(Boolean);
    const parts = keys.map(key => {
      if (!bibliography.has(key)) {
        console.warn(`Citation key "${key}" is not in info/references.bib`);
        return { n: Infinity, html: `<span class="cite-missing" title="Not in references.bib">?${escapeHtml(key)}</span>` };
      }
      if (!numbers.has(key)) {
        cited.push(bibliography.get(key));
        numbers.set(key, cited.length);
      }
      const n = numbers.get(key);
      return { n, html: `<a href="#ref-${n}">${n}</a>` };
    });
    return `<span class="cite">[${joinNumbers(parts)}]</span>`;
  });
  return { text: result, cited };
}

// Sort the numbers and write runs of three or more as a range: [1–3, 5]
function joinNumbers(parts) {
  parts.sort((a, b) => a.n - b.n);
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    let j = i;
    while (j + 1 < parts.length && parts[j + 1].n === parts[j].n + 1) j++;
    if (j - i >= 2) {
      out.push(`${parts[i].html}–${parts[j].html}`);
      i = j;
    } else {
      out.push(parts[i].html);
    }
  }
  return out.join(", ");
}

// The References card: each work formatted in APA style, numbered 1, 2, 3...
function referenceListHtml(cited) {
  const Cite = require("citation-js");
  const items = cited.map((entry, i) => {
    let html;
    try {
      const formatted = new Cite(entry).format("bibliography", {
        format: "html", template: "apa", lang: "en-US",
      });
      const div = document.createElement("div");
      div.innerHTML = formatted;
      const cslEntry = div.querySelector(".csl-entry");
      html = cslEntry ? cslEntry.innerHTML : formatted;
    } catch (err) {
      html = escapeHtml(entry.title || entry.id);
    }
    // Make DOI and web addresses clickable
    if (!html.includes("<a ")) {
      html = html.replace(/(https?:\/\/[^\s<]+[^\s<.,;])/g, '<a href="$1">$1</a>');
    }
    return `<li id="ref-${i + 1}">${html}</li>`;
  });
  return `<h2>References</h2><ol class="references">${items.join("")}</ol>`;
}

// Leave absolute URLs (http:, https:, mailto:, #anchor, /root) alone
function fixPath(path) {
  if (/^([a-z]+:|#|\/)/i.test(path)) return path;
  return INFO_DIR + path;
}

initInformation();
