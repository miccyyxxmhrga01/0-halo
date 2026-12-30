import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AionQueryResult,
  Conversation,
  RunRequestPayload,
  RunResultPayload,
} from '../types/halo';

const { mockLoadConversationsDb, mockRunAiPrompt, mockQueryAionMemory } = vi.hoisted(() => ({
  mockLoadConversationsDb: vi.fn<() => Promise<Conversation[]>>(async () => []),
  mockRunAiPrompt: vi.fn<(req: RunRequestPayload) => Promise<RunResultPayload>>(async () => ({
    text: '',
    exitCode: 0,
  })),
  mockQueryAionMemory: vi.fn<(query: string, limit?: number) => Promise<AionQueryResult>>(
    async () => ({
      status: 'offline',
      excerpts: [],
    })
  ),
}));

vi.mock('../lib/tauriBridge', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/tauriBridge')>();
  return {
    ...actual,
    loadConversationsDb: (...args: Parameters<typeof actual.loadConversationsDb>) =>
      mockLoadConversationsDb(...args),
    runAiPrompt: (...args: Parameters<typeof actual.runAiPrompt>) =>
      mockRunAiPrompt(...args),
    queryAionMemory: (...args: Parameters<typeof actual.queryAionMemory>) =>
      mockQueryAionMemory(...args),
  };
});

import { FULL_TEAM, LEAD_ONLY, fullTeam, retryLeadName, namedTeam, useHaloStore } from './useHaloStore';

describe('useHaloStore dynamic multi-window flows', () => {
  beforeEach(() => {
    mockLoadConversationsDb.mockReset();
    mockLoadConversationsDb.mockResolvedValue([]);
    mockRunAiPrompt.mockReset();
    mockRunAiPrompt.mockResolvedValue({ text: '', exitCode: 0 });
    mockQueryAionMemory.mockReset();
    mockQueryAionMemory.mockResolvedValue({ status: 'offline', excerpts: [] });
    // Reset to a fresh conversation for each test
    const store = useHaloStore.getState();
    store.setWireMode('auto');
    store.newConversation(null);
    const active = useHaloStore.getState().activeConversationId;
    useHaloStore.setState({
      conversations: useHaloStore.getState().conversations.filter((c) => c.id === active),
    });
  });

  it('starts cleanly with one Lead AI window, zero edges, and no Output card', () => {
    const { nodes, edges } = useHaloStore.getState();
    expect(nodes).toHaveLength(1);
    expect(nodes[0].type).toBe('aiCard');
    if (nodes[0].type === 'aiCard') {
      expect(nodes[0].data.connectedToWork).toBe(true);
      expect(nodes[0].data.windowRole).toBe('lead');
    }
    expect(edges).toHaveLength(0);
  });

  it('spawns a standalone Solo window without modifying existing windows', () => {
    const initialId = useHaloStore.getState().nodes[0].id;
    const spawnedId = useHaloStore.getState().spawnAIWindow('codex', {
      connectedToWork: false,
      windowRole: 'standalone',
    });
    expect(spawnedId).not.toBe(initialId);
    const { nodes } = useHaloStore.getState();
    expect(nodes).toHaveLength(2);
    const spawned = nodes.find((n) => n.id === spawnedId);
    expect(spawned?.type).toBe('aiCard');
    if (spawned?.type === 'aiCard') {
      expect(spawned.data.providerId).toBe('codex');
      expect(spawned.data.connectedToWork).toBe(false);
    }
  });

  it('updates effort independently per window', () => {
    const leadId = useHaloStore.getState().nodes[0].id;
    const otherId = useHaloStore.getState().spawnAIWindow('gemini', {
      connectedToWork: false,
      windowRole: 'standalone',
    });

    useHaloStore.getState().setNodeEffort(otherId, 'max');
    const nodes = useHaloStore.getState().nodes;
    const lead = nodes.find((n) => n.id === leadId);
    const other = nodes.find((n) => n.id === otherId);

    if (lead?.type === 'aiCard' && other?.type === 'aiCard') {
      expect(other.data.effort).toBe('max');
      expect(lead.data.effort).not.toBe('max');
    }
  });

  it('switches AI provider inside a window and toggles Solo to Linked', () => {
    const winId = useHaloStore.getState().spawnAIWindow('codex', {
      connectedToWork: false,
      windowRole: 'standalone',
    });
    useHaloStore.getState().setNodeProvider(winId, 'gemini');
    useHaloStore.getState().toggleNodeConnected(winId);

    const win = useHaloStore.getState().nodes.find((n) => n.id === winId);
    expect(win?.type).toBe('aiCard');
    if (win?.type === 'aiCard') {
      expect(win.data.providerId).toBe('gemini');
      expect(win.data.label).toBe('Gemini');
      expect(win.data.connectedToWork).toBe(true);
    }
  });

  it('renames conversations cleanly', () => {
    const id = useHaloStore.getState().activeConversationId;
    useHaloStore.getState().renameConversation(id, 'Weekend Sprint');
    const conv = useHaloStore.getState().conversations.find((c) => c.id === id);
    expect(conv?.title).toBe('Weekend Sprint');
  });

  it('closes extra windows but protects the last remaining AI window', () => {
    const firstId = useHaloStore.getState().nodes[0].id;
    const secondId = useHaloStore.getState().spawnAIWindow('agy', {
      connectedToWork: false,
      windowRole: 'standalone',
    });

    useHaloStore.getState().closeWindow(secondId);
    expect(useHaloStore.getState().nodes).toHaveLength(1);

    // Must not delete the last AI window
    useHaloStore.getState().closeWindow(firstId);
    expect(useHaloStore.getState().nodes).toHaveLength(1);
  });

  it('wires manually spawned Together windows to the Lead window', () => {
    const leadId = useHaloStore.getState().nodes[0].id;
    useHaloStore.getState().setDefaultNewWindowTogether(true);

    const winId = useHaloStore.getState().spawnAIWindow('codex');
    const { nodes, edges } = useHaloStore.getState();
    const spawned = nodes.find((n) => n.id === winId);

    expect(spawned?.type).toBe('aiCard');
    if (spawned?.type === 'aiCard') {
      expect(spawned.data.connectedToWork).toBe(true);
      expect(spawned.data.windowRole).toBe('worker');
    }
    expect(edges.some((e) => e.source === leadId && e.target === winId)).toBe(true);
  });

  it('creates zero wires for manually spawned Separate windows', () => {
    useHaloStore.getState().setDefaultNewWindowTogether(false);

    const winId = useHaloStore.getState().spawnAIWindow('gemini');
    const { nodes, edges } = useHaloStore.getState();
    const spawned = nodes.find((n) => n.id === winId);

    expect(spawned?.type).toBe('aiCard');
    if (spawned?.type === 'aiCard') {
      expect(spawned.data.connectedToWork).toBe(false);
      expect(spawned.data.windowRole).toBe('standalone');
    }
    expect(edges).toHaveLength(0);
  });

  it('setNodeConnected wires Separate->Together and removes wires on Together->Separate', () => {
    const leadId = useHaloStore.getState().nodes[0].id;
    const winId = useHaloStore.getState().spawnAIWindow('gemini', {
      connectedToWork: false,
      windowRole: 'standalone',
    });
    expect(useHaloStore.getState().edges).toHaveLength(0);

    useHaloStore.getState().setNodeConnected(winId, true);
    expect(
      useHaloStore.getState().edges.some((e) => e.source === leadId && e.target === winId)
    ).toBe(true);

    useHaloStore.getState().setNodeConnected(winId, false);
    expect(
      useHaloStore.getState().edges.some((e) => e.source === winId || e.target === winId)
    ).toBe(false);
  });

  it('places multiple manually spawned windows at distinct non-overlapping positions', () => {
    const first = useHaloStore.getState().nodes[0];
    const secondId = useHaloStore.getState().spawnAIWindow('codex', {
      connectedToWork: false,
    });
    const thirdId = useHaloStore.getState().spawnAIWindow('gemini', {
      connectedToWork: false,
    });

    const { nodes } = useHaloStore.getState();
    const second = nodes.find((n) => n.id === secondId)!;
    const third = nodes.find((n) => n.id === thirdId)!;

    const coords = [first, second, third].map((n) => `${n.position.x},${n.position.y}`);
    expect(new Set(coords).size).toBe(3);
    expect(second.position.x).toBeGreaterThanOrEqual(first.position.x + 360 + 40);
    expect(third.position.x).toBeGreaterThanOrEqual(second.position.x + 360 + 40);
  });

  it('opens output browser without requiring an output canvas node and manages fullscreen', () => {
    expect(useHaloStore.getState().nodes.some((n) => n.id === 'output')).toBe(false);

    useHaloStore.getState().openOutputBrowser('http://localhost:5173', true);
    let state = useHaloStore.getState();
    expect(state.outputExpanded).toBe(true);
    expect(state.outputTab).toBe('browser');
    expect(state.browserUrl).toBe('http://localhost:5173');
    expect(state.outputFullscreen).toBe(true);

    useHaloStore.getState().setBrowserUrl('https://claude.ai');
    expect(useHaloStore.getState().browserUrl).toBe('https://claude.ai');

    useHaloStore.getState().setOutputFullscreen(false);
    expect(useHaloStore.getState().outputFullscreen).toBe(false);

    // Calling openOutputBrowser with empty url keeps existing browserUrl
    useHaloStore.getState().openOutputBrowser('   ');
    expect(useHaloStore.getState().browserUrl).toBe('https://claude.ai');

    // Closing output panel resets outputFullscreen
    useHaloStore.getState().setOutputFullscreen(true);
    useHaloStore.getState().setOutputExpanded(false);
    state = useHaloStore.getState();
    expect(state.outputExpanded).toBe(false);
    expect(state.outputFullscreen).toBe(false);
  });

  it('queues fitAll requests with strictly increasing nonces', () => {
    useHaloStore.getState().requestFitAll();
    const first = useHaloStore.getState().focusRequest;
    expect(first?.fitAll).toBe(true);
    expect(first?.immediate).toBe(false);

    useHaloStore.getState().requestFitAll(true);
    const second = useHaloStore.getState().focusRequest;
    expect(second?.fitAll).toBe(true);
    expect(second?.immediate).toBe(true);
    expect(second!.nonce).toBeGreaterThan(first!.nonce);
  });

  it('toggles Home visibility and fits all when opening canvas or switching conversations', () => {
    const firstConvId = useHaloStore.getState().activeConversationId;
    useHaloStore.getState().openCanvasDirect();
    let active = useHaloStore.getState().conversations.find((c) => c.id === firstConvId);
    expect(active?.hasStarted).toBe(true);
    expect(useHaloStore.getState().focusRequest?.fitAll).toBe(true);

    useHaloStore.getState().showHomeOverlay();
    active = useHaloStore.getState().conversations.find((c) => c.id === firstConvId);
    expect(active?.hasStarted).toBe(false);

    useHaloStore.getState().newConversation(null);
    const secondConvId = useHaloStore.getState().activeConversationId;
    expect(secondConvId).not.toBe(firstConvId);

    const beforeSwitchNonce = useHaloStore.getState().focusRequest?.nonce ?? 0;
    useHaloStore.getState().switchConversation(firstConvId);
    const afterSwitch = useHaloStore.getState().focusRequest;
    expect(afterSwitch?.fitAll).toBe(true);
    expect(afterSwitch?.immediate).toBe(true);
    expect(afterSwitch!.nonce).toBeGreaterThan(beforeSwitchNonce);
  });

  it('hydrates a 3-card conversation and immediately requests fitAll', async () => {
    const restored: Conversation = {
      id: 'conv-restored',
      title: 'Restored trio',
      updatedAt: 'Just now',
      workspacePath: null,
      wireMode: 'auto',
      hasStarted: true,
      edges: [],
      nodes: [
        {
          id: 'claude-1',
          type: 'aiCard',
          position: { x: 360, y: 70 },
          style: { width: 360, height: 300 },
          data: {
            providerId: 'claude',
            label: 'Claude',
            color: '#D97757',
            effort: 'high',
            connectedToWork: true,
            windowRole: 'lead',
            spawnedBy: null,
            status: 'idle',
            draft: '',
            messages: [],
          },
        },
        {
          id: 'codex-1',
          type: 'aiCard',
          position: { x: 792, y: 70 },
          style: { width: 360, height: 300 },
          data: {
            providerId: 'codex',
            label: 'Codex',
            color: '#10A37F',
            effort: 'medium',
            connectedToWork: true,
            windowRole: 'worker',
            spawnedBy: null,
            status: 'idle',
            draft: '',
            messages: [],
          },
        },
        {
          id: 'gemini-1',
          type: 'aiCard',
          position: { x: 1224, y: 70 },
          style: { width: 360, height: 300 },
          data: {
            providerId: 'gemini',
            label: 'Gemini',
            color: '#4E8CFF',
            effort: 'medium',
            connectedToWork: false,
            windowRole: 'standalone',
            spawnedBy: null,
            status: 'idle',
            draft: '',
            messages: [],
          },
        },
      ],
    };

    mockLoadConversationsDb.mockResolvedValueOnce([restored]);
    await useHaloStore.getState().hydrateConversations();

    const state = useHaloStore.getState();
    expect(state.activeConversationId).toBe('conv-restored');
    expect(state.nodes).toHaveLength(3);
    expect(state.focusRequest?.fitAll).toBe(true);
    expect(state.focusRequest?.immediate).toBe(true);
  });

  it('generates distinct conversation IDs when created in the same millisecond', () => {
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1700000000000);
    try {
      useHaloStore.getState().newConversation(null);
      const firstId = useHaloStore.getState().activeConversationId;
      useHaloStore.getState().newConversation(null);
      const secondId = useHaloStore.getState().activeConversationId;

      expect(secondId).not.toBe(firstId);
      const ids = useHaloStore.getState().conversations.map((c) => c.id);
      expect(ids).toContain(firstId);
      expect(ids).toContain(secondId);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('auto lead reuses Together worker, auto-spawns missing worker, isolates Separate context, synthesizes once, strips delegate markup, and logs true trace order', async () => {
    const store = useHaloStore.getState();
    const leadId = store.nodes[0].id;
    const codexId = store.spawnAIWindow('codex', {
      connectedToWork: true,
      windowRole: 'worker',
    });
    const separateGeminiId = store.spawnAIWindow('gemini', {
      connectedToWork: false,
      windowRole: 'standalone',
    });

    // Seed a private note inside the Separate Gemini window
    useHaloStore.setState((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === separateGeminiId && n.type === 'aiCard'
          ? {
              ...n,
              data: {
                ...n.data,
                messages: [
                  {
                    id: 'priv-1',
                    role: 'assistant',
                    text: 'secret-separate-note',
                    timestamp: '10:00',
                  },
                ],
              },
            }
          : n
      ),
    }));

    mockRunAiPrompt
      .mockResolvedValueOnce({
        text: [
          'Delegating both tasks.',
          '<delegate to="codex">Check API</delegate>',
          '<delegate to="gemini">Draft UI</delegate>',
        ].join('\n'),
        exitCode: 0,
      })
      .mockResolvedValueOnce({
        text: 'API checks out.',
        exitCode: 0,
      })
      .mockResolvedValueOnce({
        text: 'UI layout ready.',
        exitCode: 0,
      })
      .mockResolvedValueOnce({
        text: [
          '[0 - Halo Auto Wire Team]',
          'If this task is simple, answer directly.',
          '<delegate to="codex">Should not recurse</delegate>',
          'Unified final answer: API is solid and UI layout is ready.',
          '```html',
          '<!doctype html><html><body>OK</body></html>',
          '```',
        ].join('\n'),
        exitCode: 0,
      });

    useHaloStore.getState().updateNodeDraft(leadId, 'Verify API and draft UI');
    await useHaloStore.getState().submitNodePrompt(leadId);

    // Exactly 4 calls: Lead pass 1, Codex worker, auto-spawned Gemini worker, Lead synthesis
    expect(mockRunAiPrompt).toHaveBeenCalledTimes(4);
    const calls = mockRunAiPrompt.mock.calls.map((c) => c[0]);

    expect(calls[0].nodeId).toBe(leadId);
    expect(calls[1].nodeId).toBe(codexId); // Reused open Together Codex window
    expect(calls[2].providerId).toBe('gemini');
    expect(calls[2].nodeId).not.toBe(separateGeminiId); // Did NOT reuse Separate Gemini
    expect(calls[3].nodeId).toBe(leadId); // Final synthesis on original Lead
    expect(calls[3].prompt).toContain('Verify API and draft UI');
    expect(calls[3].prompt).toContain('API checks out.');
    expect(calls[3].prompt).toContain('UI layout ready.');
    expect(calls[3].prompt).toContain('[Worker 1: Codex]');
    expect(calls[3].prompt).toContain('[Worker 2: Gemini]');

    // Separate window context must never leak into any prompt
    for (const req of calls) {
      expect(req.prompt).not.toContain('secret-separate-note');
    }

    const outNode = useHaloStore.getState().nodes.find((n) => n.id === 'output');
    expect(outNode?.type).toBe('outputCard');
    if (outNode?.type === 'outputCard') {
      expect(outNode.data.answerMarkdown).toContain(
        'Unified final answer: API is solid and UI layout is ready.'
      );
      expect(outNode.data.answerMarkdown).not.toContain('<delegate');
      expect(outNode.data.answerMarkdown).not.toContain('[0 - Halo Auto Wire Team]');
      expect(outNode.data.answerMarkdown).not.toContain('If this task is simple');
      expect(outNode.data.summary).not.toContain('<delegate');
      expect(outNode.data.previewHtml).toBe('<!doctype html><html><body>OK</body></html>');

      const trace = outNode.data.trace;
      expect(trace).toHaveLength(5);
      expect(trace.map((t) => `${t.from} -> ${t.to}`)).toEqual([
        'Claude -> Codex',
        'Codex -> Claude',
        'Claude -> Gemini',
        'Gemini -> Claude',
        'Claude -> Output',
      ]);
      expect(trace[0].summary).toContain('Check API');
      expect(trace[1].summary).toContain('API checks out.');
      expect(trace[2].summary).toContain('Draft UI');
      expect(trace[3].summary).toContain('UI layout ready.');
      expect(trace[4].summary).toContain('Unified final answer');
    }
  });

  it('reports worker failures truthfully in Handoff Trace and Lead synthesis prompt', async () => {
    const leadId = useHaloStore.getState().nodes[0].id;

    mockRunAiPrompt
      .mockResolvedValueOnce({
        text: '<delegate to="codex">Check API</delegate>\n<delegate to="gemini">Draft UI</delegate>',
        exitCode: 0,
      })
      .mockResolvedValueOnce({
        text: 'API healthy.',
        exitCode: 0,
      })
      .mockRejectedValueOnce(new Error('Gemini rate limit'))
      .mockResolvedValueOnce({
        text: 'API is healthy. Gemini failed due to rate limit.',
        exitCode: 0,
      });

    useHaloStore.getState().updateNodeDraft(leadId, 'Build report');
    await useHaloStore.getState().submitNodePrompt(leadId);

    expect(mockRunAiPrompt).toHaveBeenCalledTimes(4);
    const synthesisReq = mockRunAiPrompt.mock.calls[3][0];
    expect(synthesisReq.prompt).toContain('API healthy.');
    expect(synthesisReq.prompt).toContain('Status: Failed');
    expect(synthesisReq.prompt).toContain('Gemini rate limit');

    const geminiNode = useHaloStore
      .getState()
      .nodes.find((n) => n.type === 'aiCard' && n.data.providerId === 'gemini');
    expect(geminiNode?.type).toBe('aiCard');
    if (geminiNode?.type === 'aiCard') {
      expect(geminiNode.data.status).toBe('error');
      expect(geminiNode.data.messages.some((m) => m.role === 'error' && m.text.includes('Gemini rate limit'))).toBe(true);
    }

    const outNode = useHaloStore.getState().nodes.find((n) => n.id === 'output');
    expect(outNode?.type).toBe('outputCard');
    if (outNode?.type === 'outputCard') {
      expect(outNode.data.trace.map((t) => `${t.from} -> ${t.to}`)).toEqual([
        'Claude -> Codex',
        'Codex -> Claude',
        'Claude -> Gemini',
        'Gemini -> Claude',
        'Claude -> Output',
      ]);
      expect(outNode.data.trace[3].summary).toContain('Failed: Gemini rate limit');
    }
  });

  it('falls back truthfully when Lead synthesis fails or returns only delegation markup', async () => {
    const leadId = useHaloStore.getState().nodes[0].id;

    // Case A: synthesis call throws
    mockRunAiPrompt
      .mockResolvedValueOnce({
        text: '<delegate to="codex">Check API</delegate>',
        exitCode: 0,
      })
      .mockResolvedValueOnce({
        text: 'API verified.',
        exitCode: 0,
      })
      .mockRejectedValueOnce(new Error('Claude overloaded'));

    useHaloStore.getState().updateNodeDraft(leadId, 'Verify service');
    await useHaloStore.getState().submitNodePrompt(leadId);

    let outNode = useHaloStore.getState().nodes.find((n) => n.id === 'output');
    expect(outNode?.type).toBe('outputCard');
    if (outNode?.type === 'outputCard') {
      expect(outNode.data.answerMarkdown).toContain('Final synthesis by Claude failed: Claude overloaded');
      expect(outNode.data.answerMarkdown).toContain('API verified.');
      expect(outNode.data.answerMarkdown).not.toContain('<delegate');
      const lastTrace = outNode.data.trace[outNode.data.trace.length - 1];
      expect(`${lastTrace.from} -> ${lastTrace.to}`).toBe('Claude -> Output');
      expect(lastTrace.summary).toContain('Synthesis failed: Claude overloaded');
    }

    // Case B: synthesis returns only delegate markup (must not recurse)
    useHaloStore.getState().newConversation(null);
    const leadId2 = useHaloStore.getState().nodes[0].id;
    mockRunAiPrompt.mockReset();
    mockRunAiPrompt
      .mockResolvedValueOnce({
        text: '<delegate to="codex">Inspect logs</delegate>',
        exitCode: 0,
      })
      .mockResolvedValueOnce({
        text: 'Logs look clean.',
        exitCode: 0,
      })
      .mockResolvedValueOnce({
        text: '<delegate to="codex">Loop again</delegate>',
        exitCode: 0,
      });

    useHaloStore.getState().updateNodeDraft(leadId2, 'Check logs');
    await useHaloStore.getState().submitNodePrompt(leadId2);

    expect(mockRunAiPrompt).toHaveBeenCalledTimes(3); // No 4th recursive call
    outNode = useHaloStore.getState().nodes.find((n) => n.id === 'output');
    expect(outNode?.type).toBe('outputCard');
    if (outNode?.type === 'outputCard') {
      expect(outNode.data.answerMarkdown).toContain('Final synthesis by Claude failed');
      expect(outNode.data.answerMarkdown).toContain('Logs look clean.');
      expect(outNode.data.answerMarkdown).not.toContain('<delegate');
    }
  });

  it('preserves direct Auto Lead, Manual Wire, and Separate window flows', async () => {
    // 1. Direct Auto Lead (no delegate tags)
    const leadId = useHaloStore.getState().nodes[0].id;
    mockRunAiPrompt.mockResolvedValueOnce({ text: 'Direct answer ready.', exitCode: 0 });
    useHaloStore.getState().updateNodeDraft(leadId, 'Simple question');
    await useHaloStore.getState().submitNodePrompt(leadId);

    expect(mockRunAiPrompt).toHaveBeenCalledTimes(1);
    let outNode = useHaloStore.getState().nodes.find((n) => n.id === 'output');
    expect(outNode?.type).toBe('outputCard');
    if (outNode?.type === 'outputCard') {
      expect(outNode.data.answerMarkdown).toBe('Direct answer ready.');
      expect(outNode.data.trace.map((t) => `${t.from} -> ${t.to}`)).toEqual(['Claude -> Output']);
    }

    // 2. Manual Wire mode (Claude -> Codex)
    useHaloStore.getState().newConversation(null);
    useHaloStore.getState().setWireMode('manual');
    const mLeadId = useHaloStore.getState().nodes[0].id;
    useHaloStore.getState().spawnAIWindow('codex', { connectedToWork: true, windowRole: 'worker' });
    mockRunAiPrompt.mockReset();
    mockRunAiPrompt
      .mockResolvedValueOnce({ text: 'First draft.', exitCode: 0 })
      .mockResolvedValueOnce({ text: 'Reviewed draft.', exitCode: 0 });

    useHaloStore.getState().updateNodeDraft(mLeadId, 'Write and review');
    await useHaloStore.getState().submitNodePrompt(mLeadId);

    expect(mockRunAiPrompt).toHaveBeenCalledTimes(2);
    outNode = useHaloStore.getState().nodes.find((n) => n.id === 'output');
    expect(outNode?.type).toBe('outputCard');
    if (outNode?.type === 'outputCard') {
      expect(outNode.data.answerMarkdown).toBe('Reviewed draft.');
      expect(outNode.data.trace.map((t) => `${t.from} -> ${t.to}`)).toEqual([
        'Claude -> Codex',
        'Codex -> Output',
      ]);
    }

    // 3. Separate window stays isolated (no Output node, no Together context)
    useHaloStore.getState().newConversation(null);
    const tLeadId = useHaloStore.getState().nodes[0].id;
    useHaloStore.setState((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === tLeadId && n.type === 'aiCard'
          ? {
              ...n,
              data: {
                ...n.data,
                messages: [
                  { id: 'tog-1', role: 'assistant', text: 'together-only-note', timestamp: '10:00' },
                ],
              },
            }
          : n
      ),
    }));
    const sepId = useHaloStore.getState().spawnAIWindow('gemini', {
      connectedToWork: false,
      windowRole: 'standalone',
    });
    mockRunAiPrompt.mockReset();
    mockRunAiPrompt.mockResolvedValueOnce({ text: 'Solo reply.', exitCode: 0 });
    useHaloStore.getState().updateNodeDraft(sepId, 'Solo question');
    await useHaloStore.getState().submitNodePrompt(sepId);

    expect(mockRunAiPrompt).toHaveBeenCalledTimes(1);
    expect(mockRunAiPrompt.mock.calls[0][0].prompt).not.toContain('together-only-note');
    expect(useHaloStore.getState().nodes.some((n) => n.id === 'output')).toBe(false);
  });
  it('runs the chosen worker first and reviews once with a single account refresh and memory lookup', async () => {
    const store = useHaloStore.getState();
    const lead = store.nodes[0].id;
    const refresh = vi.spyOn(store, 'refreshAccountsUsage').mockResolvedValue(undefined);
    store.setAionEnabled(true);
    const stages: string[] = [];
    mockRunAiPrompt.mockImplementation(async req => {
      const phase = useHaloStore.getState().runProgress[req.runId];
      stages.push(phase.label);
      return { text: req.providerId === 'codex' ? 'Proposal 41' : 'Verified 42', exitCode: 0 };
    });
    try {
      store.updateNodeDraft(lead, 'Check this proposal');
      await store.submitNodePrompt(lead, 'codex');
      expect(mockRunAiPrompt.mock.calls.map(([r])=>r.providerId)).toEqual(['codex','claude']);
      expect(mockRunAiPrompt.mock.calls[1][0].prompt).toContain('Proposal 41');
      expect(mockRunAiPrompt.mock.calls[0][0].prompt).toContain('You are Codex, the WORKER');
      expect(mockRunAiPrompt.mock.calls[0][0].prompt).toContain('Claude is the separate lead');
      expect(stages).toEqual(['Drafting', 'Reviewing']);
      const state = useHaloStore.getState();
      expect(state.runProgress).toEqual({});
      expect(state.focusRequest).toMatchObject({fitAll:true, nodeId:'output'});
      expect(mockQueryAionMemory).toHaveBeenCalledTimes(1);
      expect(refresh).toHaveBeenCalledTimes(1);
      const o = state.nodes.find(n=>n.type==='outputCard');
      if (o?.type !== 'outputCard') throw new Error('Missing result');
      expect(o.data.answerMarkdown).toBe('Verified 42');
      expect(o.data.trace.map(t=>t.to)).toEqual(['Codex','Claude','Output']);
    } finally {
      refresh.mockRestore();
    }
  });

  it('never dispatches a chosen reviewer from a Separate window', async () => {
    const s = useHaloStore.getState();
    const id = s.spawnAIWindow('gemini', {connectedToWork:false});
    s.updateNodeDraft(id, 'Independent');
    mockRunAiPrompt.mockResolvedValueOnce({text:'Solo', exitCode:0});
    await s.submitNodePrompt(id, 'codex');
    expect(mockRunAiPrompt.mock.calls.map(([r])=>r.providerId)).toEqual(['gemini']);
    expect(useHaloStore.getState().nodes.some(n=>n.type==='outputCard')).toBe(false);
  });

  it('does not start review after an explicit stop', async () => {
    const s = useHaloStore.getState();
    s.updateNodeDraft(s.nodes[0].id, 'Stop test');
    mockRunAiPrompt.mockRejectedValueOnce(new Error('Stopped by user.'));
    await s.submitNodePrompt(s.nodes[0].id, 'codex');
    expect(mockRunAiPrompt).toHaveBeenCalledTimes(1);
    expect(useHaloStore.getState().runProgress).toEqual({});
  });

  it('routes a named teammate directly and requires lead review', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    s.updateNodeDraft(id, 'Work with Codex to check a boundary. No external actions.');
    mockRunAiPrompt.mockResolvedValueOnce({ text: 'Boundary 19', exitCode: 0 })
      .mockResolvedValueOnce({ text: 'Checked', exitCode: 0 });
    await s.submitNodePrompt(id);
    expect(mockRunAiPrompt.mock.calls.map(([r]) => r.providerId)).toEqual(['codex','claude']);
    expect(mockRunAiPrompt.mock.calls[1][0].prompt).toContain('Boundary 19');
  });

  it('never guesses a teammate or automatically forwards a restricted request', () => {
    const roles = Object.values(useHaloStore.getState().roleConfigs);
    expect(namedTeam('Work with Codex and Nobody to help', roles)).toBeNull();
    expect(namedTeam('Ask Agy to check. Do not share this.', roles)).toBeNull();
    expect(namedTeam('Work with Agy, Gemini, and Codex to help', roles)?.members.map(r => r.id)).toEqual(['agy','gemini','codex']);
    expect(namedTeam('Ask AGY and Agy to check', roles)?.members).toHaveLength(1);
  });

  it('starts explicitly parallel jobs together, preserves partial results and reviews once', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    s.setAionEnabled(false);
    s.updateNodeDraft(id, 'Work with Codex and Gemini in parallel to check a boundary');
    let finish!: (value: RunResultPayload) => void;
    mockRunAiPrompt.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockRejectedValueOnce(new Error('This client is no longer supported'))
      .mockResolvedValueOnce({ text: 'Checked', exitCode: 0 });
    const run = s.submitNodePrompt(id);
    expect(mockRunAiPrompt.mock.calls.map(([r]) => r.providerId)).toEqual(['codex','gemini']);
    finish({ text: 'Boundary 41', exitCode: 0 });
    await run;
    expect(mockRunAiPrompt).toHaveBeenCalledTimes(3);
    const review = mockRunAiPrompt.mock.calls[2][0].prompt;
    expect(review).toContain('Boundary 41');
    expect(review).toContain('Gemini CLI no longer supports');
    expect(review.indexOf('Codex]')).toBeLessThan(review.indexOf('Gemini]'));
    const out = useHaloStore.getState().nodes.find(n => n.type === 'outputCard');
    expect(out?.data.answerMarkdown).toContain('Missing replies from Gemini');
    expect(useHaloStore.getState().runProgress).toEqual({});
  });

  it('reports total failure without paying for a fictitious review', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    s.updateNodeDraft(id, 'Ask Gemini to check a boundary');
    mockRunAiPrompt.mockRejectedValueOnce(new Error('This client is no longer supported'));
    await s.submitNodePrompt(id);
    expect(mockRunAiPrompt).toHaveBeenCalledTimes(1);
    const out = useHaloStore.getState().nodes.find(n => n.type === 'outputCard');
    expect(out?.data.answerMarkdown).toContain('Review unavailable');
  });

  it('does not interpret a quoted teammate example as a routing command', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    s.updateNodeDraft(id, 'Explain the phrase "Work with Codex to check a boundary"');
    mockRunAiPrompt.mockResolvedValueOnce({ text: 'A request to collaborate', exitCode: 0 });
    await s.submitNodePrompt(id);
    expect(mockRunAiPrompt).toHaveBeenCalledTimes(1);
    const output = useHaloStore.getState().nodes.find(n => n.type === 'outputCard');
    if (output?.type !== 'outputCard') throw new Error('No output');
    expect(output.data.answerMarkdown).toBe('A request to collaborate');
  });
  it('does not dispatch a returned tag against a no-sharing instruction', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    s.updateNodeDraft(id, 'Ask Agy to help only if safe. Do not share this.');
    mockRunAiPrompt.mockResolvedValueOnce({ text: 'Draft <delegate to="agy">Task</delegate>', exitCode: 0 });
    await s.submitNodePrompt(id);
    expect(mockRunAiPrompt).toHaveBeenCalledTimes(1);
  });
  it('queues folder edits without starting a second worker until the first finishes', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    s.setAionEnabled(false);
    useHaloStore.setState({workspacePath: 'team-sandbox'});
    try {
      s.updateNodeDraft(id, 'Work with Codex and Agy in parallel to compare ideas one at a time');
      let finish!: (value: RunResultPayload) => void;
      mockRunAiPrompt.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
        .mockResolvedValueOnce({ text: 'Second', exitCode: 0 })
        .mockResolvedValueOnce({ text: 'Final', exitCode: 0 });
      const run = s.submitNodePrompt(id);
      expect(mockRunAiPrompt).toHaveBeenCalledTimes(1);
      expect(Object.values(useHaloStore.getState().runProgress)[0].label).toBe('Queue 1/2');
      finish({ text: 'First', exitCode: 0 });
      await run;
      expect(mockRunAiPrompt.mock.calls.map(([r]) => r.providerId)).toEqual(['codex','agy','claude']);
    } finally {
      useHaloStore.setState({workspacePath: null});
    }
  });
  it('keeps the native settings and does not send API credentials to Agy', async () => {
    const s = useHaloStore.getState();
    const native = s.roleConfigs.claude;
    const id = s.nodes[0].id;
    const oldKeys = s.apiKeys;
    try {
      s.setApiKey('anthropic', 'test-only');
      s.setAgyModel('claude', 'claude-example-low');
      s.updateNodeDraft(id, 'Direct check');
      mockRunAiPrompt.mockResolvedValue({text: 'Checked', exitCode: 0});
      await s.submitNodePrompt(id);
      const first = mockRunAiPrompt.mock.calls[0][0];
      expect(first).toMatchObject({ providerId:'claude', cliCommand:'agy', model:'claude-example-low' });
      expect(first.apiKey).toBeUndefined();
      expect(first.effort).toBeUndefined();
      const lead = useHaloStore.getState().nodes[0];
      if (lead.type !== 'aiCard') throw new Error('No lead');
      expect(lead.data.messages.at(-1)?.viaAgy).toBe('claude-example-low');
      s.setAgyModel('claude', '');
      s.updateNodeDraft(id, 'Another check');
      await s.submitNodePrompt(id);
      const second = mockRunAiPrompt.mock.calls[1][0];
      expect(second.cliCommand).toBe(native.cliCommand);
      expect(second.model).toBe(native.model);
    } finally {
      useHaloStore.setState({roleConfigs:s.roleConfigs, apiKeys:oldKeys});
    }
  });

  it('sends two distinct Agy models to the original lead and identifies each handoff', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    try {
      s.setNodeProvider(id, 'codex');
      s.setAgyModel('claude', 'claude-demo');
      s.setAgyModel('gemini', 'gemini-demo');
      s.updateNodeDraft(id, 'Work with Claude and Gemini in parallel to review the totals');
      mockRunAiPrompt.mockResolvedValueOnce({ text:'First 12', exitCode:0 })
        .mockResolvedValueOnce({ text:'Second 24', exitCode:0 })
        .mockResolvedValueOnce({ text:'Total 36', exitCode:0 });
      await s.submitNodePrompt(id);
      const requests = mockRunAiPrompt.mock.calls.map(([req]) => req);
      expect(requests.map(r => r.cliCommand)).toEqual(['agy','agy','codex']);
      expect(requests.slice(0,2).map(r => r.model)).toEqual(['claude-demo','gemini-demo']);
      expect(requests[2].prompt).toContain('First 12');
      expect(requests[2].prompt).toContain('Second 24');
      const out = useHaloStore.getState().nodes.find(n => n.type === 'outputCard');
      expect(out?.data.trace[0].summary).toContain('Via Agy · claude-demo');
      expect(out?.data.trace[1].summary).toContain('Via Agy · gemini-demo');
    } finally {
      useHaloStore.setState({roleConfigs:s.roleConfigs});
    }
  });

  it('rejects incorrect model families, arguments and route changes during a run', () => {
    const s = useHaloStore.getState();
    for (const bad of ['gemini-demo', 'claude-a --flag', 'claude-a;other']) {
      s.setAgyModel('claude', bad);
      expect(useHaloStore.getState().roleConfigs.claude.agyModel).toBeUndefined();
    }
    try {
      useHaloStore.setState({runProgress:{x:{label:'Working',since:Date.now()}}});
      s.setAgyModel('claude', 'claude-example');
      expect(useHaloStore.getState().roleConfigs.claude.agyModel).toBeUndefined();
    } finally { useHaloStore.setState({runProgress:{}}); }
  });

  it('requests independent drafts without routing syntax and reports missing replies', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    s.setNodeProvider(id, 'codex');
    s.setAionEnabled(false);
    s.updateNodeDraft(id, 'Compare the totals');
    mockRunAiPrompt.mockImplementation(async req => ({
      text: req.providerId === 'gemini' ? '' : req.providerId + ' result', exitCode: 0,
    }));
    const run = s.submitNodePrompt(id, FULL_TEAM);
    expect(useHaloStore.getState().teamProgress?.workers.map(w => w.status)).toEqual(['Working','Working','Queued']);
    await run;
    const requests = mockRunAiPrompt.mock.calls.map(([req]) => req);
    expect(requests.slice(0, 3).map(r => r.providerId).sort()).toEqual(['agy','claude','gemini']);
    expect(requests[3].providerId).toBe('codex');
    expect(requests[3].prompt).toContain('claude result');
    expect(requests[3].prompt).toContain('agy result');
    const out = useHaloStore.getState().nodes.find(n => n.type === 'outputCard');
    expect(out?.data.review).toMatchObject({ received: 2, total: 3 });
    expect(out?.data.answerMarkdown).toContain('Missing replies from Gemini');
    expect(useHaloStore.getState().teamProgress).toBeUndefined();
    s.updateNodeDraft(id, 'Only a follow-up');
    await s.submitNodePrompt(id);
    expect(useHaloStore.getState().nodes.find(n => n.type === 'outputCard')?.data.review).toBeUndefined();
  });

  it('keeps restricted requests in the draft when a team is explicitly selected', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    const text = 'Review this. Do not share it.';
    s.updateNodeDraft(id, text);
    await s.submitNodePrompt(id, FULL_TEAM);
    expect(mockRunAiPrompt).not.toHaveBeenCalled();
    expect(useHaloStore.getState().nodes[0].data.draft).toBe(text);
    await s.submitNodePrompt(id);
    expect(mockRunAiPrompt).toHaveBeenCalledTimes(1);
  });

  it('excludes custom, disabled, web and API connections from Full team', () => {
    const c = useHaloStore.getState().roleConfigs.claude;
    expect(fullTeam([{ ...c, isCustom: true }, { ...c, enabled: false }, { ...c, connectionKind: 'app' },
      { ...c, connectionKind: 'api' }, { ...c, id: 'other' }, c])).toEqual([c]);
  });

  it('retains six direct rounds per worker, excluding private and peer history', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    s.setNodeProvider(id, 'codex');
    s.setAionEnabled(false);
    s.updateNodeDraft(id, 'Private note 782');
    mockRunAiPrompt.mockResolvedValueOnce({ text: 'Private answer 352', exitCode: 0 });
    await s.submitNodePrompt(id, LEAD_ONLY);
    for (let n = 1; n <= 8; n++) {
      mockRunAiPrompt.mockImplementation(async r => ({text: r.providerId + '-value-' + n, exitCode: 0}));
      s.updateNodeDraft(id, 'Round ' + n);
      await s.submitNodePrompt(id, FULL_TEAM);
    }
    const last = mockRunAiPrompt.mock.calls.slice(-4).map(([r]) => r);
    for (const r of last.slice(0, 3)) {
      expect(r.prompt).toContain(r.providerId + '-value-7');
      expect(r.prompt).toContain(r.providerId + '-value-2');
      expect(r.prompt).not.toContain('-value-1');
      expect(r.prompt).not.toContain('Private');
      for (const other of last.filter(other => other.providerId !== r.providerId)) {
        expect(r.prompt).not.toContain(other.providerId + '-value-');
      }
    }
    expect(last[3].prompt).toContain('codex-value-7');
    expect(useHaloStore.getState().nodes).toHaveLength(5);
  });

  it('shares one pending memory lookup and cancels before the CLI can launch', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    s.setAionEnabled(true);
    let release!: (r: AionQueryResult) => void;
    mockQueryAionMemory.mockImplementation(() => new Promise(resolve => { release = resolve; }));
    s.updateNodeDraft(id, 'Shared review');
    const run = s.submitNodePrompt(id, FULL_TEAM);
    expect(mockQueryAionMemory).toHaveBeenCalledTimes(1);
    const worker = useHaloStore.getState().nodes.find(n => n.data.status === 'running')!;
    await s.stopNodeRun(worker.id);
    release({status: 'offline', excerpts: []});
    await run;
    expect(mockRunAiPrompt).not.toHaveBeenCalled();
    expect(useHaloStore.getState().nodes[0].data.draft).toBe('Shared review');
    const saved = useHaloStore.getState().conversations.find(c => c.id === s.activeConversationId)!;
    expect(saved.nodes[0].data.draft).toBe('Shared review');
    const trace = saved.nodes.find(n => n.type === 'outputCard')!.data.trace;
    expect(trace.filter(t => t.summary === 'Stopped by user')).toHaveLength(2);
    expect(saved.edges.some(e => e.data?.active)).toBe(false);
    expect(useHaloStore.getState().teamProgress).toBeUndefined();
    expect(useHaloStore.getState().runProgress).toEqual({});
    s.setAionEnabled(false);
  });

  it('exposes a shared outage and permits one independent lead call without re-delegation', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    try {
      s.setNodeProvider(id, 'codex');
      s.setAgyModel('claude', 'claude-example');
      s.setAgyModel('gemini', 'gemini-example');
      const task = 'Work with Agy to check the shipment';
      s.updateNodeDraft(id, task);
      mockRunAiPrompt.mockRejectedValue(new Error('Quota exceeded'));
      await s.submitNodePrompt(id, FULL_TEAM);
      const state = useHaloStore.getState();
      expect(state.nodes[0].data.draft).toBe(task);
      const out = state.nodes.find(n => n.type === 'outputCard')!;
      expect(out.data.answerMarkdown).toContain('share Antigravity');
      expect(out.data.answerMarkdown).toContain('Codex only');
      expect(mockRunAiPrompt).toHaveBeenCalledTimes(3);
      mockRunAiPrompt.mockResolvedValueOnce({text: 'Independent <delegate to="agy">check</delegate>', exitCode: 0});
      await s.submitNodePrompt(id, LEAD_ONLY);
      expect(mockRunAiPrompt).toHaveBeenCalledTimes(4);
      expect(mockRunAiPrompt.mock.calls[3][0].providerId).toBe('codex');
      expect(useHaloStore.getState().nodes.find(n => n.type === 'outputCard')?.data.answerMarkdown).toBe('Independent');
    } finally { useHaloStore.setState({roleConfigs:s.roleConfigs}); }
  });

  it('keeps a newly typed draft and the last good answer if lead review is stopped', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    s.updateNodeDraft(id, 'First');
    mockRunAiPrompt.mockResolvedValueOnce({text:'Last answer', exitCode:0});
    await s.submitNodePrompt(id, LEAD_ONLY);
    s.updateNodeDraft(id, 'Follow-up');
    mockRunAiPrompt.mockResolvedValueOnce({text:'temporary result', exitCode:0})
      .mockImplementationOnce(async () => {
        s.updateNodeDraft(id, 'Keep my newer draft');
        throw new Error('Stopped by user.');
      });
    await s.submitNodePrompt(id, 'codex');
    const state = useHaloStore.getState();
    expect(state.nodes[0].data.draft).toBe('Keep my newer draft');
    expect(state.nodes.find(n => n.type === 'outputCard')?.data.answerMarkdown).toBe('Last answer');
    s.updateNodeDraft(id, 'Next turn');
    mockRunAiPrompt.mockResolvedValue({text:'OK',exitCode:0});
    await s.submitNodePrompt(id, 'codex');
    expect(mockRunAiPrompt.mock.calls[3][0].prompt).not.toContain('temporary result');
  });

  it('skips a single queued-folder worker and still reviews all other completed drafts', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    s.setAionEnabled(false);
    s.setNodeProvider(id, 'codex');
    useHaloStore.setState({workspacePath: 'skip-sandbox'});
    try {
      s.updateNodeDraft(id, 'Inspect reports sequentially');
      let release!: (value: RunResultPayload) => void;
      mockRunAiPrompt.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }))
        .mockResolvedValueOnce({text:'Checked Gemini',exitCode:0})
        .mockResolvedValueOnce({text:'Checked Agy',exitCode:0})
        .mockResolvedValueOnce({text:'Reviewed two',exitCode:0});
      const run = s.submitNodePrompt(id, FULL_TEAM);
      const [first, next] = useHaloStore.getState().teamProgress!.workers;
      expect(first.status).toBe('Working');
      expect(next.status).toBe('Queued');
      await s.skipWorker(next.nodeId);
      await s.skipWorker(first.nodeId);
      release({text:'Late reply',exitCode:0});
      await run;
      expect(mockRunAiPrompt).toHaveBeenCalledTimes(4);
      const prompt = mockRunAiPrompt.mock.calls[3][0].prompt;
      expect(prompt).toContain('Skipped by user.');
      expect(prompt).not.toContain('Late reply');
      expect(prompt).toContain('Checked Agy');
      expect(prompt).toContain('Checked Gemini');
      const out = useHaloStore.getState().nodes.find(n => n.type === 'outputCard')!;
      expect(out.data.review).toMatchObject({received:2, total:3});
      expect(out.data.answerMarkdown).toContain('Missing replies from Claude');
      expect(useHaloStore.getState().runProgress).toEqual({});
    } finally { useHaloStore.setState({workspacePath:null}); }
  });

  it('hands a failed review to another lead after reload without redispatching workers', async () => {
    const s = useHaloStore.getState();
    const id = s.nodes[0].id;
    s.setNodeProvider(id, 'codex');
    s.setAionEnabled(false);
    s.updateNodeDraft(id, 'Private lead context');
    mockRunAiPrompt.mockResolvedValueOnce({text:'private answer',exitCode:0});
    await s.submitNodePrompt(id, LEAD_ONLY);
    s.updateNodeDraft(id, 'Integrate the room filter');
    mockRunAiPrompt.mockResolvedValueOnce({text:'fixture X',exitCode:0})
      .mockResolvedValueOnce({text:'edge Y',exitCode:0})
      .mockResolvedValueOnce({text:'case Z',exitCode:0})
      .mockRejectedValueOnce(new Error('Warning: hidden logs\n'.repeat(40) + 'ERROR: Your workspace is out of credits.'));
    await s.submitNodePrompt(id, FULL_TEAM);
    const snapshot = useHaloStore.getState();
    const out = snapshot.nodes.find(n => n.type === 'outputCard')!;
    expect(out.data.answerMarkdown).toContain('Usage limit reached');
    expect(out.data.answerMarkdown).not.toContain('hidden logs');
    mockLoadConversationsDb.mockResolvedValueOnce(JSON.parse(JSON.stringify(snapshot.conversations)));
    await s.hydrateConversations();
    expect(retryLeadName(useHaloStore.getState())).toBe('Codex');
    s.setNodeProvider(id, 'claude');
    expect(retryLeadName(useHaloStore.getState())).toBe('Claude');
    s.updateNodeDraft(id, 'A changed request');
    await s.retryLastReview();
    expect(mockRunAiPrompt).toHaveBeenCalledTimes(5);
    s.updateNodeDraft(id, 'Integrate the room filter');
    mockRunAiPrompt.mockResolvedValueOnce({text:'Integrated',exitCode:0});
    await s.retryLastReview();
    await s.retryLastReview();
    expect(mockRunAiPrompt).toHaveBeenCalledTimes(6);
    const call = mockRunAiPrompt.mock.calls[5][0];
    expect(call.providerId).toBe('claude');
    for (const snippet of ['fixture X','edge Y','case Z','Integrate the room filter']) {
      expect(call.prompt).toContain(snippet);
    }
    expect(call.prompt).not.toContain('private answer');
    expect(call.prompt).not.toContain('hidden logs');
    const state = useHaloStore.getState();
    expect(state.nodes[0].data.draft).toBe('');
    expect(state.nodes.find(n => n.type === 'outputCard')?.data.answerMarkdown).toBe('Integrated');
    expect(retryLeadName(state)).toBeUndefined();
    expect(state.teamProgress).toBeUndefined();
  });

  it('reopens the matching project room and keeps each conversation scoped', async () => {
    const s = useHaloStore.getState();
    s.addProjectFolder('fixture-a');
    const a = useHaloStore.getState();
    a.updateNodeDraft(a.nodes[0].id, 'Private A');
    mockRunAiPrompt.mockResolvedValueOnce({text:'Checked A',exitCode:0});
    await a.submitNodePrompt(a.nodes[0].id, LEAD_ONLY);
    s.addProjectFolder('fixture-b');
    const b = useHaloStore.getState();
    expect(b.activeConversationId).not.toBe(a.activeConversationId);
    expect(b.workspacePath).toBe('fixture-b');
    expect(b.nodes[0].data.messages).toEqual([]);
    expect(mockRunAiPrompt.mock.calls[0][0]).toMatchObject({workspacePath:'fixture-a',roomId:a.activeConversationId});
    s.addProjectFolder('fixture-a');
    expect(useHaloStore.getState().activeConversationId).toBe(a.activeConversationId);
    const node = useHaloStore.getState().nodes[0];
    expect(node.type === 'aiCard' && node.data.messages.at(-1)?.text).toBe('Checked A');
    expect(useHaloStore.getState().conversations.find(c=>c.id===b.activeConversationId)?.workspacePath).toBe('fixture-b');
  });

  it('blocks switching and new rooms during active project runs', () => {
    const s = useHaloStore.getState();
    s.addProjectFolder('locked');
    const id = useHaloStore.getState().activeConversationId;
    useHaloStore.setState({runProgress:{work:{label:'Working',since:Date.now()}}});
    try {
      s.addProjectFolder('other');
      s.newConversation('else');
      s.setWorkspacePath('bad');
      expect(useHaloStore.getState()).toMatchObject({workspacePath:'locked',activeConversationId:id});
    } finally {useHaloStore.setState({runProgress:{}});}
  });

  it('only opens project review for real proposals and shortens duplicate file links', async () => {
    const s = useHaloStore.getState();
    s.addProjectFolder('review');
    const id = useHaloStore.getState().nodes[0].id;
    s.setProjectOpen(false);
    s.updateNodeDraft(id,'Check');
    mockRunAiPrompt.mockResolvedValueOnce({text:'**Project review**',exitCode:0});
    await s.submitNodePrompt(id, LEAD_ONLY);
    expect(useHaloStore.getState().projectOpen).toBe(false);
    s.updateNodeDraft(id,'Edit');
    mockRunAiPrompt.mockResolvedValueOnce({text:'[result.txt](./result.txt)',exitCode:0,reviewFiles:1});
    await s.submitNodePrompt(id, LEAD_ONLY);
    expect(useHaloStore.getState().projectOpen).toBe(true);
    const out = useHaloStore.getState().nodes.find(n=>n.type==='outputCard');
    expect(out?.data.answerMarkdown).toContain('Proposed 1 file.');
    expect(out?.data.answerMarkdown).not.toContain('](./');
  });

  it('disables automatic Aion lookup in project rooms and restores rooms across reload', async () => {
    const s = useHaloStore.getState();
    s.setAionEnabled(true);
    s.addProjectFolder('proj-alpha');
    const alphaId = useHaloStore.getState().activeConversationId;
    const nodeId = useHaloStore.getState().nodes[0].id;
    s.updateNodeDraft(nodeId, 'Check math');
    mockRunAiPrompt.mockResolvedValueOnce({ text: 'Verified alpha', exitCode: 0 });
    await s.submitNodePrompt(nodeId, LEAD_ONLY);
    expect(mockQueryAionMemory).not.toHaveBeenCalled();

    s.setProjectOpen(true, true);
    expect(useHaloStore.getState()).toMatchObject({ projectOpen: true, projectPickerMode: true });
    s.addProjectFolder('proj-alpha');
    expect(useHaloStore.getState().projectPickerMode).toBe(false);
    s.setProjectOpen(false);
    expect(useHaloStore.getState()).toMatchObject({ projectOpen: false, projectPickerMode: false });

    const saved = JSON.parse(JSON.stringify(useHaloStore.getState().conversations));
    mockLoadConversationsDb.mockResolvedValueOnce(saved);
    useHaloStore.setState({ approvedRooms: { [alphaId]: 'proj-alpha' } });
    await s.hydrateConversations();
    const restored = useHaloStore.getState();
    expect(restored.activeConversationId).toBe(alphaId);
    expect(restored.workspacePath).toBe('proj-alpha');

    s.addProjectFolder('proj-beta');
    const betaId = useHaloStore.getState().activeConversationId;
    useHaloStore.setState({
      scannedWorkspace: 'proj-beta',
      workspaceChanges: { isGitRepo: true, files: [{ status: 'M', path: 'a.txt' }] },
    });
    s.deleteConversation(betaId);
    const afterDelete = useHaloStore.getState();
    expect(afterDelete.activeConversationId).toBe(alphaId);
    expect(afterDelete.workspacePath).toBe('proj-alpha');
    expect(afterDelete.workspaceChanges).toBeNull();
    expect(afterDelete.scannedWorkspace).toBe('proj-alpha');
  });
});
