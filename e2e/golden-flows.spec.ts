import { test, expect, type Page, type Locator } from "@playwright/test";

function headerNav(page: Page) {
  return page.locator("header nav");
}

function postHeading(page: Page) {
  return page.locator("main > article h1");
}

/** Built pages use absolute production permalinks; stay on the local server. */
function localPathFromHref(href: string) {
  return new URL(href, "http://127.0.0.1").pathname;
}

/** Built HTML loads CSS from the production host; use this build's stylesheet. */
async function useBuiltBaseCss(page: Page) {
  await page.route("https://carlosvin.github.io/css/base.css", async (route) => {
    await route.fulfill({
      path: "public/css/base.css",
      contentType: "text/css",
    });
  });
}

/** Built HTML also loads nav/search scripts from the production host. */
async function useBuiltNavAssets(page: Page) {
  await useBuiltBaseCss(page);
  for (const file of ["nav.js", "search.js", "theme.js"]) {
    await page.route(`https://carlosvin.github.io/js/${file}`, async (route) => {
      await route.fulfill({
        path: `public/js/${file}`,
        contentType: "text/javascript",
      });
    });
  }
}

async function firstPostTitle(links: Locator) {
  const title = (await links.first().innerText()).trim();
  expect(title.length).toBeGreaterThan(0);
  return title;
}

async function openLocalLink(page: Page, link: Locator) {
  const href = await link.getAttribute("href");
  expect(href).toBeTruthy();
  await page.goto(localPathFromHref(href!));
}

test.describe("golden flows", () => {
  test("home lists posts and opening one shows the article", async ({
    page,
  }) => {
    await page.goto("/");

    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Posts",
      }),
    ).toBeVisible();
    await expect(
      headerNav(page).getByRole("link", {
        name: "My software engineering journey",
      }),
    ).toBeVisible();

    const postLinks = page.locator(
      "section[aria-label='Posts'] article h3 a",
    );
    await expect(postLinks.first()).toBeVisible();
    expect(await postLinks.count()).toBeGreaterThan(0);
    await expect(
      page.locator("section[aria-label='Posts'] article h3 a", {
        hasText: /^About$/,
      }),
    ).toHaveCount(0);

    // Cards show the publication date and reading time in their meta line, but not word count.
    const cardMeta = page
      .locator("section[aria-label='Posts'] article .post-meta")
      .first();
    await expect(cardMeta).toBeVisible();
    await expect(cardMeta.locator("time").first()).toHaveAttribute(
      "datetime",
      /^\d{4}-\d{2}-\d{2}$/,
    );
    await expect(cardMeta).toContainText(/\b\d{4}\b/);
    await expect(cardMeta).toContainText(/min read/);
    await expect(cardMeta).not.toContainText(/words/);

    const title = await firstPostTitle(postLinks);
    await openLocalLink(page, postLinks.first());

    await expect(page).toHaveURL(/\/.+/);
    await expect(page.locator("main > article")).toBeVisible();
    await expect(postHeading(page)).toHaveText(title);
    await expect(page.locator("main > article > section")).not.toBeEmpty();
    // The post page shows the publication date, reading time, and word count.
    const postMeta = page.locator("main > article .post-meta");
    await expect(postMeta).toBeVisible();
    await expect(postMeta.locator("time").first()).toHaveAttribute(
      "datetime",
      /^\d{4}-\d{2}-\d{2}$/,
    );
    await expect(postMeta).toContainText(/min read/);
    await expect(postMeta).toContainText(/\b\d+\s+words\b/);
  });

  test("search finds a post and opens it", async ({ page }) => {
    await page.goto("/");

    const search = page.getByRole("combobox", { name: "Search posts" });
    await search.click();
    await search.pressSequentially("python", { delay: 30 });

    const firstResult = page
      .locator("#search-results [role='listbox'] a")
      .first();
    await expect(firstResult).toBeVisible({ timeout: 15_000 });
    const resultTitle = (await firstResult.locator("strong").innerText()).trim();
    expect(resultTitle.length).toBeGreaterThan(0);

    await firstResult.click();
    await expect(page.locator("main > article")).toBeVisible();
    await expect(postHeading(page)).toHaveText(resultTitle);
  });

  test("nav opens the About page", async ({ page }) => {
    await page.goto("/");

    await headerNav(page).getByRole("link", { name: "About", exact: true }).click();
    await expect(page).toHaveURL(/\/about\/?$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "About" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "About this blog" }),
    ).toBeVisible();
  });

  test("a phone header keeps links in the burger menu", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await useBuiltNavAssets(page);
    await page.goto("/");

    const burger = page.getByLabel("Menu", { exact: true });
    const about = headerNav(page).getByRole("link", { name: "About", exact: true });
    const search = page.getByRole("combobox", { name: "Search posts" });

    await expect(burger).toBeVisible();
    await expect(about).toBeHidden();
    await expect(search).toBeHidden();

    await burger.click();
    await expect(page.getByLabel("Close menu")).toBeVisible();
    await expect(about).toBeVisible();
    await expect(search).toBeVisible();
    await expect(
      headerNav(page).getByRole("switch", { name: "Dark mode" }),
    ).toBeVisible();

    // Built hrefs point at the production host; open the same path locally.
    await openLocalLink(page, about);
    await expect(page).toHaveURL(/\/about\/?$/);
    await expect(
      page.getByRole("heading", { level: 1, name: "About" }),
    ).toBeVisible();
    await expect(page.getByLabel("Menu", { exact: true })).toBeVisible();
    await expect(about).toBeHidden();
  });

  test("the phone burger closes on Escape and outside click", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await useBuiltNavAssets(page);
    await page.goto("/");

    const menu = page.locator("header details.nav-menu");
    const burger = page.getByLabel("Menu", { exact: true });
    const about = headerNav(page).getByRole("link", { name: "About", exact: true });

    await burger.click();
    await expect(about).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(about).toBeHidden();
    expect(await menu.evaluate((el: HTMLDetailsElement) => el.open)).toBe(false);
    await expect(burger).toBeVisible();

    await burger.click();
    await expect(about).toBeVisible();
    await page.locator("main").click({ position: { x: 20, y: 400 } });
    await expect(about).toBeHidden();
    expect(await menu.evaluate((el: HTMLDetailsElement) => el.open)).toBe(false);
  });

  test("tabbing out of the phone menu closes it", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await useBuiltNavAssets(page);
    await page.goto("/");

    const menu = page.locator("header details.nav-menu");
    const about = headerNav(page).getByRole("link", { name: "About", exact: true });

    await page.getByLabel("Menu", { exact: true }).click();
    await expect(page.getByLabel("Close menu")).toBeVisible();
    await page.getByRole("combobox", { name: "Search posts" }).focus();
    await page.keyboard.press("Tab");
    await expect(about).toBeHidden();
    expect(await menu.evaluate((el: HTMLDetailsElement) => el.open)).toBe(false);
    await expect(page.getByLabel("Menu", { exact: true })).toBeVisible();
  });

  test("Escape from phone search results leaves the burger menu open", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await useBuiltNavAssets(page);
    await page.goto("/");

    const menu = page.locator("header details.nav-menu");
    const burger = page.getByLabel("Menu", { exact: true });
    const search = page.getByRole("combobox", { name: "Search posts" });

    await burger.click();
    await search.click();
    await search.pressSequentially("python", { delay: 30 });
    await expect(
      page.locator("#search-results [role='listbox'] a").first(),
    ).toBeVisible({ timeout: 15_000 });

    await page.keyboard.press("Escape");
    await expect(page.locator("#search-results")).toBeHidden();
    expect(await menu.evaluate((el: HTMLDetailsElement) => el.open)).toBe(true);
    await expect(search).toBeVisible();

    await page.keyboard.press("Escape");
    expect(await menu.evaluate((el: HTMLDetailsElement) => el.open)).toBe(false);
  });

  test("slash opens the phone burger and focuses search", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await useBuiltNavAssets(page);
    await page.goto("/");

    await page.keyboard.press("/");
    await expect(page.getByRole("combobox", { name: "Search posts" })).toBeFocused();
    expect(
      await page
        .locator("header details.nav-menu")
        .evaluate((el: HTMLDetailsElement) => el.open),
    ).toBe(true);
  });

  test("the burger yields to the inline nav at the 768px breakpoint", async ({
    page,
  }) => {
    await useBuiltNavAssets(page);
    await page.setViewportSize({ width: 767, height: 812 });
    await page.goto("/");

    const burger = page.getByLabel("Menu", { exact: true });
    const about = headerNav(page).getByRole("link", { name: "About", exact: true });
    await expect(burger).toBeVisible();
    await expect(about).toBeHidden();

    await page.setViewportSize({ width: 768, height: 812 });
    await expect(burger).toBeHidden();
    await expect(about).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Search posts" })).toBeVisible();
  });

  test("desktop nav links stay available without JavaScript", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 1280, height: 720 },
    });
    const page = await context.newPage();
    await useBuiltBaseCss(page);
    await page.goto("/");

    await expect(page.locator("header details.nav-menu > summary")).toBeHidden();
    await expect(
      headerNav(page).getByRole("link", { name: "About", exact: true }),
    ).toBeVisible();
    await expect(
      headerNav(page).getByRole("link", { name: "Tags", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("combobox", { name: "Search posts" }),
    ).toBeVisible();
    await expect(
      headerNav(page).getByRole("switch", { name: "Dark mode" }),
    ).toBeVisible();

    await context.close();
  });

  test("browse tags, filter, then open a tagged post", async ({ page }) => {
    await page.goto("/tags/");
    await expect(
      page.getByRole("heading", { level: 1, name: "All Tags" }),
    ).toBeVisible();

    const tagLink = page.locator("nav[aria-label='Tags'] a").first();
    await expect(tagLink).toBeVisible();
    await tagLink.click();

    await expect(page).toHaveURL(/\/tags\/.+/);
    await expect(
      page.getByRole("heading", { level: 1, name: /Posts tagged with/ }),
    ).toBeVisible();

    const taggedPosts = page.locator(
      "section[aria-label='Posts'] article h3 a",
    );
    await expect(taggedPosts.first()).toBeVisible();
    const title = await firstPostTitle(taggedPosts);
    await openLocalLink(page, taggedPosts.first());

    await expect(page.locator("main > article")).toBeVisible();
    await expect(postHeading(page)).toHaveText(title);
  });

  test("a tag on the home listing opens that tag's posts", async ({
    page,
  }) => {
    await page.goto("/");

    const tagOnCard = page
      .locator("section[aria-label='Posts'] article nav[aria-label='Tags'] a")
      .first();
    await expect(tagOnCard).toBeVisible();
    const tagLabel = (await tagOnCard.innerText()).trim();
    await tagOnCard.click();

    await expect(page).toHaveURL(/\/tags\/.+/);
    await expect(
      page.getByRole("heading", { level: 1, name: /Posts tagged with/ }),
    ).toContainText(tagLabel);
    await expect(
      page.locator("section[aria-label='Posts'] article").first(),
    ).toBeVisible();
  });

  test("post table of contents sits beside the article, not over it", async ({
    page,
  }) => {
    await page.goto("/pytest-scenarios-isolated-integration-tests/");

    const toc = page.getByRole("navigation", { name: "Contents" });
    const body = page.locator("main > article > section");
    await expect(toc).toBeVisible();
    await expect(body).toBeVisible();
    await expect(body).toContainText("The Problem");

    const tocBox = await toc.boundingBox();
    const bodyBox = await body.boundingBox();
    expect(tocBox).toBeTruthy();
    expect(bodyBox).toBeTruthy();
    // Desktop: outline is a left column; it must not cover the post text.
    expect(tocBox!.x + tocBox!.width).toBeLessThanOrEqual(bodyBox!.x + 2);
    expect(tocBox!.y).toBeLessThan(bodyBox!.y + bodyBox!.height);
  });

  test("a short post keeps Contents closed and skips the desktop outline column", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await useBuiltBaseCss(page);
    await page.goto("/git-proxy-config/");

    const details = page.locator("main > article > aside details");
    await expect(details).toBeVisible();
    expect(await details.evaluate((el: HTMLDetailsElement) => el.open)).toBe(
      false,
    );
    await expect(page.locator("main > article > aside")).toHaveClass(/toc-compact/);

    const toc = page.getByRole("navigation", { name: "Contents" });
    const body = page.locator("main > article > section");
    await expect(toc.getByRole("link").first()).toBeHidden();

    const columns = await page
      .locator("main > article")
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns);
    expect(columns.trim().split(/\s+/)).toHaveLength(1);

    const tocBox = await toc.boundingBox();
    const bodyBox = await body.boundingBox();
    expect(tocBox).toBeTruthy();
    expect(bodyBox).toBeTruthy();
    // Compact outline stays in the article flow, above the body.
    expect(tocBox!.y + tocBox!.height).toBeLessThanOrEqual(bodyBox!.y + 2);
    // The closed bar should not stretch across the article card.
    expect(tocBox!.width).toBeLessThan(bodyBox!.width * 0.7);
  });

  test("a post with one contents entry skips the outline", async ({ page }) => {
    await page.goto("/normalize-text-py/");
    await expect(
      page.getByRole("navigation", { name: "Contents" }),
    ).toHaveCount(0);
    await expect(page.locator("main > article > aside")).toHaveCount(0);

    await page.goto("/linux-remove-orphaned-files/");
    await expect(
      page.getByRole("navigation", { name: "Contents" }),
    ).toBeVisible();
    // Compact outlines stay closed, so count the entries in the markup.
    await expect(
      page.locator("main > article > aside nav[aria-label='Contents'] a"),
    ).toHaveCount(2);
  });

  test("a phone post hero keeps the preview image aspect ratio", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await useBuiltBaseCss(page);
    await page.goto("/building-ai-promptable-fullstack-apps/");

    const hero = page.locator("main > article > figure img");
    await expect(hero).toBeVisible();
    await expect
      .poll(async () => hero.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);

    const ratios = await hero.evaluate((img: HTMLImageElement) => {
      const box = img.getBoundingClientRect();
      return {
        rendered: box.width / box.height,
        natural: img.naturalWidth / img.naturalHeight,
        objectFit: getComputedStyle(img).objectFit,
      };
    });
    expect(ratios.objectFit).toBe("contain");
    expect(Math.abs(ratios.rendered - ratios.natural)).toBeLessThan(0.03);
  });

  test("code blocks have working copy button with feedback", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/tanstack-router-opinionated-conventions-production-react-apps/");

    const firstPre = page.locator("main > article pre").first();
    await expect(firstPre).toBeVisible();

    const copyBtn = firstPre.locator(".copy-code-btn");
    await expect(copyBtn).toBeAttached();
    await expect(copyBtn).toHaveText("Copy");

    await firstPre.hover();
    await page.screenshot({ path: "/opt/cursor/artifacts/article_word_count_and_copy_button.png" });

    await copyBtn.click();
    await expect(copyBtn).toHaveText("Copied!");
    await expect(copyBtn).toHaveClass(/is-copied/);
    await page.screenshot({ path: "/opt/cursor/artifacts/code_block_copied_feedback.png" });

    // Toggle dark mode and screenshot dark theme code block
    await page.locator("input[data-toggle-theme]").click();
    await firstPre.hover();
    await page.screenshot({ path: "/opt/cursor/artifacts/dark_mode_code_block.png" });
  });

  test("the 404 page keeps site chrome and links back to posts", async ({
    page,
  }) => {
    await page.goto("/404.html");

    await expect(
      page.getByRole("heading", { level: 1, name: "Page not found" }),
    ).toBeVisible();
    await expect(
      headerNav(page).getByRole("link", {
        name: "My software engineering journey",
      }),
    ).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex, follow",
    );

    const postsLink = page
      .locator("main > article")
      .getByRole("link", { name: "Posts", exact: true });
    await expect(postsLink).toBeVisible();
    await expect(
      page.locator("main > article").getByRole("link", { name: "Tags", exact: true }),
    ).toBeVisible();
    await openLocalLink(page, postsLink);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Posts",
      }),
    ).toBeVisible();
  });

  test("about page internal post link resolves properly without 404", async ({
    page,
  }) => {
    await page.goto("/about/");

    const postLink = page.getByRole("link", {
      name: "Choosing a Modern C++ stack",
    });
    await expect(postLink).toBeVisible();
    await postLink.click();

    await expect(page).toHaveURL(/\/choosing-modern-cpp-stack\/?$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Choosing a Modern C++ stack",
      }),
    ).toBeVisible();
  });

  test("tag pages list each post only once", async ({ page }) => {
    // Two front-matter tags that slugify to the same term (e.g. "build-systems"
    // and "build systems") used to render the same post twice on its tag page.
    for (const tag of ["build-systems", "web-services", "cpp"]) {
      await page.goto(`/tags/${tag}/`);

      const hrefs = await page
        .locator("section[aria-label='Posts'] article h3 a")
        .evaluateAll((links) =>
          links.map((a) => (a as HTMLAnchorElement).getAttribute("href")),
        );

      expect(hrefs.length).toBeGreaterThan(0);
      expect(hrefs).toEqual([...new Set(hrefs)]);
    }
  });

  test("the tag index has no duplicate or empty-slug tag entries", async ({
    page,
  }) => {
    await page.goto("/tags/");

    const tagLinks = page.locator("nav[aria-label='Tags'] a");
    const labels = (
      await tagLinks.evaluateAll((links) =>
        links.map((a) => (a.textContent ?? "").trim()),
      )
    ).map((label) => label.replace(/\s*\(\d+\)$/, "").trim());

    expect(labels.length).toBeGreaterThan(0);
    expect(labels).toEqual([...new Set(labels)]);

    // "c++" slugified to the single-letter URL /tags/c/, and its variants to
    // /tags/c-11/ and /tags/c-17/. C++ content belongs under /tags/cpp/.
    const hrefs = await tagLinks.evaluateAll((links) =>
      links.map((a) => (a as HTMLAnchorElement).getAttribute("href") ?? ""),
    );
    for (const dead of ["/tags/c/", "/tags/c-11/", "/tags/c-17/"]) {
      expect(hrefs.some((href) => href.endsWith(dead))).toBe(false);
    }
    expect(hrefs.some((href) => href.endsWith("/tags/cpp/"))).toBe(true);
  });

  test("twitter card type matches whether the post has a preview image", async ({
    page,
  }) => {
    const cardType = async (path: string) => {
      await page.goto(path);
      return page
        .locator('meta[name="twitter:card"]')
        .getAttribute("content");
    };

    // A 192x192 favicon fallback must not be advertised as a large-image card.
    expect(await cardType("/cpp-mutex/")).toBe("summary");
    expect(await cardType("/")).toBe("summary");
    expect(await cardType("/tags/cpp/")).toBe("summary");

    // This post declares extra.preview_image, so the large card is correct.
    expect(await cardType("/cypress-parametrized-dynamic-tests/")).toBe(
      "summary_large_image",
    );
  });

  test("pages never scroll sideways on a phone-sized viewport", async ({
    page,
  }) => {
    // Built HTML loads CSS from the production host; apply this build's rules.
    await useBuiltBaseCss(page);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });

      for (const path of ["/", "/tags/", "/about/", "/pytest-scenarios-isolated-integration-tests/"]) {
        await page.goto(path);
        const { clientWidth, scrollWidth } = await page.evaluate(() => ({
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
        }));
        expect(
          scrollWidth,
          `${path} overflows horizontally at ${width}px`,
        ).toBeLessThanOrEqual(clientWidth);
      }
    }
  });

  test("article tables and long inline code stay within the phone viewport", async ({
    page,
  }) => {
    await useBuiltBaseCss(page);

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });

      for (const path of [
        "/rest-service-go-vs-java/",
        "/tanstack-router-opinionated-conventions-production-react-apps/",
      ]) {
        await page.goto(path);
        const { clientWidth, scrollWidth } = await page.evaluate(() => ({
          clientWidth: document.documentElement.clientWidth,
          scrollWidth: document.documentElement.scrollWidth,
        }));
        expect(
          scrollWidth,
          `${path} overflows horizontally at ${width}px`,
        ).toBe(clientWidth);
      }
    }
  });

  test("tag pills meet the WCAG 2.2 minimum target size", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/tags/");

    const once = page.locator("nav[aria-label='Tags'] details");
    if ((await once.count()) > 0) {
      await once.locator("summary").click();
    }

    const heights = await page
      .locator("nav[aria-label='Tags'] a")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));

    expect(heights.length).toBeGreaterThan(0);
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(24);
  });

  test("article prose stays within a readable measure on wide screens", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto("/pytest-scenarios-isolated-integration-tests/");

    const ch = await page.evaluate(() => {
      const p = document.querySelector("main > article > section p")!;
      const style = getComputedStyle(p);
      const probe = document.createElement("span");
      probe.textContent = "0".repeat(100);
      probe.style.cssText = `font:${style.font};position:absolute;visibility:hidden;white-space:pre`;
      document.body.appendChild(probe);
      const chWidth = probe.getBoundingClientRect().width / 100;
      probe.remove();
      return p.getBoundingClientRect().width / chWidth;
    });

    expect(ch).toBeLessThanOrEqual(80);
  });

  test("listing cards are headings and the whole card is clickable", async ({
    page,
  }) => {
    await page.goto("/");

    const firstCard = page.locator("section[aria-label='Posts'] article").first();
    const heading = firstCard.locator("h3 a");
    await expect(heading).toBeVisible();
    const title = (await heading.innerText()).trim();

    // Tall preview-image cards extend below the viewport; scroll before clicking.
    await firstCard.scrollIntoViewIfNeeded();
    // The excerpt sits under the card overlay; a hit-test must resolve the post link.
    // Built HTML uses absolute production permalinks — open the path on the local server.
    const href = await heading.getAttribute("href");
    expect(href).toBeTruthy();
    const excerpt = firstCard.locator("> p");
    const box = (await excerpt.boundingBox())!;
    const hitHref = await page.evaluate(
      ({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return el?.closest("a")?.getAttribute("href") ?? null;
      },
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );
    expect(hitHref).toBe(href);
    await page.goto(localPathFromHref(href!));
    await expect(postHeading(page)).toHaveText(title);
  });

  test("the phone brand stays on one line beside the burger", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await useBuiltBaseCss(page);
    await page.goto("/");

    const brand = page.locator("header a.brand span");
    await expect(brand).toBeVisible();
    await expect(brand).toHaveText("My software engineering journey");
    const brandFit = await brand.evaluate((el) => {
      const style = getComputedStyle(el);
      const lineHeight = Number.parseFloat(style.lineHeight);
      return {
        lines: el.getBoundingClientRect().height / lineHeight,
        clipped: el.scrollWidth > el.clientWidth + 1,
      };
    });
    expect(brandFit.lines).toBeLessThan(1.4);
    expect(brandFit.clipped).toBe(false);
    await expect(page.getByLabel("Menu", { exact: true })).toBeVisible();
  });

  test("a long phone outline starts closed", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await useBuiltNavAssets(page);
    await page.goto("/three-ui-skills-promptable-apps/");

    const details = page.locator("main > article > aside:not(.toc-compact) details");
    await expect(details).toBeVisible();
    expect(await details.evaluate((el: HTMLDetailsElement) => el.open)).toBe(false);
    await expect(page.getByRole("navigation", { name: "Contents" }).getByRole("link").first()).toBeHidden();

    const toc = page.getByRole("navigation", { name: "Contents" });
    const body = page.locator("main > article > section");
    const tocBox = await toc.boundingBox();
    const bodyBox = await body.boundingBox();
    expect(tocBox).toBeTruthy();
    expect(bodyBox).toBeTruthy();
    expect(tocBox!.y + tocBox!.height).toBeLessThanOrEqual(bodyBox!.y + 2);
  });

  test("the tag index lists multi-post tags before single-post tags", async ({
    page,
  }) => {
    await page.goto("/tags/");

    const tags = page.locator("main > article > nav[aria-label='Tags']");
    const frequent = tags.locator(":scope > ul a");
    await expect(frequent.first()).toBeVisible();
    const frequentCounts = await frequent.evaluateAll((links) =>
      links.map((link) => {
        const match = (link.textContent ?? "").match(/\((\d+)\)/);
        return match ? Number(match[1]) : 0;
      }),
    );
    expect(frequentCounts.length).toBeGreaterThan(0);
    expect(Math.min(...frequentCounts)).toBeGreaterThan(1);

    const once = tags.locator("details");
    await expect(once).toBeVisible();
    expect(await once.evaluate((el: HTMLDetailsElement) => el.open)).toBe(false);
    await expect(once.locator("a").first()).toBeHidden();
    await once.locator("summary").click();
    await expect(once.locator("a").first()).toBeVisible();
    const onceCounts = await once.locator("a").evaluateAll((links) =>
      links.map((link) => {
        const match = (link.textContent ?? "").match(/\((\d+)\)/);
        return match ? Number(match[1]) : 0;
      }),
    );
    expect(onceCounts.length).toBeGreaterThan(0);
    expect(Math.max(...onceCounts)).toBe(1);
  });

  test("about uses the page intro and a readable measure", async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto("/about/");

    await expect(page.locator("main > article > header hgroup > h1")).toHaveText("About");
    await expect(page.locator("main > article > header hgroup > p")).toHaveText(
      "A little bit about this blog, who I am and what I do.",
    );

    const ch = await page.evaluate(() => {
      const p = document.querySelector("main > article > section p")!;
      const style = getComputedStyle(p);
      const probe = document.createElement("span");
      probe.textContent = "0".repeat(100);
      probe.style.cssText = `font:${style.font};position:absolute;visibility:hidden;white-space:pre`;
      document.body.appendChild(probe);
      const chWidth = probe.getBoundingClientRect().width / 100;
      probe.remove();
      return p.getBoundingClientRect().width / chWidth;
    });
    expect(ch).toBeLessThanOrEqual(80);
  });

  test("about centers the reading column on a wide screen", async ({ page }) => {
    // Built HTML loads CSS from the production host; apply this build's rules.
    await useBuiltBaseCss(page);
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto("/about/");

    const mainBox = await page.locator("body > main").boundingBox();
    const paragraphBox = await page
      .locator("main > article > section p")
      .first()
      .boundingBox();
    expect(mainBox).toBeTruthy();
    expect(paragraphBox).toBeTruthy();

    const leftGap = paragraphBox!.x - mainBox!.x;
    const rightGap =
      mainBox!.x + mainBox!.width - (paragraphBox!.x + paragraphBox!.width);
    expect(Math.abs(leftGap - rightGap)).toBeLessThanOrEqual(8);
    expect(leftGap).toBeGreaterThan(40);

    const ch = await page.evaluate(() => {
      const p = document.querySelector("main > article > section p")!;
      const style = getComputedStyle(p);
      const probe = document.createElement("span");
      probe.textContent = "0".repeat(100);
      probe.style.cssText = `font:${style.font};position:absolute;visibility:hidden;white-space:pre`;
      document.body.appendChild(probe);
      const chWidth = probe.getBoundingClientRect().width / 100;
      probe.remove();
      return p.getBoundingClientRect().width / chWidth;
    });
    // Article padding sits outside the 68ch prose measure.
    expect(ch).toBeGreaterThan(66);
    expect(ch).toBeLessThanOrEqual(70);
  });

  test("the tag index stays on the wide listing column", async ({ page }) => {
    // Built HTML loads CSS from the production host; apply this build's rules.
    await useBuiltBaseCss(page);
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto("/tags/");

    const mainBox = await page.locator("body > main").boundingBox();
    const articleBox = await page.locator("main > article").boundingBox();
    expect(mainBox).toBeTruthy();
    expect(articleBox).toBeTruthy();
    // The tag index is a listing, not a reading column.
    expect(articleBox!.width).toBeGreaterThan(mainBox!.width * 0.9);
  });

  test("a text-only listing card keeps the title in the header", async ({
    page,
  }) => {
    await page.goto("/");

    const textCard = page.locator("section[aria-label='Posts'] article", {
      has: page.getByRole("link", {
        name: "Isolated Integration Tests with pytest-scenarios",
      }),
    });
    await expect(textCard.locator("header h3 a")).toHaveText(
      "Isolated Integration Tests with pytest-scenarios",
    );
    await expect(textCard.locator("figure")).toHaveCount(0);
    await expect(textCard.locator(".post-meta")).toBeVisible();

    const imageCard = page.locator("section[aria-label='Posts'] article", {
      has: page.getByRole("link", {
        name: "Three UI Experiences for Promptable Apps",
      }),
    });
    await expect(imageCard.locator("figure img")).toBeVisible();
    await expect(imageCard.locator("header h3 a")).toHaveText(
      "Three UI Experiences for Promptable Apps",
    );
  });

  test("listing cards cap the tags they show and count the rest", async ({
    page,
  }) => {
    await page.goto("/");

    // This post carries 13 tags; the card must not render all of them.
    const card = page.locator("section[aria-label='Posts'] article", {
      has: page.getByRole("link", {
        name: "Building AI-Promptable Full-Stack Apps with TanStack Start",
      }),
    });
    await expect(card.locator("nav[aria-label='Tags'] a")).toHaveCount(3);
    await expect(card.locator(".tag-overflow")).toHaveText("+10");

    // The post shows the first tags, then a disclosure for the rest.
    await page.goto("/building-ai-promptable-fullstack-apps/");
    const postTagNav = page.locator("main > article > nav[aria-label='Tags']");
    await expect(postTagNav.locator(":scope > ul a")).toHaveCount(6);
    await expect(postTagNav.locator("details")).toBeVisible();
    await postTagNav.locator("summary").click();
    await expect(postTagNav.locator("a")).toHaveCount(13);
    await expect(page.locator("main > article .tag-overflow")).toHaveCount(0);
  });

  test("the nav marks the section the reader is in", async ({ page }) => {
    await page.goto("/about/");
    await expect(
      headerNav(page).getByRole("link", { name: "About", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      headerNav(page).getByRole("link", { name: "Tags", exact: true }),
    ).not.toHaveAttribute("aria-current", "page");

    await page.goto("/tags/");
    await expect(
      headerNav(page).getByRole("link", { name: "Tags", exact: true }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("footer includes a link to the LLM index", async ({ page }) => {
    await page.goto("/");

    await expect(
      headerNav(page).getByRole("link", { name: "llms.txt", exact: true }),
    ).toHaveCount(0);
    const llmLink = page.locator("footer").getByRole("link", { name: "llms.txt", exact: true });
    await expect(llmLink).toHaveAttribute("href", /llms\.txt$/);

    const response = await page.goto("/llms.txt");
    expect(response?.status()).toBe(200);
    await expect(page.locator("body")).toContainText("Staff AI Enterprise Architect");
  });

  test("the contents outline follows the heading being read", async ({
    page,
  }) => {
    await page.goto("/pytest-scenarios-isolated-integration-tests/");

    const outline = page.getByRole("navigation", { name: "Contents" });
    await expect(outline).toBeVisible();

    for (const section of ["The Problem", "Installation", "Learn More"]) {
      await page.evaluate((name) => {
        const heading = [
          ...document.querySelectorAll("main > article > section :is(h1,h2,h3,h4)"),
        ].find((el) => (el.textContent ?? "").trim().startsWith(name))!;
        window.scrollTo({
          top: heading.getBoundingClientRect().top + window.scrollY - 120,
          behavior: "instant",
        });
      }, section);

      await expect(outline.getByRole("link", { name: section })).toHaveAttribute(
        "aria-current",
        "true",
      );
      await expect(outline.locator("a[aria-current]")).toHaveCount(1);
    }
  });

  test("keywords meta keeps SEO phrases that were removed from tags", async ({
    page,
  }) => {
    await page.goto("/cpp-mutex/");

    const keywords = await page
      .locator('meta[name="keywords"]')
      .getAttribute("content");
    const terms = (keywords ?? "").split(",");

    // Navigational tag is present...
    expect(terms).toContain("cpp");
    // ...and the phrase moved to extra.keywords is still advertised.
    expect(terms).toContain("c++");

    // The tag pill nav, unlike the meta, must not show the duplicate.
    const tagLabels = await page
      .locator("main > article > nav[aria-label='Tags'] a")
      .evaluateAll((links) =>
        links.map((a) => (a.textContent ?? "").trim()),
      );
    expect(tagLabels).toContain("cpp");
    expect(tagLabels).not.toContain("c++");
  });

  test("json-ld graph contains valid BreadcrumbList, TechArticle/BlogPosting, and Person schema", async ({
    page,
  }) => {
    await page.goto("/tanstack-router-opinionated-conventions-production-react-apps/");

    const jsonLdScript = page.locator('script[type="application/ld+json"]');
    await expect(jsonLdScript).toBeAttached();

    const jsonLdContent = await jsonLdScript.textContent();
    expect(jsonLdContent).toBeTruthy();
    const data = JSON.parse(jsonLdContent!);
    expect(data["@context"]).toBe("https://schema.org");
    expect(Array.isArray(data["@graph"])).toBe(true);

    const types = data["@graph"].map((node: any) => node["@type"]);
    expect(types).toContain("WebSite");
    expect(types).toContain("Person");
    expect(types).toContain("BreadcrumbList");
    expect(types).toContain("TechArticle");
    expect(types).toContain("WebPage");

    const personNode = data["@graph"].find((node: any) => node["@type"] === "Person");
    expect(personNode.jobTitle).toBe("Staff AI Enterprise Architect");
    expect(personNode.worksFor.name).toBe("MongoDB");
    expect(personNode.knowsAbout).toContain("TanStack Router");
    expect(personNode.sameAs).toContain("https://github.com/carlosvin");

    const breadcrumbNode = data["@graph"].find((node: any) => node["@type"] === "BreadcrumbList");
    expect(breadcrumbNode.itemListElement.length).toBe(2);
    expect(breadcrumbNode.itemListElement[0].name).toBe("Home");
    expect(breadcrumbNode.itemListElement[1].name).toBe("TanStack Router: Opinionated Guidelines for Production React Apps");

    const articleNode = data["@graph"].find((node: any) => node["@type"] === "TechArticle");
    expect(articleNode.about.length).toBeGreaterThan(0);
    expect(articleNode.about[0]["@type"]).toBe("Thing");
  });

  test("tag pages contain CollectionPage and ItemList structured data", async ({
    page,
  }) => {
    await page.goto("/tags/cpp/");

    const jsonLdScript = page.locator('script[type="application/ld+json"]');
    await expect(jsonLdScript).toBeAttached();

    const jsonLdContent = await jsonLdScript.textContent();
    expect(jsonLdContent).toBeTruthy();
    const data = JSON.parse(jsonLdContent!);
    const types = data["@graph"].map((node: any) => node["@type"]);
    expect(types).toContain("CollectionPage");
    expect(types).toContain("BreadcrumbList");

    const collectionNode = data["@graph"].find((node: any) => node["@type"] === "CollectionPage");
    expect(collectionNode.mainEntity["@type"]).toBe("ItemList");
    expect(collectionNode.mainEntity.numberOfItems).toBeGreaterThan(0);
    expect(collectionNode.mainEntity.itemListElement.length).toBeGreaterThan(0);

    const breadcrumbNode = data["@graph"].find((node: any) => node["@type"] === "BreadcrumbList");
    expect(breadcrumbNode.itemListElement.length).toBe(3);
    expect(breadcrumbNode.itemListElement[1].name).toBe("Tags");
    expect(breadcrumbNode.itemListElement[2].name).toBe("cpp");
  });

  test("social links include rel='me' and base includes link rel='author'", async ({
    page,
  }) => {
    await page.goto("/");

    const authorLink = page.locator('link[rel="author"]');
    await expect(authorLink).toHaveAttribute("href", /about/);

    const describedByLink = page.locator('link[rel="describedby"]');
    await expect(describedByLink).toHaveAttribute("href", /llms\.txt$/);
    await expect(describedByLink).toHaveAttribute("type", "text/plain");

    const markdownLink = page.locator('link[rel="alternate"][type="text/markdown"]');
    await expect(markdownLink).toHaveAttribute("href", /\/index\.md$/);

    const githubLink = page.locator('footer a[href="https://github.com/carlosvin"]');
    await expect(githubLink).toHaveAttribute("rel", /me/);

    const linkedinLink = page.locator('footer a[href="https://linkedin.com/in/carlosvin"]');
    await expect(linkedinLink).toHaveAttribute("rel", /me/);
  });

  test("about page emits AboutPage schema and links to Person entity without BlogPosting node", async ({
    page,
  }) => {
    await page.goto("/about/");

    const jsonLdScript = page.locator('script[type="application/ld+json"]');
    await expect(jsonLdScript).toBeAttached();

    const jsonLdContent = await jsonLdScript.textContent();
    expect(jsonLdContent).toBeTruthy();
    const data = JSON.parse(jsonLdContent!);
    const types = data["@graph"].map((node: any) => node["@type"]);

    expect(types).toContain("AboutPage");
    expect(types).toContain("Person");
    expect(types).toContain("WebSite");
    expect(types).toContain("BreadcrumbList");
    expect(types).not.toContain("BlogPosting");
    expect(types).not.toContain("TechArticle");

    const aboutPageNode = data["@graph"].find((node: any) => node["@type"] === "AboutPage");
    expect(aboutPageNode.about["@id"]).toMatch(/#person$/);
  });

  test("llms.txt is generated at build time with post and tag indexes", async ({
    page,
  }) => {
    const response = await page.goto("/llms.txt");
    expect(response?.status()).toBe(200);

    const body = (await page.locator("body").innerText()).trim();
    expect(body).toMatch(/^# My software engineering journey/m);
    expect(body).toContain("Staff AI Enterprise Architect");
    expect(body).toContain("## Posts");
    expect(body).toContain(
      "[Building AI-Promptable Full-Stack Apps with TanStack Start]",
    );
    expect(body).toContain("## Tags");
    expect(body).toContain("[react](https://carlosvin.github.io/tags/react/index.md)");
    expect(body).toContain("[About](https://carlosvin.github.io/about/index.md)");
    expect(body).toContain("## Feeds and indexes");
    expect(body).not.toContain("## Optional");
  });

  test("llms-full.txt includes expanded post catalog metadata", async ({
    page,
  }) => {
    const response = await page.goto("/llms-full.txt");
    expect(response?.status()).toBe(200);

    const body = (await page.locator("body").innerText()).trim();
    expect(body).toContain("## Post Catalog");
    // Newest first: the UX experiences continuation precedes the architecture post.
    expect(body).toContain("### 1. Three UI Experiences for Promptable Apps");
    expect(body).toContain(
      "Building AI-Promptable Full-Stack Apps with TanStack Start",
    );
    expect(body).toContain("**Tags**:");
    expect(body).toContain(
      "**URL**: https://carlosvin.github.io/three-ui-skills-promptable-apps/index.md",
    );
    expect(body).toContain("## Machine-Readable Sitemap & Feeds");
  });

  test("markdown copies of public pages resolve internal links", async ({
    page,
    request,
  }) => {
    const pages = [
      {
        path: "/index.md",
        title: "# My software engineering journey",
        snippet: "/three-ui-skills-promptable-apps/index.md",
      },
      {
        path: "/about/index.md",
        title: "# About",
        snippet: "https://carlosvin.github.io/choosing-modern-cpp-stack/",
      },
      {
        path: "/cpp-mutex/index.md",
        title: "# Mutex C++",
        snippet: "- HTML: https://carlosvin.github.io/cpp-mutex/",
      },
      {
        path: "/tags/index.md",
        title: "# All Tags",
        snippet: "/tags/react/index.md",
      },
      {
        path: "/tags/react/index.md",
        title: "# Posts tagged with 'react'",
        snippet: "/building-ai-promptable-fullstack-apps/index.md",
      },
      {
        path: "/three-ui-skills-promptable-apps/index.md",
        title: "# Three UI Experiences for Promptable Apps",
        snippet:
          "https://carlosvin.github.io/three-ui-skills-promptable-apps/shells.svg",
      },
    ];

    for (const entry of pages) {
      const response = await request.get(entry.path);
      expect(response.ok(), entry.path).toBe(true);
      const body = await response.text();
      expect(body).toContain(entry.title);
      expect(body).toContain(entry.snippet);
      expect(body).not.toContain("](@/");
    }

    const homeMarkdown = await (await request.get("/index.md")).text();
    const llms = await (await request.get("/llms.txt")).text();
    const sameDayPosts = [
      "[Text Normalization in Python]",
      "[Remove HTML Tags]",
      "[Remove orphaned packages (Linux)]",
    ];
    for (const listing of [homeMarkdown, llms]) {
      const positions = sameDayPosts.map((title) => listing.indexOf(title));
      expect(positions.every((index) => index >= 0)).toBe(true);
      expect(positions[0]).toBeLessThan(positions[1]);
      expect(positions[1]).toBeLessThan(positions[2]);
    }
    expect(await (await request.get("/normalize-text-py/index.md")).text()).toContain(
      "- Published: 2012-10-02",
    );

    await page.goto("/cpp-mutex/");
    await expect(
      page.locator('link[rel="alternate"][type="text/markdown"]'),
    ).toHaveAttribute("href", /\/cpp-mutex\/index\.md$/);
    const markdown = page.locator("main > article").getByRole("link", {
      name: "Markdown",
      exact: true,
    });
    await expect(markdown).toHaveAttribute("href", /\/cpp-mutex\/index\.md$/);
    await page.goto(localPathFromHref((await markdown.getAttribute("href"))!));
    await expect(page.locator("body")).toContainText("# Mutex C++");
  });

  test("manifest and theme meta tags are valid and accessible", async ({
    page,
    request,
  }) => {
    const THEME_COLOR_LIGHT = "#a2c11c";
    const THEME_COLOR_DARK = "#13171f";
    const PWA_ENTRY_URL = "/?source=pwa";

    await page.goto("/");

    const manifestLink = page.locator('link[rel="manifest"]');
    await expect(manifestLink).toHaveAttribute("href", /\/manifest\.json$/);

    await expect(
      page.locator('meta[name="theme-color"][media*="light"]'),
    ).toHaveAttribute("content", THEME_COLOR_LIGHT);
    await expect(
      page.locator('meta[name="theme-color"][media*="dark"]'),
    ).toHaveAttribute("content", THEME_COLOR_DARK);

    const manifestResponse = await request.get("/manifest.json");
    expect(manifestResponse.ok()).toBe(true);

    const manifest = await manifestResponse.json();
    expect(manifest.id).toBe(PWA_ENTRY_URL);
    expect(manifest.start_url).toBe(PWA_ENTRY_URL);
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe(THEME_COLOR_LIGHT);
    expect(manifest.background_color).toBe("#ffffff");
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

    const hasPurpose = (purpose: string) =>
      manifest.icons.some(
        (icon: { purpose?: string }) => icon.purpose?.includes(purpose),
      );
    expect(hasPurpose("maskable")).toBe(true);
    expect(hasPurpose("any")).toBe(true);
    expect(manifest.shortcuts.length).toBeGreaterThan(0);

    const iconResponses = await Promise.all(
      manifest.icons.map((icon: { src: string }) => request.head(icon.src)),
    );
    for (const res of iconResponses) {
      expect(res.ok()).toBe(true);
    }

    await page.screenshot({
      path: "/opt/cursor/artifacts/pwa_home_page_theme.png",
      fullPage: false,
    });
  });

  test("a migrated post shows the diagram image and not raw Mermaid source", async ({
    page,
  }) => {
    await useBuiltBaseCss(page);
    await page.goto("/reverse-proxy-multidomain-docker/");

    const article = page.locator("main > article");
    await expect(article).toBeVisible();
    await expect(article.locator('code[data-lang="mermaid"]')).toHaveCount(0);
    await expect(article.locator("pre").filter({ hasText: "```mermaid" })).toHaveCount(
      0,
    );

    const diagrams = article.locator("figure.mermaid-diagram");
    await expect(diagrams).toHaveCount(3);
    await expect(article).not.toContainText("accTitle:");
    await expect(article).not.toContainText("flowchart TB");

    for (const diagram of await diagrams.all()) {
      const light = diagram.locator("img.mermaid-diagram-light");
      await expect(light).toBeVisible();
      await expect(light).toHaveAttribute("src", /\/mermaid\/[^/]+\.svg$/);
      await expect(light).toHaveAttribute("alt", /.+/);
      await expect
        .poll(async () =>
          light.evaluate(
            (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
          ),
        )
        .toBe(true);

      const src = await light.getAttribute("src");
      expect(src).toBeTruthy();
      const svg = await page.request.get(src!);
      expect(svg.ok()).toBe(true);
      const svgText = await svg.text();
      const viewBox = svgText.match(/viewBox="([^"]+)"/)?.[1]?.trim().split(/\s+/);
      const intrinsicWidth = Number(viewBox?.[2]);
      expect(intrinsicWidth).toBeGreaterThan(0);
      expect(svgText).toMatch(new RegExp(`<svg[^>]*\\swidth="${intrinsicWidth}"`));
      const rendered = await light.evaluate((img: HTMLImageElement) => {
        const section = img.closest("section");
        return {
          width: img.getBoundingClientRect().width,
          column: section?.getBoundingClientRect().width ?? 0,
        };
      });
      expect(rendered.width).toBeLessThanOrEqual(
        Math.min(intrinsicWidth, rendered.column) + 2,
      );
    }
  });
});
