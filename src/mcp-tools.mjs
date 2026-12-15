import {
  ALLOWED_CHANNEL_TYPES,
  ALLOWED_MODES,
  MAX_SOURCES,
  MIN_SOURCES,
  rehearseVenueBatch,
} from './rehearse-batch.mjs';
import { RECOGNIZED_VENUE_LABELS } from './rehearse-venue.mjs';

export const MCP_TOOL_NAME = 'rehearse_venue_change';

export function getMcpToolsManifest() {
  return {
    server: {
      name: 'notice-relay',
      version: '1.0.0',
      safetyPolicy:
        'Deterministic read-only rehearsal engine. Never modifies external platforms or rewrites prose outside explicit Venue:/Location:/Where: or .ics LOCATION: lines.',
    },
    tools: [
      {
        name: MCP_TOOL_NAME,
        title: 'Rehearse Event Venue Change',
        description:
          'Deterministically compares current and proposed venues across 1–6 pasted announcements or .ics calendar invites, returning Needs update, Already aligned, or Needs review outcomes, exact before/after previews, untouched prose mentions, and safe human-review proofsheets.',
        endpoint: `/mcp/tools/${MCP_TOOL_NAME}`,
        method: 'POST',
        annotations: {
          readOnlyHint: true,
          idempotentHint: true,
          destructiveHint: false,
          openWorldHint: false,
        },
        recognizedLabels: [...RECOGNIZED_VENUE_LABELS],
        inputSchema: {
          type: 'object',
          required: ['currentVenue', 'sources'],
          properties: {
            mode: {
              type: 'string',
              enum: [...ALLOWED_MODES],
              default: 'move',
              description:
                'Use "move" for venue changes or "cancel" for last-minute venue cancellations / moves online.',
            },
            markIcsCancelled: {
              type: 'boolean',
              default: false,
              description:
                'When mode is "cancel", also sets or updates RFC 5545 STATUS:CANCELLED in .ics calendar invites.',
            },
            currentVenue: {
              type: 'string',
              minLength: 1,
              description: 'Existing or cancelled venue name.',
            },
            proposedVenue: {
              type: 'string',
              description:
                'Proposed replacement venue (required in "move" mode; defaults to "Cancelled" when blank in "cancel" mode).',
            },
            sources: {
              type: 'array',
              minItems: MIN_SOURCES,
              maxItems: MAX_SOURCES,
              items: {
                type: 'object',
                required: ['name', 'text'],
                properties: {
                  name: { type: 'string', minLength: 1 },
                  text: { type: 'string' },
                  channelType: {
                    type: 'string',
                    enum: [...ALLOWED_CHANNEL_TYPES],
                  },
                  channelUrl: {
                    type: 'string',
                    description: 'Optional http://, https://, or mailto: channel URL.',
                  },
                  fileName: {
                    type: 'string',
                    description: 'Optional original .ics filename.',
                  },
                },
              },
            },
          },
        },
      },
    ],
  };
}

export function executeMcpTool(toolName, rawArgs) {
  if (toolName !== MCP_TOOL_NAME) {
    const error = new Error(`Unknown tool "${toolName}".`);
    error.statusCode = 404;
    throw error;
  }

  const payload =
    rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs) && 'arguments' in rawArgs
      ? rawArgs.arguments
      : rawArgs;

  const proofsheet = rehearseVenueBatch(payload);

  return {
    tool: MCP_TOOL_NAME,
    humanReviewRequired: true,
    proofsheet,
  };
}
