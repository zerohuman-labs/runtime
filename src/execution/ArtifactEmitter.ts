// ─── Artifact Emitter ───────────────────────────────────────────────────────
// Creates and manages structured artifacts from agent execution.

import { randomUUID } from 'node:crypto';
import type { Artifact } from '../types/protocol.js';
import type { EventBus } from './EventBus.js';

export class ArtifactEmitter {
  private artifacts: Artifact[] = [];

  constructor(
    private events: EventBus,
    private traceId: string,
  ) {}

  /** Create a new artifact */
  create(params: {
    type: string;
    workflow: string;
    profile: string;
    taskId?: string;
    outputs: Record<string, unknown>;
    policy?: string;
    approvals?: Artifact['checks']['approvals'];
  }): Artifact {
    const artifact: Artifact = {
      artifact_id: `artifact_${randomUUID().replace(/-/g, '').slice(0, 12)}`,
      type: params.type,
      created_at: new Date().toISOString(),
      trace: {
        trace_id: this.traceId,
        workflow: params.workflow,
      },
      inputs: {
        task_id: params.taskId || 'unknown',
        profile: params.profile,
      },
      outputs: params.outputs,
      checks: {
        policy: params.policy,
        approvals: params.approvals,
      },
    };

    this.artifacts.push(artifact);
    this.events.emit('artifact.created', {
      artifact_id: artifact.artifact_id,
      type: artifact.type,
      profile: params.profile,
    });

    return artifact;
  }

  /** Get all artifacts created in this session */
  getAll(): Artifact[] {
    return [...this.artifacts];
  }

  /** Try to extract artifacts from agent output text */
  extractFromOutput(
    output: string,
    profile: string,
    expectedTypes: string[],
    workflow: string,
  ): Artifact[] {
    const extracted: Artifact[] = [];

    for (const type of expectedTypes) {
      // Look for structured sections that match artifact types
      const pattern = new RegExp(
        `(?:^|\\n)(?:#{1,3}\\s*)?(?:artifact|output|result)?:?\\s*${type.replace(/_/g, '[_ ]')}[\\s\\S]*?(?=\\n#{1,3}\\s|$)`,
        'i',
      );

      const match = output.match(pattern);
      if (match) {
        extracted.push(
          this.create({
            type,
            workflow,
            profile,
            outputs: { content: match[0].trim() },
          }),
        );
      }
    }

    // If no structured match, and there's substantial output, create a generic artifact
    if (extracted.length === 0 && output.length > 100 && expectedTypes.length > 0) {
      extracted.push(
        this.create({
          type: expectedTypes[0],
          workflow,
          profile,
          outputs: { content: output },
        }),
      );
    }

    return extracted;
  }
}
