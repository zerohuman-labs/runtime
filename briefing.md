Below is a developer briefing for a new repository called **`zerohuman-runtime`**.

# zerohuman-runtime — Repository Briefing

## 1. Purpose

`zerohuman-runtime` is the **multi-agent AI execution layer** for the ZeroHuman ecosystem.

Its job is to take a ZeroHuman package or organization catalog, load its protocol objects, assemble a runtime graph of agents, tools, skills, capabilities, profiles, policies, heartbeats, and souls, and then execute work using the **OpenAI Agents SDK** as the orchestration engine.

The OpenAI Agents SDK is designed specifically for agentic applications where models can use tools, hand off to specialized agents, stream results, and keep a trace of what happened. It supports core building blocks such as agents, tools, handoffs, sessions, and tracing. ([OpenAI Platform][1])

This repository is not the website, not the registry, and not the CLI. It is the **runtime** that turns ZeroHuman protocol definitions into a living execution system.

## 2. One-sentence definition

**zerohuman-runtime is a protocol-driven agent orchestration engine that reads ZeroHuman definitions and runs them as bounded, observable multi-agent workflows.**

## 3. Strategic role in the ecosystem

The broader ecosystem should be separated into layers.

`zerohuman` CLI installs and validates packages.

The registry/index backend discovers, validates, ranks, and resolves packages.

`zerohuman-runtime` is what actually executes them.

That means the runtime must be opinionated about:

* loading protocol objects
* dependency resolution
* agent composition
* handoffs
* tool exposure
* policy enforcement
* memory loading
* tracing
* artifact production
* task execution lifecycle

The runtime is the implementation of the “AI workcell” idea.

## 4. Core product goal

The runtime must let a developer or platform do this:

1. Load one or more ZeroHuman protocol packages.
2. Resolve capabilities, tools, skills, profiles, policies, heartbeat, and soul files.
3. Build one or more OpenAI Agents SDK agents from that definition set.
4. Attach the right tools and handoffs.
5. Execute a task or task queue.
6. Emit artifacts, traces, structured logs, and execution results.
7. Respect policy, approval, and escalation boundaries.

This should feel like the execution engine behind a protocol-defined AI team.

## 5. OpenAI Agents SDK alignment

This repository should be built directly on top of the OpenAI Agents SDK.

Important official behaviors to design around:

Agents are defined with instructions and optional configuration, then executed through `Runner.run(...)`. ([OpenAI GitHub][2])

Tools are first-class and can be attached to agents so the model can act using external functions and context. ([OpenAI GitHub][2])

Handoffs are first-class and are represented as tools to the model, which makes them a natural fit for ZeroHuman role delegation. ([OpenAI GitHub][3])

Tracing is built in and captures runs, agent spans, tool calls, handoffs, guardrails, and custom events. This is highly relevant because the runtime should be fully inspectable. ([OpenAI GitHub][4])

Because of that, `zerohuman-runtime` should not build its own orchestration abstraction from scratch unless necessary. It should use the Agents SDK as the execution substrate and add the ZeroHuman protocol interpretation layer on top.

## 6. Primary design principle

**Protocol in, runtime out.**

The runtime should not require developers to handcraft agent graphs in code for each use case.

Instead, developers should be able to point it at a ZeroHuman package or resolved catalog and let the runtime:

* parse definitions
* validate references
* create agents
* map handoffs
* attach tools
* create policies
* run work

That is the main value of this repository.

## 7. Repository responsibilities

`zerohuman-runtime` should do the following:

Load protocol packages from local filesystem, installed catalog path, or provided object graph.

Parse the ZeroHuman object model:

* `zerohuman.yaml`
* `tool.yaml`
* `skill.md`
* `capability.yaml`
* `profile.yaml`
* `policy.yaml`
* `heartbeat.md`
* `soul.md`

Build a normalized internal runtime graph.

Resolve profile-to-capability-to-tool/skill relationships.

Convert resolved profiles into OpenAI Agents SDK agents.

Convert profile delegation rules into handoffs.

Wrap executable tools into OpenAI function tools.

Run execution sessions against tasks.

Persist or emit traces, artifacts, and execution events.

Enforce runtime policy decisions such as:

* tool allow/deny
* approval gates
* escalation triggers
* output restrictions
* budget/token boundaries where supported externally

## 8. Repository non-responsibilities

`zerohuman-runtime` should not be responsible for:

* package publishing
* ecosystem indexing
* catalog moderation
* website rendering
* community workflows
* long-term package registry behavior

It can expose hooks for those systems, but it should stay focused on execution.

## 9. Recommended repository name

Preferred:

* `zerohuman-runtime`

Alternative:

* `runtime`

Recommendation: use `zerohuman-runtime` publicly and reserve `runtime` only as an internal package name or monorepo workspace alias. The explicit name is clearer and easier to reason about.

## 10. Runtime model

The runtime should use a layered object model.

### A. Package layer

Represents installed protocol packages.

### B. Catalog layer

Represents the merged set of all loaded objects.

### C. Resolution layer

Resolves inheritance, references, capabilities, and policy overlays.

### D. Runtime layer

Creates executable agents, tools, handoffs, memory scope, and sessions.

### E. Execution layer

Processes tasks, emits artifacts, and records traces.

This separation is important because package structure and runtime structure are not the same thing.

## 11. Core concepts the runtime must support

### Tool

A machine-executable action surface.

Examples:

* lookup a Mautic contact
* enroll contact in campaign
* fetch CRM account
* create Jira issue
* post Slack message

The runtime should wrap protocol-defined tools into OpenAI Agents SDK-compatible function tools.

### Skill

A text-based operating instruction.

A skill is not code. It is structured working guidance that becomes part of agent instructions.

Examples:

* how to segment a campaign safely
* how to escalate client-facing risks
* how to write a support response
* how to verify output quality before completion

### Capability

A business-function bundle.

A capability typically includes:

* tool references
* skill references
* optional policy references
* allowed data domains
* optional runtime constraints

Agents should normally receive capabilities, not loose tools and skills.

### Profile

The runtime role definition.

Profiles define:

* identity
* role purpose
* attached capabilities
* optional direct tool/skill additions
* delegation permissions
* allowed downstream handoffs
* memory scope
* communication style
* approval posture

A profile is what most directly maps to an OpenAI agent.

### Soul

Stable role identity.

This should be loaded into the long-lived instruction set for a role.

Examples:

* values
* tone
* priorities
* non-negotiables
* philosophy
* domain limits

### Heartbeat

Wake-up and execution loop.

This should be injected into the agent’s task-processing instructions.

Examples:

* how to orient on startup
* what to inspect first
* how to load current work
* when to escalate
* how to finalize artifacts

### Policy

Execution constraints.

Examples:

* no external publishing without approval
* no destructive actions
* redact sensitive data in summaries
* do not send outbound emails above threshold without approval

### Artifact

Structured output of work.

Examples:

* plan
* summary
* draft
* review
* issue list
* generated code
* execution log
* evaluation result

Artifacts should be explicit outputs of runtime work, not just implicit model text.

## 12. Mapping to OpenAI Agents SDK

This mapping should guide implementation.

ZeroHuman profile → OpenAI Agent

Capability references → tool set + instruction fragments

Skill text → instructions fragments

Soul text → base identity instructions

Heartbeat text → run-loop instructions

Profile delegation graph → handoffs

Executable tool definition → function tool wrapper

Task execution → `Runner.run(...)`

Execution trace → built-in tracing plus custom runtime events

This mapping is the heart of the repo.

## 13. Why handoffs are central

The OpenAI Agents SDK treats handoffs as first-class and represents them as tools available to the model. That makes them a natural fit for ZeroHuman delegation patterns, where a role like a triage profile transfers work to a specialist profile. ([OpenAI GitHub][3])

So the runtime should rely heavily on handoffs rather than trying to force all orchestration into one manager prompt.

Practical examples:

* Triage profile hands off to Mautic Specialist
* Ops Controller hands off to QA Reviewer
* Capability Factory Intake hands off to Tool Architect
* Content Strategist hands off to Video Script Specialist

## 14. Recommended runtime execution model

The runtime should support two main modes.

### Mode 1: Direct task execution

Input:

* task
* target profile
* loaded package set

Output:

* final output
* artifacts
* trace
* execution event log

This is the simplest mode and should be the first shipping target.

### Mode 2: Work queue execution

Input:

* queue of tasks
* routing profile or target profile rules
* runtime config

Output:

* processed tasks over time
* artifacts
* traces
* state transitions
* escalations

This is likely needed later for daemonized workers and operational systems.

## 15. Recommended developer experience

A developer should be able to do something like:

```ts
import { Runtime } from "zerohuman-runtime";

const runtime = await Runtime.load({
  root: "./.zerohuman/catalog",
  model: "gpt-5",
});

const result = await runtime.runTask({
  profile: "mautic-specialist",
  input: "Find inactive trial users and propose a reactivation segment.",
});
```

Or for a multi-package environment:

```ts
const runtime = await Runtime.load({
  packages: [
    "./packages/mautic-pack",
    "./packages/content-pack",
  ],
});
```

This should be the core API philosophy: easy to load, easy to execute, clear outputs.

## 16. Suggested public API

The runtime should expose a small but strong API.

### Loading

* `Runtime.load(...)`
* `Runtime.fromCatalog(...)`
* `Runtime.fromPackage(...)`

### Introspection

* `runtime.listProfiles()`
* `runtime.listCapabilities()`
* `runtime.listTools()`
* `runtime.describeProfile(id)`

### Execution

* `runtime.runTask(...)`
* `runtime.runSession(...)`
* `runtime.runWorkflow(...)` later
* `runtime.evaluate(...)` later

### Artifact access

* `result.artifacts`
* `result.traceId`
* `result.events`
* `result.finalOutput`

### Validation / diagnostics

* `runtime.validate()`
* `runtime.explainResolution(profileId)`

## 17. Recommended internal architecture

Suggested structure:

```text
src/
  index.ts
  runtime/
    Runtime.ts
    RuntimeConfig.ts
    TaskRunner.ts
    SessionRunner.ts
  loader/
    PackageLoader.ts
    CatalogLoader.ts
    FileResolver.ts
    MarkdownLoader.ts
  parser/
    ManifestParser.ts
    SkillParser.ts
    ProfileParser.ts
    CapabilityParser.ts
    PolicyParser.ts
  resolver/
    CatalogResolver.ts
    CapabilityResolver.ts
    ProfileResolver.ts
    DependencyResolver.ts
    InstructionAssembler.ts
  openai/
    AgentFactory.ts
    ToolFactory.ts
    HandoffFactory.ts
    TraceAdapter.ts
    GuardrailAdapter.ts
  execution/
    ArtifactEmitter.ts
    EventBus.ts
    ResultMapper.ts
    ApprovalGate.ts
    EscalationEngine.ts
  memory/
    MemoryStore.ts
    WorkingMemory.ts
    ArtifactMemory.ts
  types/
    protocol.ts
    runtime.ts
    artifacts.ts
  validation/
    SchemaValidator.ts
    ReferenceValidator.ts
    RuntimeValidator.ts
  examples/
  tests/
```

## 18. Language choice

Recommendation: **TypeScript first**.

Reasons:

* strong ecosystem for runtime services
* easy interop with Node servers and workers
* good fit if the rest of the ZeroHuman ecosystem is Node-based
* OpenAI has official TypeScript Agents SDK docs and package support alongside Python support. ([OpenAI Platform][1])

Python can come later if needed.

## 19. How instruction assembly should work

This is one of the most important pieces.

The runtime should not simply concatenate text files blindly.

It should assemble instructions in a deterministic order, for example:

1. runtime system prefix
2. policy-enforced constraints
3. soul
4. profile purpose and role definition
5. heartbeat
6. skills
7. task-specific context
8. artifact requirements
9. tool descriptions
10. handoff hints

This instruction assembly should be inspectable for debugging.

The runtime should expose:

* final assembled instructions
* source contributions
* precedence explanation

## 20. Proposed precedence model

Use a clear precedence hierarchy.

Highest priority:

1. runtime task input
2. policy hard constraints
3. profile-local overrides
4. capability defaults
5. skill instructions
6. heartbeat
7. soul
8. runtime global defaults

This makes the system predictable.

## 21. Tool execution model

Each protocol-defined tool should be turned into a function tool.

The runtime should provide an adapter layer where a tool definition becomes:

* input schema
* execution handler
* error mapping
* logging hooks
* permission checks
* trace span wrapping

OpenAI Agents SDK supports tools as part of agent execution, so the runtime should use that native model instead of inventing a separate parallel tool system. ([OpenAI GitHub][2])

## 22. Guardrails and policy enforcement

The runtime should have two levels of safety/control.

### Static policy checks

Before execution:

* can this profile use this tool
* can this profile hand off to this other profile
* is the task in allowed domain
* are required approvals missing

### Runtime checks

During execution:

* block disallowed tool calls
* redact prohibited outputs
* trigger escalation if risk flags appear
* require approval before irreversible actions

Even where the Agents SDK handles execution, the ZeroHuman runtime should be the layer that understands business policy.

## 23. Memory model

The first version should keep memory simple.

Recommended memory categories:

### Session memory

Data for one execution session.

### Working memory

Current task context, current artifact chain, recent steps.

### Artifact memory

References to prior outputs and structured artifacts.

### Profile memory

Optional longer-lived role-specific learned context.

The first release should not overcomplicate this. Memory can begin as explicit data passed into runs and artifact references rather than autonomous persistent self-editing memory.

## 24. Artifact model

Artifacts should be first-class runtime outputs.

Every task should optionally specify expected artifact types.

Examples:

* `plan`
* `segment_definition`
* `campaign_brief`
* `qa_review`
* `tool_spec`
* `code_patch`
* `release_note`

The runtime should standardize:

* artifact id
* type
* producer profile
* created at
* input refs
* content
* structured metadata

Artifacts should be available both in-memory and via event hooks.

## 25. Event model

The runtime should emit a structured event stream.

Examples:

* `runtime.loaded`
* `task.started`
* `profile.activated`
* `handoff.started`
* `tool.called`
* `tool.failed`
* `artifact.created`
* `approval.requested`
* `task.completed`
* `task.failed`

This makes the runtime embeddable into larger operational systems.

## 26. Tracing requirements

Tracing should be a first-class feature, not an afterthought.

The OpenAI Agents SDK already includes built-in tracing for runs, agents, generations, tools, handoffs, and guardrails. `zerohuman-runtime` should preserve that and add protocol-aware metadata on top. ([OpenAI GitHub][4])

Required behavior:

* tracing on by default in server runtimes
* attach profile/capability/package metadata to traces where possible
* provide trace IDs in every result
* allow trace export hooks
* support disabling tracing for sensitive environments

## 27. Real-world examples to support in examples/ directory

The repo should ship with concrete examples.

### Example 1: Mautic specialist

Package contains:

* Mautic tools
* segmentation skill
* campaign execution capability
* `mautic-specialist` profile
* safe outbound messaging policy
* heartbeat + soul

Task:
“Identify churn-risk trial users and prepare a reactivation recommendation.”

Expected flow:

* profile loads
* tools attached
* segmentation skill included
* no external send allowed without approval
* artifacts produced:

  * segment proposal
  * rationale
  * risk notes

### Example 2: Support triage team

Profiles:

* `triage-controller`
* `refund-specialist`
* `faq-specialist`

Task:
“Customer says they were double charged and wants refund status.”

Expected flow:

* triage profile starts
* hands off to refund specialist
* specialist uses billing tools
* final artifact includes case summary + action taken

This is a textbook handoff use case and aligns well with the Agents SDK model. ([OpenAI GitHub][3])

### Example 3: Capability factory

Profiles:

* `capability-intake`
* `tool-architect`
* `tool-engineer`
* `qa-reviewer`

Task:
“Create a HubSpot contact lookup tool.”

Expected flow:

* intake parses request
* handoff to architect for spec
* handoff to engineer for implementation planning
* handoff to QA for validation checklist
* output is a structured artifact set, not necessarily live execution

This example demonstrates the broader “AI team” pattern.

## 28. Minimum viable milestone

The first release should not try to solve everything.

### v0.1 must support

* loading a local protocol package
* parsing manifest, profile, capability, skill, heartbeat, soul, and tool definitions
* creating one or more OpenAI agents from profiles
* function tool wrapping
* simple handoff graph
* direct task execution
* assembled instruction inspection
* structured result output
* built-in trace pass-through
* example packages

### v0.2+

* policy engine
* approval gates
* work queue mode
* artifact persistence adapters
* richer memory model
* runtime evaluation harness
* multi-package merge conflict handling
* realtime/voice support if needed

## 29. Testing requirements

The repo should include:

* parser tests
* reference-resolution tests
* agent assembly snapshot tests
* tool adapter tests
* handoff graph tests
* integration tests using sample packages
* regression fixtures for malformed packages

At least one end-to-end test should run a small multi-agent handoff example.

## 30. Acceptance criteria

The milestone is complete when a developer can:

Load a package with a profile, capability, skill, soul, heartbeat, and one tool.

Run:

```ts
await runtime.runTask({
  profile: "mautic-specialist",
  input: "Propose a reactivation segment for inactive trial users."
});
```

And get:

* a final output
* a structured artifact list
* a trace id
* a list of emitted runtime events
* evidence that handoffs and tools executed correctly where applicable

## 31. Final implementation philosophy

Do not build `zerohuman-runtime` as a thin prompt wrapper.

Build it as a **protocol interpreter plus execution engine**.

Its value is not merely “call the OpenAI Agents SDK.”
Its value is:

* understanding ZeroHuman structure
* assembling bounded agent behavior
* making delegation explicit
* making tools portable
* making execution inspectable
* making artifacts first-class

That is what will make the runtime real.

If you want, I can next turn this into a stricter engineering spec with:

* exact TypeScript interfaces
* `zerohuman.yaml` references expected by the runtime
* sample `profile.yaml`, `capability.yaml`, `tool.yaml`
* and a proposed first `examples/mautic-specialist` package.

[1]: https://platform.openai.com/docs/guides/agents-sdk/?utm_source=chatgpt.com "Agents SDK | OpenAI API"
[2]: https://openai.github.io/openai-agents-python/quickstart/?utm_source=chatgpt.com "Quickstart - OpenAI Agents SDK"
[3]: https://openai.github.io/openai-agents-python/handoffs/?utm_source=chatgpt.com "Handoffs - OpenAI Agents SDK"
[4]: https://openai.github.io/openai-agents-python/tracing/?utm_source=chatgpt.com "Tracing - OpenAI Agents SDK"
