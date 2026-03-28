#!/usr/bin/env node
// ─── ZeroHuman Runtime CLI ──────────────────────────────────────────────────
// Console application that loads ZeroHuman protocol packages and runs agents.
//
// Usage:
//   zerohuman-runtime run --package ./path/to/package --profile my-profile "Do the thing"
//   zerohuman-runtime inspect --package ./path/to/package
//   zerohuman-runtime validate --package ./path/to/package

import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import { Runtime } from './runtime/Runtime.js';
import type { RuntimeEvent } from './types/protocol.js';

const program = new Command();

program
  .name('zerohuman-runtime')
  .description('ZeroHuman Protocol Runtime — execute AI agent workflows from protocol definitions')
  .version('0.1.0');

// ─── run ────────────────────────────────────────────────────────────────────

program
  .command('run')
  .description('Execute a task using a ZeroHuman package and profile')
  .argument('<input>', 'The task input / prompt to execute')
  .option('-p, --package <path>', 'Path or source to a ZeroHuman package', '.')
  .option('--profile <name>', 'Profile to activate (required)')
  .option('-m, --model <model>', 'LLM model to use', 'gpt-4o')
  .option('--approval <mode>', 'Approval mode: auto, interactive, deny', 'interactive')
  .option('--max-turns <n>', 'Maximum conversation turns', '20')
  .option('-v, --verbose', 'Show detailed runtime events')
  .option('--json', 'Output result as JSON')
  .action(async (input: string, opts: Record<string, string | boolean | undefined>) => {
    const spinner = ora('Loading ZeroHuman package…').start();

    try {
      const runtime = await Runtime.load({
        root: opts.package as string,
        model: opts.model as string,
        approvalMode: (opts.approval as 'auto' | 'interactive' | 'deny') || 'interactive',
        maxTurns: parseInt(opts['max-turns'] as string || '20', 10),
        verbose: !!opts.verbose,
      });

      spinner.succeed('Package loaded.');

      // Show catalog summary
      const profiles = runtime.listProfiles();
      const tools = runtime.listTools();
      const skills = runtime.listSkills();
      const caps = runtime.listCapabilities();

      console.log('');
      console.log(chalk.bold('📦 Catalog'));
      console.log(`   Profiles:     ${chalk.cyan(profiles.length.toString())}`);
      console.log(`   Capabilities: ${chalk.cyan(caps.length.toString())}`);
      console.log(`   Tools:        ${chalk.cyan(tools.length.toString())}`);
      console.log(`   Skills:       ${chalk.cyan(skills.length.toString())}`);

      // Determine which profile to use
      let profileName = opts.profile as string | undefined;
      if (!profileName) {
        if (profiles.length === 1) {
          profileName = profiles[0].name;
        } else {
          console.error(chalk.red(`\nMultiple profiles found. Use --profile to select one:`));
          for (const p of profiles) {
            console.error(`  ${chalk.yellow(p.name)} — ${p.role}`);
          }
          process.exit(1);
        }
      }

      console.log('');
      console.log(chalk.bold(`🤖 Activating profile: ${chalk.green(profileName)}`));

      // Show verbose events
      if (opts.verbose) {
        runtime.onAny((event: RuntimeEvent) => {
          const ts = event.timestamp.split('T')[1]?.slice(0, 8) || '';
          console.error(chalk.gray(`  [${ts}] ${event.type}: ${JSON.stringify(event.data).slice(0, 120)}`));
        });
      }

      // Run the task
      const runSpinner = ora('Running task…').start();

      const result = await runtime.runTask({
        profile: profileName,
        input,
        model: opts.model as string,
      });

      runSpinner.succeed(`Task completed in ${(result.duration / 1000).toFixed(1)}s`);

      if (opts.json) {
        console.log(JSON.stringify(result, null, 2));
      } else {
        // Display result
        console.log('');
        console.log(chalk.bold('─── Result ───────────────────────────────────────────'));
        console.log(result.finalOutput || chalk.gray('(no output)'));
        console.log(chalk.bold('──────────────────────────────────────────────────────'));
        console.log('');
        console.log(chalk.dim(`Trace ID:    ${result.traceId}`));
        console.log(chalk.dim(`Profile:     ${result.profileUsed}`));
        console.log(chalk.dim(`Tool calls:  ${result.toolCalls.length}`));
        console.log(chalk.dim(`Handoffs:    ${result.handoffs.length}`));
        console.log(chalk.dim(`Artifacts:   ${result.artifacts.length}`));
        console.log(chalk.dim(`Events:      ${result.events.length}`));

        if (result.toolCalls.length > 0) {
          console.log('');
          console.log(chalk.bold('Tool Calls:'));
          for (const tc of result.toolCalls) {
            const status = tc.approved ? chalk.green('✓') : chalk.red('✗');
            console.log(`  ${status} ${tc.tool}${tc.input.operation ? ` → ${tc.input.operation}` : ''}`);
          }
        }

        if (result.handoffs.length > 0) {
          console.log('');
          console.log(chalk.bold('Handoffs:'));
          for (const h of result.handoffs) {
            console.log(`  ${chalk.yellow('→')} ${h.from} → ${h.to}: ${h.reason}`);
          }
        }

        if (result.artifacts.length > 0) {
          console.log('');
          console.log(chalk.bold('Artifacts:'));
          for (const a of result.artifacts) {
            console.log(`  ${chalk.blue('◆')} ${a.type} (${a.artifact_id})`);
          }
        }
      }
    } catch (err) {
      spinner.fail('Failed.');
      console.error(chalk.red(err instanceof Error ? err.message : String(err)));
      process.exit(1);
    }
  });

// ─── inspect ────────────────────────────────────────────────────────────────

program
  .command('inspect')
  .description('Inspect a ZeroHuman package without executing')
  .option('-p, --package <path>', 'Path or source to a ZeroHuman package', '.')
  .option('--profile <name>', 'Show detailed info for a specific profile')
  .option('--instructions', 'Show the assembled instructions for a profile')
  .option('--resolution', 'Explain instruction resolution precedence')
  .action(async (opts: Record<string, string | boolean | undefined>) => {
    const spinner = ora('Loading package…').start();

    try {
      const runtime = await Runtime.load({
        root: opts.package as string,
      });

      spinner.succeed('Package loaded.');

      const profiles = runtime.listProfiles();
      const tools = runtime.listTools();
      const skills = runtime.listSkills();
      const caps = runtime.listCapabilities();

      console.log('');
      console.log(chalk.bold.underline('ZeroHuman Package Inspection'));
      console.log('');

      // Profiles
      console.log(chalk.bold('Profiles:'));
      for (const p of profiles) {
        console.log(`  ${chalk.green(p.name)} — ${p.role} (${chalk.dim(p.packageSlug)})`);
      }

      // Capabilities
      console.log('');
      console.log(chalk.bold('Capabilities:'));
      for (const c of caps) {
        console.log(`  ${chalk.cyan(c.name)} v${c.version} — ${c.description}`);
      }

      // Tools
      console.log('');
      console.log(chalk.bold('Tools:'));
      for (const t of tools) {
        console.log(`  ${chalk.yellow(t.name)} v${t.version} [${t.transport || 'n/a'}] — ${t.description}`);
      }

      // Skills
      console.log('');
      console.log(chalk.bold('Skills:'));
      for (const s of skills) {
        console.log(`  ${chalk.magenta(s.name)} — ${s.description || '(no description)'}`);
      }

      // Detailed profile inspection
      if (opts.profile) {
        const detail = runtime.describeProfile(opts.profile as string);
        if (!detail) {
          console.error(chalk.red(`\nProfile "${opts.profile}" not found.`));
          process.exit(1);
        }

        console.log('');
        console.log(chalk.bold.underline(`Profile: ${detail.profile.definition.name}`));
        console.log(`Role: ${detail.profile.definition.role}`);
        console.log(`Model: ${detail.profile.definition.model?.default || 'default'}`);

        if (detail.profile.definition.budgets) {
          console.log(`Budget: ${detail.profile.definition.budgets.per_run_tokens_max || '∞'} tokens/run, $${detail.profile.definition.budgets.monthly_usd_max || '∞'}/month`);
        }

        console.log(`Capabilities: ${detail.capabilities.map(c => c.definition.name).join(', ')}`);
        console.log(`Tools: ${detail.tools.map(t => t.definition.name).join(', ')}`);
        console.log(`Handoffs: ${detail.profile.handoffTargets.join(', ') || 'none'}`);
        console.log(`Soul: ${detail.profile.soul ? 'present' : 'missing'}`);
        console.log(`Heartbeat: ${detail.profile.heartbeat ? 'present' : 'missing'}`);

        if (opts.instructions) {
          console.log('');
          console.log(chalk.bold.underline('Assembled Instructions'));
          console.log(chalk.dim('─'.repeat(60)));
          console.log(detail.assembledInstructions);
          console.log(chalk.dim('─'.repeat(60)));
        }

        if (opts.resolution) {
          console.log('');
          console.log(chalk.bold.underline('Resolution Explanation'));
          console.log(runtime.explainResolution(opts.profile as string) || 'Not available');
        }
      }

      // Validation
      const validation = runtime.validate();
      console.log('');
      if (validation.valid) {
        console.log(chalk.green('✓ Package is valid'));
      } else {
        console.log(chalk.red('✗ Package has validation errors:'));
        for (const e of validation.errors) {
          console.log(chalk.red(`  • ${e}`));
        }
      }
      if (validation.warnings.length > 0) {
        for (const w of validation.warnings) {
          console.log(chalk.yellow(`  ⚠ ${w}`));
        }
      }
    } catch (err) {
      spinner.fail('Failed.');
      console.error(chalk.red(err instanceof Error ? err.message : String(err)));
      process.exit(1);
    }
  });

// ─── validate ───────────────────────────────────────────────────────────────

program
  .command('validate')
  .description('Validate a ZeroHuman package')
  .option('-p, --package <path>', 'Path or source to a ZeroHuman package', '.')
  .action(async (opts: Record<string, string | boolean | undefined>) => {
    const spinner = ora('Validating…').start();

    try {
      const runtime = await Runtime.load({
        root: opts.package as string,
      });

      const validation = runtime.validate();

      if (validation.valid && validation.warnings.length === 0) {
        spinner.succeed('Package is valid — no errors or warnings.');
      } else if (validation.valid) {
        spinner.warn(`Package is valid with ${validation.warnings.length} warning(s).`);
        for (const w of validation.warnings) {
          console.log(chalk.yellow(`  ⚠ ${w}`));
        }
      } else {
        spinner.fail(`Package has ${validation.errors.length} error(s).`);
        for (const e of validation.errors) {
          console.log(chalk.red(`  ✗ ${e}`));
        }
        for (const w of validation.warnings) {
          console.log(chalk.yellow(`  ⚠ ${w}`));
        }
        process.exit(1);
      }
    } catch (err) {
      spinner.fail('Failed.');
      console.error(chalk.red(err instanceof Error ? err.message : String(err)));
      process.exit(1);
    }
  });

// ─── catalog ────────────────────────────────────────────────────────────────

program
  .command('catalog')
  .description('Show the resolved catalog as JSON')
  .option('-p, --package <path>', 'Path or source to a ZeroHuman package', '.')
  .action(async (opts: Record<string, string | boolean | undefined>) => {
    try {
      const runtime = await Runtime.load({
        root: opts.package as string,
      });

      const catalog = runtime.getCatalog();
      const output = {
        profiles: Object.fromEntries(
          [...catalog.profiles].map(([k, v]) => [k, {
            name: v.definition.name,
            role: v.definition.role,
            capabilities: v.capabilities.map(c => c.definition.name),
            tools: v.capabilities.flatMap(c => c.tools.map(t => t.definition.name)),
            skills: v.capabilities.flatMap(c => c.skills.map(s => s.definition.name)),
            policies: v.capabilities.flatMap(c => c.policies.map(p => p.name)),
            hasSoul: !!v.soul,
            hasHeartbeat: !!v.heartbeat,
            handoffs: v.handoffTargets,
          }]),
        ),
        capabilities: Object.fromEntries(
          [...catalog.capabilities].map(([k, v]) => [k, {
            name: v.definition.name,
            version: v.definition.version,
            tools: v.tools.map(t => t.definition.name),
            skills: v.skills.map(s => s.definition.name),
            policies: v.policies.map(p => p.name),
          }]),
        ),
        tools: Object.fromEntries(
          [...catalog.tools].map(([k, v]) => [k, {
            name: v.definition.name,
            version: v.definition.version,
            transport: v.definition.transport,
          }]),
        ),
        skills: Object.fromEntries(
          [...catalog.skills].map(([k, v]) => [k, {
            name: v.definition.name,
            description: v.definition.description,
          }]),
        ),
      };

      console.log(JSON.stringify(output, null, 2));
    } catch (err) {
      console.error(chalk.red(err instanceof Error ? err.message : String(err)));
      process.exit(1);
    }
  });

program.parse();
