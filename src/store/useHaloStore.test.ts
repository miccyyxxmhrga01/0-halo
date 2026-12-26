import { beforeEach, describe, expect, it } from 'vitest';
import { useHaloStore } from './useHaloStore';

describe('useHaloStore dynamic multi-window flows', () => {
  beforeEach(() => {
    // Reset to a fresh conversation for each test
    const store = useHaloStore.getState();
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
});
