# @zerohuman/runtime

**Protocol-driven agent orchestration engine** — reads ZeroHuman protocol definitions and runs them as bounded, observable multi-agent workflows.

## What it does

The runtime takes a ZeroHuman package (a repository with `zerohuman.yaml` and protocol objects), parses all definitions, assembles agent instructions, and executes tasks using the OpenAI API as the orchestration substrate.

```
┌─────────────────────┐     ┌─────────────────────┐     ┌─────────────────────┐
│  ZeroHuman Package  │────▶│   Runtime Engine     │────▶│  Agent Execution    │
│                     │     │                      │     │                     │
│  zerohuman.yaml     │     │  Loader → Resolver   │     │  OpenAI API calls   │
│  tools/             │     │  → Catalog → Agents  │     │  Tool invocation    │
│  skills/            │     │  → Policy engine     │     │  Handoff delegation │
│  capabilities/      │     │  → Instruction asm   │     │  Artifact emission  │
│  profiles/          │     │  → Approval gates    │     │  Tracing & events   │
│  policies/          │     │                      │     │                     │
└─────────────────────┘     └─────────────────────┘     └─────────────────────┘
```

## Install

```bash
npm install
```

## CLI Usage

### Inspect a package

```bash
# Inspect a local ZeroHuman package
npx tsx src/cli.ts inspect --package ./examples/support-triage-demo

# Show assembled instructions for a specific profile
npx tsx src/cli.ts inspect --package ./examples/support-triage-demo \
  --profile triage-controller --instructions --resolution
```

### Validate a package

```bash
npx tsx src/cli.ts validate --package ./examples/support-triage-demo
```

### Run a task

```bash
# Run a task against a profile (requires OPENAI_API_KEY)
npx tsx src/cli.ts run \
  --package ./examples/support-triage-demo \
  --profile triage-controller \
  --model gpt-4o \
  "Triage this ticket: Customer reports double billing on invoice #4821"

# With auto-approval (no interactive prompts)
npx tsx src/cli.ts run \
  --package ./examples/support-triage-demo \
  --profile triage-controller \
  --approval auto \
  "Customer cannot log in after password reset"

# Output as JSON
npx tsx src/cli.ts run \
  --package ./examples/support-triage-demo \
  --profile triage-controller \
  --json \
  "Feature request: dark mode for the dashboard"
```

### View resolved catalog

```bash
npx tsx src/cli.ts catalog --package ./examples/support-triage-demo
```

## Programmatic API

```typescript
import { Runtime } from '@zerohuman/runtime';

// Load a package
const runtime = await Runtime.load({
  root: './path/to/package',
  model: 'gpt-4o',
});

// Inspect
console.log(runtime.listProfiles());
console.log(runtime.listTools());
console.log(runtime.listCapabilities());
console.log(runtime.describeProfile('my-profile'));

// Run a task
const result = await runtime.runTask({
  profile: 'my-profile',
  input: 'Do the thing.',
});

console.log(result.finalOutput);
console.log(result.artifacts);
console.log(result.traceId);
console.log(result.toolCalls);
console.log(result.handoffs);
console.log(result.events);
```

### Multi-package loading

```typescript
const runtime = await Runtime.load({
  packages: [
    './packages/mautic-pack',
    './packages/content-pack',
    'zerohuman-labs/support-triage',  // downloads from GitHub
  ],
  model: 'gpt-4o',
});
```

### Event subscription

```typescript
runtime.on('tool.called', (event) => {
  console.log(`Tool called: ${event.data.tool}`);
});

runtime.onAny((event) => {
  console.log(`[${event.type}] ${JSON.stringify(event.data)}`);
});
```

## Architecture

```
src/
  cli.ts                        CLI entry point
  index.ts                      Public API exports
  types/
    protocol.ts                 Zod schemas + TypeScript types for all protocol objects
  loader/
    PackageLoader.ts            Loads zerohuman.yaml + all protocol objects from disk
    RemoteResolver.ts           Downloads packages from GitHub when needed
  resolver/
    CatalogResolver.ts          Merges packages into unified catalog with cross-references
    InstructionAssembler.ts     Assembles agent instructions in deterministic precedence order
  openai/
    AgentFactory.ts             Creates agent definitions from resolved profiles
    ToolFactory.ts              Wraps protocol tools as OpenAI function tools
  execution/
    TaskRunner.ts               Orchestrates the full run loop (tools, handoffs, artifacts)
    PolicyEngine.ts             Enforces tool controls, network policy, data sensitivity
    ApprovalGate.ts             Interactive and automatic approval for gated tool calls
    ArtifactEmitter.ts          Creates and manages structured artifacts
    EventBus.ts                 Runtime event system for observability
  runtime/
    Runtime.ts                  Main public API class
```

## Protocol Objects

The runtime loads and processes all ZeroHuman protocol objects:

| Object | File | Purpose |
|--------|------|---------|
| Manifest | `zerohuman.yaml` | Package declaration, metadata, object list |
| Tool | `tools/*/tool.yaml` | External integration (API/CLI) with schema + auth + permissions |
| Skill | `skills/*/SKILL.md` | Reusable procedural knowledge (YAML frontmatter + Markdown) |
| Capability | `capabilities/*/capability.yaml` | Bundle of tools + skills + policies |
| Profile | `profiles/*/profile.yaml` | Agent role definition (model, budgets, capabilities) |
| Policy | `policies/*/policy.yaml` | Governance rules (tool controls, network, data sensitivity) |
| Soul | `profiles/*/SOUL.md` | Agent identity, values, boundaries |
| Heartbeat | `profiles/*/HEARTBEAT.md` | Run-loop checklist for consistent operation |

## Instruction Assembly Order

Instructions are assembled in deterministic precedence order:

1. **System prefix** — runtime identification
2. **Policy constraints** — hard rules from policy.yaml
3. **Soul** — identity, values, boundaries
4. **Profile purpose** — role definition
5. **Heartbeat** — operational procedure
6. **Skills** — procedural knowledge from capabilities
7. **Budget limits** — token and cost constraints
8. **Tool descriptions** — available tools and operations
9. **Artifact requirements** — expected output types
10. **Task context** — user input (highest priority)

## Policy Enforcement

The policy engine enforces "most restrictive wins":

- **Tool controls** — allow/deny lists per tool per operation
- **Approval gates** — human-in-the-loop for sensitive operations
- **Network policy** — deny-by-default domain whitelisting
- **Data sensitivity** — redaction requirements per classification

## License

MIT
