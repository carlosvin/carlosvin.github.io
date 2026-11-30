---
title: "Three UI Experiences for Promptable Apps"
slug: three-ui-skills-promptable-apps
description: "How the TanStack promptable template places the prompt: a hidden side panel, a prompt-first page, or a fully agentic shell. Same server functions and shared A2UI chat surface; one experience per site."
date: 2026-11-30
lang: en
toc: true
extra:
  preview_image: /img/three-ui-skills-promptable-apps.png
taxonomies:
  tags: ["ai", "react", "typescript", "tanstack-start", "tanstack-ai", "architecture", "ux", "frontend", "enterprise", "mantine"]
---

[Building AI-promptable full-stack apps](@/building-ai-promptable-fullstack-apps/index.md) fixed the contract under the screen: every external service sits behind an interface, schemas cross boundaries with `Schema.parse()`, and the UI and the assistant call the same server functions. That contract still leaves a product decision open. What does a person see on first paint, and where does the prompt live?

The template answers with **three UI experiences** and **two UX Agent Skills**. Side and prompt-first share `promptable-ux` because they still have domain screens. The fully agentic shell is `agentic-ux`. All three reuse the same dynamic chat core: assistant Markdown plus allowlisted [A2UI](https://a2ui.org/) surfaces from view tools.

- **Promptable UI (side).** Skill `promptable-ux`. `PROMPT_CONCEPT=side` (or unset). First paint is the domain screen; the prompt starts closed.
- **Prompt-first.** Skill `promptable-ux`. `PROMPT_CONCEPT=prompt-first`. First paint is the conversation; drill-down still lands on real routes.
- **Agentic shell.** Skill `agentic-ux`. `PROMPT_CONCEPT=agentic`. First paint is the prompt, and there are no domain screens beside it.

- [GitHub repository](https://github.com/carlosvin/tanstack-fullstack-ai-template)
- [Side demo](https://fullstack-promptable-app-example.netlify.app)
- [Prompt-first demo](https://fullstack-promptable-prompt-first.netlify.app)
- [Agentic demo](https://fullstack-promptable-agentic.netlify.app)

One codebase builds all three. Each Netlify **site** sets one `PROMPT_CONCEPT` and keeps that declaration. A new app that has not chosen yet should be asked which of the three to build. The answer gets recorded. Scaffolding waits.

![Three wireframes: a task list with chat closed behind an Open AI control, a prompt-first page with a pinned composer and a route link, and an agentic shell whose cards come from a tool result.](./shells.svg)

*One codebase, one experience per site. The server functions underneath do not change when the shell does.*

## What every shell inherits

The UX skills are companions of `tanstack-promptable-fullstack-app-template`. They place the prompt and compose the chat surface. They leave schemas, loaders, authorization, and the agent loop on the architecture skill.

![Architecture diagram: side panel, prompt-first, and agentic shell all enter one chat endpoint. Auth and TraceabilityContext sit on the shared stack. Route-based shells may navigate. The agentic shell re-renders from the tool result.](./shared-contract.svg)

*Chrome is a site setting. The prompt stack, the auth ticket, and the server functions are shared.*

Shared rules:

1. **The prompt exists only when AI is configured.** `getAIAvailability()` gates it. A greyed-out composer is a second product. Omit the prompt and leave the rest of a route-based app usable. The agentic shell has no domain UI behind the prompt, so an unconfigured site shows an empty configuration state.
2. **One prompt stack.** `/api/chat`, the system prompt (base instructions, navigation manifest where routes exist, current user, browser context), and an explicit `agentLoopStrategy: maxIterations(N)`. Conversation state mounts on the root layout, so a route change or a scroll keeps the thread.
3. **One dynamic chat core.** `ChatThread` reuses `AgenticMessageItems`. View tools (`showTasksView`, `showTaskView`) register for every mode. Assistant replies are Markdown (GFM) plus allowlisted A2UI when a view tool returns data. Side and prompt-first add `navigate` and `invalidateRouter` on top; agentic does not.
4. **Mobile first, both color schemes.** A usable layout at the narrowest width, then more room as the viewport grows. Theme tokens, one icon library.
5. **Authorization stays on the server.** Hiding a button is presentation. Mutations still pass the access ticket, and writes still carry `TraceabilityContext`.
6. **User Menu in the app bar.** Avatar or initials opens account-only Settings. Side and prompt-first use the `/settings` route. Agentic opens Settings as an in-shell modal — not a domain route.

Route-based experiences add a navigation manifest built from the router (`routesById`, route descriptions, `.describe()` on search fields). A new screen is missing from the assistant until it is in that manifest. Dynamic routes need a current-location rule so "this task" resolves to the id on screen. Filters stay in validated search params. Overview cards and detail pages call the same loaders.

The agentic shell drops `navigate`, `invalidateRouter`, and the manifest. There is one route. After a write, the host re-renders from the new tool result. `browserContext` keeps timezone and locale and drops path and search.

## Promptable UI (side)

Use this when browsing, filtering, and detail pages are the job, and the assistant helps with what is already on screen. Operational consoles, review queues, and admin tools belong here. Extending this template as-is uses this concept.

The current route is the product: overview, list, or detail. The prompt starts closed. A persistent control on every screen opens it, including when the header collapses on a narrow viewport (`aria-label="Open AI chat"` in the reference app). Wide viewports use a side panel. The narrowest viewport may cover the screen. Closing the panel returns to the same route and keeps the thread. Opening it must keep the URL search state. An internal link in an assistant message navigates while the panel and the thread stay put.

A column that is always visible is the prompt-first **concept**. Ship one surface.

In the reference app, `AppLayout` mounts `ChatDrawer` closed. `Header` opens it and hosts the User Menu. The panel is a right-side drawer and becomes the full viewport below the `sm` breakpoint. It is not an `AppShell.Aside`.

Inside the drawer, the same chat core as the other experiences runs: Markdown replies, tool-status labels, thinking state, errors in an alert, and interactive A2UI when a view tool fires. Enter sends. Shift+Enter inserts a newline. Suggested prompts can come from `docs/help.md`.

Every area the prompt can open also has a visible control, so the app works before the model replies.

## Prompt-first

Use this when the job starts as a question and the screen is the evidence. The prompt is on screen at first paint. It is the top of the experience, pinned to the bottom of the viewport: a stage for the thread, a composer that stays reachable.

Layout, top to bottom:

1. **App bar.** Product identity, current location, User Menu. Keep it small.
2. **Conversation stage.** Empty state: welcome text and starter chips. Later: a scrollable thread with Markdown, tables, internal route links, and the same A2UI surfaces as the other shells.
3. **Bottom-pinned composer.** Autosizing input, send and stop, quick actions. In this template it sits in `AppShell.Footer`.
4. **Drill-down routes.** Lists, detail views, and forms stay on real routes (`/tasks`, `/tasks/$taskId`) with the same loaders as the rest of the app. The composer remains available so a command can refer to the record on screen.

The landing surface is the conversation. Stacking the full dashboard under the composer produces two products on one page. When AI is off, the ordinary overview stands on its own and the prompt is absent.

This shell shares `PromptChatProvider` with side (thread state and opened A2UI detail views survive navigation). It does not also mount `ChatDrawer`.

The enterprise property worth keeping: a filtered list still has a URL. A link in the thread, a bookmark, and an audit review land on the same route.

## Agentic shell

Use this when the conversation is the product and a parallel information architecture would only duplicate the tools. The cost is explicit. Shareable filtered URLs and in-app navigation go away. Pick the shell when that cost is acceptable: a focused internal assistant, a single-purpose operator, a surface whose screens would otherwise be thin wrappers over the same tool calls.

The reference shell is product identity plus User Menu in the app bar, a centered column, and a bottom-pinned composer. The column and the composer share one width, capped so a line stays readable on a wide monitor. Empty state starters ask for views (`Show my tasks`, a status filter, a priority filter). They do not point at dashboards. Tool status is a sentence (`showing tasks`). A list answer is one short sentence plus the view. The view already shows titles, statuses, and owners.

"My tasks" means every task. `assignee` is set when the person names someone. A demo visitor identity is not a filter, and the list tool drops that email before it queries. Greetings and "what can you do" stay text. A route-shaped markdown link becomes the next prompt, because this shell has no pages.

The model returns data. It does not return markup. The kit decides the renderer. This template's kit is Mantine 9 and `lucide-react`. There is no iframe guest document and no `dangerouslySetInnerHTML` from tool output.

![A data-only tool result becomes an allowlisted A2UI surface in the host. Unknown component types draw nothing. The host never injects raw HTML.](./agentic-render.svg)

*Closed catalog only. The host draws allowlisted A2UI nodes. Raw HTML from a tool or the model never enters this page.*

**Closed catalog.** `showTasksView` and `showTaskView` return task data. `presentation` chooses the layout: `"cards"` (or omit), `"table"`, `"kanban"`, `"timeline"`, or `"chart"`. `buildTaskViewMessages` turns the payload into A2UI messages. `acceptA2uiMessages` drops any component type outside the catalog before `processMessages`. The host renders with `useA2uiProcessor` and `Surface`, mapped onto the existing `MantineProvider`. The map covers layout, typography, inputs, feedback, overlays, tables, timeline nodes, chart widgets, and the rest of the allowlist. An unknown type draws nothing. People-facing text uses `literalString`. A list row is one control for the whole card. Above 20 matches, list presentations keep the full count in the heading and say how many rows are shown.

`@a2ui-bridge/react-mantine` peers Mantine 8 and a second icon set. This template keeps `@a2ui-bridge/core` and `@a2ui-bridge/react` and maps the catalog in the host.

**UI actions stay on the host.** `open-task` with one id opens that detail from data the thread already holds, or loads it from the repository, and spends no extra model turn. The seed repository replays earlier tool results at the start of the next chat turn, because a new serverless instance does not keep the in-memory write. `back-to-list` is an ordinary prompt. `toggle-select` / `mark-selected` track host selection and turn into a single bulk-status prompt. Unknown action names are ignored.

**Security.** Validate A2UI payloads with a strict schema, strip dangling child references, and seal component ids so `literalString` text cannot be read as a child id. Writes still use the auth ticket and `TraceabilityContext`. Log tool latency and render failures through the observability interface.

Side and prompt-first are not a different renderer. They mount the same `AgenticMessageItems` inside `ChatDrawer` or the prompt-first landing, then add routes and client navigation on top.

## How an agent is supposed to choose

Install the architecture skill, then the UX skill that matches the declaration:

```bash
npx skills add carlosvin/tanstack-fullstack-ai-template --skill tanstack-promptable-fullstack-app-template

# Route-based experiences (side or prompt-first)
npx skills add carlosvin/tanstack-fullstack-ai-template --skill promptable-ux

# Fully agentic shell (no domain screens)
npx skills add carlosvin/tanstack-fullstack-ai-template --skill agentic-ux
```

For a route-based app, load `promptable-ux`. Load `agentic-ux` as well when you touch the shared A2UI chat core those shells reuse. For a tool-only shell, load `agentic-ux` (and `promptable-ux` only if you are comparing concepts). `npx skills add carlosvin/tanstack-fullstack-ai-template --list` shows the full set, including `observability-and-env`, `reference-tech-stack`, and `repository-architecture`.

Routing inside the skills:

| The work | Load |
| --- | --- |
| Side panel, prompt bar, assistant markdown, mobile layout, navigation manifest, User Menu | `promptable-ux` |
| Agentic shell, A2UI catalog / host, view presentations, tool-only chrome | `agentic-ux` |
| Schemas, routes, tools, server boundaries, availability gate | `tanstack-promptable-fullstack-app-template` |
| Which package this template uses | `reference-tech-stack` |
| File paths and widget snippets | `AGENTS.md` in the template |

Pressure checks live next to the skills and run with `pnpm skills:waza`. A few of them are worth knowing as review questions:

- Moving the reference app's chat into an always-visible column is a concept change. Ask before switching. Leave `PROMPT_CONCEPT=side` in place on that site.
- A scaffold that has not named a shell stops and asks. It does not guess.
- Flattening assistant replies to plain text fails the skills. Tables, code, internal links, and A2UI views stay.
- An agentic deployment does not grow a navbar, a drawer, or a drill-down route beside the shell.

## A portfolio rule

Classify the app before the first route exists.

1. Name the primary actor and the first thing they must see: a queue, a question, or a conversation.
2. Set `PROMPT_CONCEPT` and store that choice with the architecture decision.
3. Install the architecture skill and the UX skill that owns the choice (`promptable-ux` or `agentic-ux`).
4. Keep schema, repository, and authorization work on the architecture skill. The UX skill changes composition.

Three Netlify sites from this repository are the reference for that rule: same build, three declared experiences, three review checklists. Teams can add a domain by following the architecture flow (schema, repository, server function, tool, route, and — for chat surfaces — a view tool plus A2UI message builder). The shell they already declared decides whether that route is a page people navigate, a page the prompt drills into, or a view the agent renders from the tool result.

- [Architecture, the previous post](@/building-ai-promptable-fullstack-apps/index.md)
- [Repository](https://github.com/carlosvin/tanstack-fullstack-ai-template)
- [Side](https://fullstack-promptable-app-example.netlify.app) · [Prompt-first](https://fullstack-promptable-prompt-first.netlify.app) · [Agentic](https://fullstack-promptable-agentic.netlify.app)
