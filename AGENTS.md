# AGENTS.md - Skills for FreeHand Agent Harness

This file documents all available skills for FreeHand. When working on a task, read the relevant skill SKILL.md files in `~/.freehand/skills/<skill-name>/SKILL.md` before proceeding.

## Available Skills (108)

### Design & Creative

| Skill | Description |
|-------|-------------|
| banner-design | Designs banners for social media, ads, website heroes, and print. 22 styles across 8+ platforms. |
| brand | Brand voice, visual identity, messaging frameworks, asset management, brand consistency. |
| design | Unified design toolkit: logos (55 styles), CIP (50 deliverables), banners, icons (15 styles), social photos, HTML presentations. |
| design-system | Token architecture (primitive→semantic→component), component specifications, CSS variables, spacing/typography scales, slide generation. |
| design-taste-frontend | Anti-slop frontend skill (v2.5.1) - builds professional websites at figma.com/x.ai level. Uses art direction, real photos, browser-based finish gate. |
| frontend-design | Distinctive, intentional visual design. Aesthetic direction, typography, choices that don't read as templated. |
| frontend-ui-engineering | Component architecture, design systems, state management, responsive design, WCAG 2.1 AA accessibility. |
| slides | Strategic HTML presentations with Chart.js, design tokens, responsive layouts, copywriting formulas. |
| ui-styling | Beautiful, accessible UIs with shadcn/ui + Tailwind, canvas-based visual designs. |
| ui-ux-pro-max | UI/UX intelligence: 79 styles, 192 palettes, 74 font pairings, 119 UX guidelines, 105 icons, 17 GSAP presets, 25 chart types, 22 stacks. |

### Development Workflow

| Skill | Description |
|-------|-------------|
| caveman | Terse caveman voice - answer first, fluff gone, every technical fact kept. ASD-STE100 controlled English. Modes: /caveman, /ultracave, /megacave. |
| karpathy-guidelines | Behavioral guidelines from Andrej Karpathy: Think Before Coding, Simplicity First, Surgical Changes, Goal-Driven Execution. |
| ponytail | Lazy senior dev mode - minimal changes that fully solve the task. Three levels: lite, full, ultra. |
| ruflo | Multi-agent orchestration platform. 100+ agents, hierarchical/mesh swarms, HNSW memory, 314 MCP tools, 30+ plugins. |
| unreal-engine | Unreal Engine workflows: project init, submodules, Git LFS, CI/CD, builds, plugins, fork sync. Shortcuts: ue setup, ue build, ue editor, ue genproj, ue plugin, ue sync. |
| webstack-conventions | Next.js 16 (App Router), React 19, Tailwind 4, TypeScript 5, Supabase conventions. |

### Memory & Knowledge

| Skill | Description |
|-------|-------------|
| hindsight-local | Persistent agent memory via embedded Hindsight (uvx hindsight-embed). No server. Retain/Recall/Reflect. |
| hindsight-self-hosted | Shared team memory via self-hosted Hindsight server. Requires hindsight CLI + config. |
| hindsight-cloud | Shared team memory via Hindsight Cloud (managed). Requires API key from https://ui.hindsight.vectorize.io. |
| graphify | Turns codebase into queryable knowledge graph via deterministic tree-sitter AST parsing. /graphify . to build, /graphify query "..." to search. |

### Security

| Skill | Description |
|-------|-------------|
| nvidia-key-audit | Audits nvapi- credentials against integrate.api.nvidia.com/v1. Diagnoses 403/404/410/503 responses. |
| pentesting-everything | Guides authorized penetration testing with PentestingEverything knowledge base. Lawful use only. |
| reverse-engineer-anything (REA) | Reverse engineers native, managed, Electron/JS, packaged, firmware, browser targets. Builds AgentEnv bundles. |

### Agent Orchestration

| Skill | Description |
|-------|-------------|
| caveman | Terse caveman voice - answer first, fluff gone, every technical fact kept. |
| ruflo | Multi-agent orchestration platform (formerly claude-flow). |

### Development Lifecycle (Matt Pocock Skills)

| Skill | Description |
|-------|-------------|
| ask-matt | Router over user-invoked skills - asks which skill or flow fits your situation. |
| grill-with-docs | Grilling session that builds domain model, updating GLOSSARY.md and ADRs inline. |
| triage | Moves issues through a state machine of triage roles. |
| improve-codebase-architecture | Scans codebase for deepening opportunities, presents visual HTML report. |
| setup-matt-pocock-skills | Configures this repo (issue tracker, triage labels, domain doc layout). |
| to-spec | Turns current conversation into a spec and publishes to issue tracker. |
| to-tickets | Breaks plan/spec/conversation into tracer-bullet tickets with blocking edges. |
| implement | Builds work from spec/tickets, drives /tdd at seams, closes with /code-review. |
| implement-spec | Implements whole spec on integration branch via subagents, then /code-review. |
| wayfinder | Plans work as shared map of decision tickets on issue tracker, resolves one at a time. |
| retro | Suggests improvements to coding agent environment after session. |

### Engineering - Model-Invoked (Matt Pocock)

| Skill | Description |
|-------|-------------|
| prototype | Builds throwaway prototype (single HTML for state/logic, or UI variations). |
| diagnosing-bugs | Disciplined diagnosis loop: feedback loop → minimise → hypothesise → instrument → fix → regression-test. |
| research | Investigates question against high-trust primary sources, captures findings as cited Markdown. |
| tdd | Test-driven development - red-green-refactor loop, one vertical slice at a time. |
| domain-modeling | Builds and sharpens project's domain model, challenges terms against glossary. |
| codebase-design | Shared discipline/vocabulary for designing deep modules: behavior behind small interface at clean seam. |
| code-review | Two-axis review of diff: Standards + Spec, parallel sub-agents. |
| pr | PR body shape: summary as smallest visual, before/after evidence, merge-danger call. |
| wizard | Generates interactive bash wizard for human-only steps (provisioning, CI secrets, migrations). |

### Productivity - User-Invoked (Matt Pocock)

| Skill | Description |
|-------|-------------|
| grill-me | Relentless interview about plan/design until every branch resolved. |
| handoff | Compacts current conversation into handoff doc for another agent to continue. |
| teach | Teaches user a new skill/concept over multiple sessions using current dir as stateful workspace. |
| to-questionnaire | Turns unanswerable decision into Markdown questionnaire for async completion. |
| wait-what | Fires when message doesn't land - agent re-pitches in plain English using GLOSSARY.md. |

### Productivity - Model-Invoked (Matt Pocock)

| Skill | Description |
|-------|-------------|
| grilling | Interview primitive behind grill-me, grill-with-docs, triage, wayfinder, improve-codebase-architecture. |
| writing-for-agents | Writing documents for agents: skills, AGENTS.md/CLAUDE.md, pointer docs. |

### Misc (Matt Pocock)

| Skill | Description |
|-------|-------------|
| git-guardrails-claude-code | Git guardrails for Claude Code. |
| migrate-to-shoehorn | Migrates to Shoehorn. |
| scaffold-exercises | Scaffolds exercise files. |
| setup-pre-commit | Sets up pre-commit hooks. |

### In-Progress / Experimental (Matt Pocock)

| Skill | Description |
|-------|-------------|
| chief-of-staff | Chief of staff agent. |
| claude-handoff | Claude session handoff. |
| loop-me | Loop mechanism. |
| setup-ts-deep-modules | TypeScript deep modules setup. |
| software-factory | Software factory. |
| writing-beats | Writing beats. |
| writing-fragments | Writing fragments. |
| writing-shape | Writing shape. |

### Superpowers Framework Skills

| Skill | Description |
|-------|-------------|
| using-superpowers | Bootstrap - loads at session start, requires skill invocation before ANY response. |
| brainstorming | MUST use before creative work - finds what human actually wants. |
| systematic-debugging | Iron Law: NO FIXES WITHOUT ROOT CAUSE INVESTIGATION FIRST. |
| writing-plans | Create implementation plans before touching code. |
| executing-plans | Inline execution of implementation plans. |
| subagent-driven-development | Execute plans with independent tasks via subagents. |
| dispatching-parallel-agents | Dispatch parallel agents for independent work. |
| verification-before-completion | Evidence before assertions - run verification commands first. |
| requesting-code-review | Request review before merging major features. |
| receiving-code-review | Process feedback with technical rigor, not blind implementation. |
| test-driven-development | Write tests BEFORE implementation code. |
| diagnosing-superpowers | Diagnose why a superpowers session failed. |
| finishing-a-development-branch | Decide how to integrate completed work. |
| using-git-worktrees | Ensure isolated workspace for feature work. |
| writing-skills | Create, edit, or verify skills before deployment. |

### Anthropic Official Skills

| Skill | Description |
|-------|-------------|
| docx | Document creation and editing for .docx files. |
| pdf | PDF document creation and editing. |
| pptx | PowerPoint presentation creation and editing. |
| xlsx | Excel spreadsheet creation and editing. |
| mcp-builder | Guide for creating high-quality MCP servers in Python (FastMCP) or Node/TypeScript. |
| web-artifacts-builder | Suite of tools for creating complex web artifacts using React, Tailwind CSS, shadcn/ui. |
| webapp-testing | Toolkit for interacting with and testing local web applications using Playwright. |
| frontend-design | Guidance for distinctive, intentional visual design. |
| internal-comms | Resources for writing internal communications using company formats. |
| doc-coauthoring | Structured workflow for co-authoring documentation. |
| brand-guidelines | Brand guidelines and identity skills. |
| canvas-design | Canvas design skill. |
| algorithmic-art | Algorithmic art generation. |
| theme-factory | Toolkit for styling artifacts with themes. 10 pre-set themes. |
| slack-gif-creator | Knowledge and utilities for creating animated GIFs optimized for Slack. |
| claude-api | Reference for the Claude API / Anthropic SDK. |
| academy-guide | Recommends courses, tutorials, use cases from Claude Academy. |
| discernment-nudge | Invokes before finalizing substantive answers to ensure quality. |
| skill-creator | Create new skills, modify/improve existing skills, measure performance. |
| template-skill | Skill template - replace with description and instructions. |

---

## How to Use Skills with FreeHand

1. **Read the relevant SKILL.md** before starting a task:
   ```bash
   cat ~/.freehand/skills/<skill-name>/SKILL.md
   ```

2. **Apply the skill's rules** to your task - each skill has specific rules, triggers, and workflows.

3. **For coding tasks**, use skills like:
   - `tdd` - write tests first, then implementation
   - `code-review` - review diffs before committing
   - `debugging-and-error-recovery` - systematic debugging when things fail
   - `refactoring` - simplify code without changing behavior

4. **For design tasks**, use skills like:
   - `frontend-ui-engineering` - build accessible UIs
   - `design-taste-frontend` - build professional company websites
   - `banner-design` - create social media banners

5. **For documentation**, use skills like:
   - `doc-coauthoring` - co-author documentation
   - `documentation-and-adrs` - write ADRs and API docs
   - `writing-for-agents` - write documents agents can read

---

## Skill Locations

- **Skill SKILL.md files:** `~/.freehand/skills/<skill-name>/SKILL.md`
- **Opencode skills:** `~/.opencode/skills/<skill-name>/SKILL.md`
- **Superpowers skills:** `~/.cache/opencode/packages/superpowers@git+https:/github.com/obra/superpowers.git/node_modules/superpowers/skills/<skill-name>/SKILL.md`

---

*Generated from opencode skills installation. Total: 108 skills + 66 agency agents + 16 superpowers framework skills.*