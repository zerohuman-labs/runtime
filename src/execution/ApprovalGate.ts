// ─── Approval Gate ──────────────────────────────────────────────────────────
// Handles interactive and automatic approval for tool calls.

import { createInterface } from 'node:readline';

export type ApprovalMode = 'auto' | 'interactive' | 'deny';

export interface ApprovalRequest {
  tool: string;
  operation?: string;
  reason: string;
  policy?: string;
  input: Record<string, unknown>;
}

export interface ApprovalResult {
  approved: boolean;
  approvedBy: string;
  timestamp: string;
}

export class ApprovalGate {
  constructor(private mode: ApprovalMode = 'interactive') {}

  async requestApproval(request: ApprovalRequest): Promise<ApprovalResult> {
    const timestamp = new Date().toISOString();

    switch (this.mode) {
      case 'auto':
        return { approved: true, approvedBy: 'auto', timestamp };

      case 'deny':
        return { approved: false, approvedBy: 'policy', timestamp };

      case 'interactive':
        return this.interactiveApproval(request, timestamp);
    }
  }

  private async interactiveApproval(
    request: ApprovalRequest,
    timestamp: string,
  ): Promise<ApprovalResult> {
    const rl = createInterface({ input: process.stdin, output: process.stderr });

    return new Promise<ApprovalResult>((resolve) => {
      console.error('\n┌─ APPROVAL REQUIRED ─────────────────────────────────');
      console.error(`│ Tool:      ${request.tool}`);
      if (request.operation) console.error(`│ Operation: ${request.operation}`);
      console.error(`│ Reason:    ${request.reason}`);
      if (request.policy) console.error(`│ Policy:    ${request.policy}`);
      console.error(`│ Input:     ${JSON.stringify(request.input, null, 2).split('\n').join('\n│            ')}`);
      console.error('└─────────────────────────────────────────────────────');

      rl.question('Approve? (y/n): ', (answer) => {
        rl.close();
        const approved = answer.trim().toLowerCase() === 'y' || answer.trim().toLowerCase() === 'yes';
        resolve({
          approved,
          approvedBy: approved ? 'human' : 'human_denied',
          timestamp,
        });
      });
    });
  }
}
