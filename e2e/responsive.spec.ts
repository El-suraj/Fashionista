// Responsiveness check: every screen at six widths, from a small Android phone to a desktop.
//
//   pnpm test:responsive      prepares the test project, builds, runs this file only
//
// Fails when a page scrolls sideways, when text spills out of its box (as "Embroidery" did
// on the category cards) or when a word is split across lines. Small tap targets are warnings.
// Every page × width is screenshotted into responsive-report/index.html for the manual review.
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Browser } from "@playwright/test";
import { AMAKA, MODERATOR, signIn, testDb } from "./helpers";

const WIDTHS = [
  { width: 320, height: 640, label: "Small phone" },
  { width: 360, height: 780, label: "Android phone" },
  { width: 390, height: 844, label: "iPhone" },
  { width: 768, height: 1024, label: "Tablet" },
  { width: 1024, height: 768, label: "Small laptop" },
  { width: 1440, height: 900, label: "Desktop" },
];

type Role = "guest" | "maker" | "moderator";
interface Screen {
  name: string;
  /** Pages for one post need a real one from the test data. */
  path: (post: { id: string; slug: string }) => string;
  role: Role;
}

const SCREENS: Screen[] = [
  { name: "Home feed", path: () => "/", role: "guest" },
  { name: "Home, filtered", path: () => "/?tab=embroidery&city=Abuja", role: "guest" },
  { name: "Search", path: () => "/search", role: "guest" },
  { name: "Search results", path: () => "/search?q=lace", role: "guest" },
  { name: "Post", path: (p) => `/l/${p.slug}`, role: "guest" },
  { name: "Maker page", path: () => `/m/${AMAKA.handle}`, role: "guest" },
  { name: "Sign in", path: () => "/signin", role: "guest" },
  { name: "Help", path: () => "/help", role: "guest" },
  { name: "Not found", path: () => "/l/nothinghere123", role: "guest" },
  { name: "Studio", path: () => "/studio", role: "maker" },
  { name: "Post editor", path: (p) => `/studio/posts/${p.id}`, role: "maker" },
  { name: "Studio profile", path: () => "/studio/profile", role: "maker" },
  { name: "Review desk", path: () => "/moderation", role: "moderator" },
];
interface Problem {
  kind: string;
  where: string;
  detail: string;
}
interface Result {
  screen: string;
  path: string;
  width: number;
  label: string;
  shot: string;
  full: string;
  problems: Problem[];
  warnings: Problem[];
}

const OUT = "responsive-report";
const results: Result[] = [];
const sessions: Partial<Record<Role, Awaited<ReturnType<Awaited<ReturnType<Browser["newContext"]>>["storageState"]>>>> = {};
let post: { id: string; slug: string };

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ browser }) => {
  const db = testDb();
  try {
    [post] = await db<{ id: string; slug: string }[]>`
      select l.id, l.slug from listings l join maker_profiles p on p.id = l.maker_id
      where p.handle = ${AMAKA.handle} and l.status = 'published' order by l.published_at desc limit 1`;
    if (!post) throw new Error("No live post for the demo maker. Run pnpm e2e:prepare.");
  } finally {
    await db.end();
  }
  // Sign in once per role and reuse the cookies at every width.
  for (const [role, email, next] of [
    ["maker", AMAKA.email, "/studio"],
    ["moderator", MODERATOR.email, "/moderation"],
  ] as const) {
    const context = await browser.newContext();
    const page = await context.newPage();
    await signIn(page, email, next);
    sessions[role] = await context.storageState();
    await context.close();
  }
  mkdirSync(`${OUT}/shots`, { recursive: true });
});

test.afterAll(() => {
  writeFileSync(`${OUT}/index.html`, contactSheet(results));
  writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
});

// One test per screen, every width.
for (const screen of SCREENS) {
  test(`responsive: ${screen.name}`, async ({ browser }) => {
    const path = screen.path(post);
    for (const w of WIDTHS) {
      const context = await browser.newContext({
        viewport: { width: w.width, height: w.height },
        deviceScaleFactor: 1,
        isMobile: w.width < 1024,
        hasTouch: w.width < 1024,
        storageState: screen.role === "guest" ? undefined : sessions[screen.role],
      });
      const page = await context.newPage();
      try {
        await page.goto(path, { waitUntil: "load" });
        await settle(page);
        const { problems, warnings } = await page.evaluate(audit);
        // The first screen exactly as a visitor sees it, then the whole page. Fixed bars (the
        // bottom nav) are hidden for the whole-page shot, or they'd be drawn across its middle.
        const shot = `shots/${slug(screen.name)}-${w.width}.jpg`;
        const full = `shots/${slug(screen.name)}-${w.width}-full.jpg`;
        await page.screenshot({ path: `${OUT}/${shot}`, type: "jpeg", quality: 75 });
        await page.evaluate(() => {
          for (const el of document.querySelectorAll<HTMLElement>("body *")) {
            if (getComputedStyle(el).position === "fixed") el.style.visibility = "hidden";
          }
        });
        await page.screenshot({ path: `${OUT}/${full}`, fullPage: true, type: "jpeg", quality: 65 });
        results.push({ screen: screen.name, path, width: w.width, label: w.label, shot, full, problems, warnings });
        for (const p of problems) {
          test.info().annotations.push({ type: `${w.width}px ${p.kind}`, description: `${p.where} (${p.detail})` });
        }
      } finally {
        await context.close();
      }
    }
  });
}

// Screens only record what they find, so a problem on one never stops the others being
// checked. This last test fails with the full list.
test("responsive: nothing sticks out at any width", () => {
  const found = results.flatMap((r) => r.problems.map((p) => `${r.screen} at ${r.width}px (${r.label}): ${p.kind}: ${p.where} (${p.detail})`));
  expect(found, `See ${OUT}/index.html for screenshots`).toEqual([]);
});

/** Waits for loaders, fonts and lazy photos, so the check and the screenshot see the real page. */
async function settle(page: import("@playwright/test").Page) {
  // Studio pages and the review desk fetch their data after the page loads; their loaders
  // are role="status" with the tape-measure graphic in them.
  await page
    .waitForFunction(() => ![...document.querySelectorAll("[role=status]")].some((e) => e.querySelector("svg") && e.getBoundingClientRect().width > 0), null, {
      timeout: 30_000,
    })
    .catch(() => {});
  await page.evaluate(async () => {
    await document.fonts.ready;
    const step = innerHeight * 0.8;
    for (let y = 0; y < document.documentElement.scrollHeight && y < 12_000; y += step) {
      scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    scrollTo(0, 0);
    await Promise.all(
      [...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => ((i.onload = r), (i.onerror = r), setTimeout(r, 5000)))),
    );
  });
  await page.waitForTimeout(300);
}

/** Runs in the page. Returns what sticks out, described in words a reviewer can find. */
function audit(): { problems: Problem[]; warnings: Problem[] } {
  const problems: Problem[] = [];
  const warnings: Problem[] = [];
  const vw = document.documentElement.clientWidth;

  const describe = (el: Element) => {
    const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
    const label = el.getAttribute("aria-label");
    const tag = el.tagName.toLowerCase();
    return `${tag}${label ? ` "${label}"` : text ? ` "${text}"` : ""}`;
  };
  const style = (el: Element) => getComputedStyle(el);
  // Inside a box that scrolls or clips sideways on purpose (photo carousels, chip rows).
  const insideScroller = (el: Element) => {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      if (/(auto|scroll|hidden|clip)/.test(style(a).overflowX)) return true;
    }
    return false;
  };
  const hidden = (el: Element) => {
    for (let a: Element | null = el; a && a !== document.body; a = a.parentElement) {
      const s = style(a);
      if (s.display === "none" || s.visibility === "hidden" || s.clip !== "auto" || s.clipPath !== "none") return true;
      if (s.position === "absolute" && a.getBoundingClientRect().width <= 1) return true; // sr-only
    }
    return false;
  };

  // 1. The page itself must not scroll sideways.
  const extra = document.documentElement.scrollWidth - vw;
  if (extra > 1) {
    const culprits = [...document.body.querySelectorAll("*")]
      .filter((el) => el.getBoundingClientRect().right > vw + 1 && !insideScroller(el) && !hidden(el))
      .filter((el, _, all) => !all.some((o) => o !== el && el.contains(o))) // deepest only
      .slice(0, 5);
    problems.push({
      kind: "Page scrolls sideways",
      where: culprits.map(describe).join("; ") || "unknown element",
      detail: `${extra}px wider than the screen`,
    });
  }

  // 2. Text must stay inside its box (unless the box deliberately truncates it).
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set<Element>();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim()) continue;
    let box = n.parentElement;
    while (box && style(box).display.startsWith("inline") && box.parentElement) box = box.parentElement;
    if (!box || seen.has(box) || hidden(box)) continue;
    const s = style(box);
    if (s.textOverflow === "ellipsis" || s.webkitLineClamp !== "none" || /(hidden|clip|auto|scroll)/.test(s.overflowX)) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const t = range.getBoundingClientRect();
    if (t.width === 0) continue;
    const b = box.getBoundingClientRect();
    const right = b.right - parseFloat(s.borderRightWidth) - parseFloat(s.paddingRight);
    const left = b.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
    const over = Math.max(t.right - right, left - t.left);
    if (over > 2) {
      seen.add(box);
      problems.push({ kind: "Text spills out of its box", where: describe(box), detail: `${Math.round(over)}px past the edge` });
    }
  }

  // 2b. No word split across two lines ("Embroider / y"): the text fits its box but reads badly.
  // Breaking at a hyphen ("Ready- / made") is normal, so words are split at hyphens first.
  const words = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const broken = new Set<Element>();
  for (let n = words.nextNode(); n; n = words.nextNode()) {
    const text = n.textContent ?? "";
    const owner = n.parentElement;
    if (!owner || text.trim().length < 4 || text.length > 200 || broken.has(owner) || hidden(owner)) continue;
    const re = /[^\s\-–—/]+/g;
    for (let m = re.exec(text); m; m = re.exec(text)) {
      // Emails and links longer than a phone line have to wrap; that's deliberate.
      if (m[0].length < 4 || m[0].length > 24) continue;
      const r = document.createRange();
      r.setStart(n, m.index);
      r.setEnd(n, m.index + m[0].length);
      const lines = new Set([...r.getClientRects()].filter((x) => x.width > 0).map((x) => Math.round(x.top)));
      if (lines.size > 1) {
        broken.add(owner);
        problems.push({ kind: "A word breaks across lines", where: describe(owner), detail: `"${m[0]}"` });
        break;
      }
    }
  }

  // 3. Tap targets under 24×24 px (WCAG 2.2 minimum). Links inside sentences and headings are exempt.
  for (const el of document.querySelectorAll("a, button, input:not([type=hidden]), select, textarea, [role=tab], [role=radio]")) {
    if (hidden(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (el.tagName === "A" && style(el).display === "inline" && el.parentElement?.closest("p, h1, h2, h3, h4, h5, h6")) continue;
    if (el.tagName === "INPUT" && /^(radio|checkbox)$/.test((el as HTMLInputElement).type) && el.closest("label")) continue;
    if (r.width < 24 || r.height < 24) {
      warnings.push({ kind: "Small tap target", where: describe(el), detail: `${Math.round(r.width)}×${Math.round(r.height)}px` });
    }
  }
  return { problems, warnings: warnings.slice(0, 10) };
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

/** A plain page for the manual review: each screen, its six widths side by side, and findings. */
function contactSheet(rows: Result[]) {
  const byScreen = new Map<string, Result[]>();
  for (const r of rows) byScreen.set(r.screen, [...(byScreen.get(r.screen) ?? []), r]);
  const failing = rows.filter((r) => r.problems.length).length;
  const sections = [...byScreen].map(([name, list]) => {
    const cells = list
      .map(
        (r) => `<figure class="${r.problems.length ? "bad" : "ok"}">
  <figcaption><b>${r.width}px</b> ${esc(r.label)} ${r.problems.length ? `<span class="tag bad">${r.problems.length} to fix</span>` : `<span class="tag ok">OK</span>`}</figcaption>
  <a href="${r.full}" target="_blank" title="Open the whole page"><img src="${r.shot}" alt="${esc(name)} at ${r.width}px, first screen" loading="lazy" style="width:${Math.min(r.width, 360) * 0.6}px"></a>
  <a class="full" href="${r.full}" target="_blank">Whole page</a>
  ${r.problems.map((p) => `<p class="issue">${esc(p.kind)}: ${esc(p.where)} (${esc(p.detail)})</p>`).join("")}
  ${r.warnings.length ? `<details><summary>${r.warnings.length} small tap target${r.warnings.length === 1 ? "" : "s"}</summary>${r.warnings.map((p) => `<p>${esc(p.where)} ${esc(p.detail)}</p>`).join("")}</details>` : ""}
  <label class="check"><input type="checkbox"> Reviewed</label>
</figure>`,
      )
      .join("");
    return `<section><h2>${esc(name)} <code>${esc(list[0].path)}</code></h2><div class="row">${cells}</div></section>`;
  });
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Fashionista responsiveness review</title>
<style>
body{font:14px/1.45 system-ui,sans-serif;margin:24px;color:#1b1b1f;background:#f6f5f2}
h1{font-size:22px;margin:0 0 4px}h2{font-size:17px;margin:32px 0 10px}code{font-size:12px;color:#666;font-weight:400}
.row{display:flex;gap:14px;overflow-x:auto;align-items:flex-start;padding-bottom:8px}
figure{margin:0;background:#fff;border:1px solid #ddd;border-radius:10px;padding:10px;flex:none;max-width:260px}
figure.bad{border-color:#c0392b}figcaption{margin-bottom:8px}img{display:block;max-height:560px;object-fit:cover;object-position:top;border:1px solid #eee}
.tag{font-size:11px;padding:1px 7px;border-radius:9px;margin-left:4px}.tag.ok{background:#e3f4ea;color:#1e6b3a}.tag.bad{background:#fbe4e1;color:#a12a1d}
.issue{color:#a12a1d;margin:6px 0 0}.full{display:inline-block;margin-top:6px}details{margin-top:6px;color:#555}.check{display:block;margin-top:8px}
</style></head><body>
<h1>Responsiveness review</h1>
<p>${byScreen.size} screens at ${WIDTHS.length} widths, ${new Date().toLocaleString("en-GB")}. Automatic check: ${failing === 0 ? "nothing sticks out" : `${failing} screen/width pairs to fix`}. Each picture is the first screen as a visitor sees it; click it (or "Whole page") to scroll the full page. Tick each one as you review it.</p>
<p>What to look for by eye: text that is cut off or crowded, photos cropped badly, buttons hard to reach with a thumb, empty space that looks broken, and the bottom bar or headers covering content.</p>
${sections.join("\n")}
</body></html>`;
}
