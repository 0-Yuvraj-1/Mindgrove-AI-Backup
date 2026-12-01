import {
  KNOWLEDGE_CATEGORIES,
  type KnowledgeCategory,
  type MemoryItem,
  type TaskItem,
} from '../types/mindgrove';

export type TreeNodeKind = 'core' | 'category' | 'memory' | 'root-topic';

export interface GraphNode {
  id: string;
  kind: TreeNodeKind;
  label: string;
  subtitle: string;
  category: KnowledgeCategory | 'Core';
  x: number;
  y: number;
  radius: number;
  accentColor: string;
  memory?: MemoryItem;
  memoryCount?: number;
  linkedTaskCount?: number;
  parentId: string | null;
}

export interface GraphEdge {
  id: string;
  fromId: string;
  toId: string;
  kind: 'trunk' | 'branch' | 'root-link';
  pathD: string;
  color: string;
  label?: string;
  score?: number;
}

export interface MangroveGraph {
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
  nodeMap: Map<string, GraphNode>;
}

const CATEGORY_COLORS: Record<KnowledgeCategory, string> = {
  'Personal knowledge': '#45DDF5',
  Documents: '#4F8CFF',
  Notes: '#C084FC',
  People: '#E879F9',
  Events: '#FFC66D',
  Tasks: '#55D6A5',
  Ideas: '#A855F7',
  Learning: '#38BDF8',
  Projects: '#F472B6',
};

export function getCategoryColor(category: KnowledgeCategory | 'Core'): string {
  if (category === 'Core') return '#45DDF5';
  return CATEGORY_COLORS[category] || '#A855F7';
}

function organicCurve(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  bendSign = 1,
  sag = 0
): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const offset = Math.min(54, len * 0.16) * bendSign;

  const cx1 = x1 + dx * 0.34 + nx * offset;
  const cy1 = y1 + dy * 0.34 + ny * offset + sag * 0.4;
  const cx2 = x1 + dx * 0.68 - nx * (offset * 0.45);
  const cy2 = y1 + dy * 0.68 - ny * (offset * 0.45) + sag;

  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

// Organic mangrove radial angles (upper canopy & lower root arc)
const CATEGORY_ANGLES_DEG: Record<KnowledgeCategory, number> = {
  'Personal knowledge': -90,
  Projects: -135,
  Documents: -45,
  Ideas: -165,
  Learning: -15,
  Notes: 155,
  People: 25,
  Events: 120,
  Tasks: 60,
};

export function buildMangroveGraph(
  memories: MemoryItem[],
  tasks: TaskItem[],
  options: {
    collapsedCategories: Set<KnowledgeCategory>;
    activeCategoryFilter: KnowledgeCategory | 'All';
  }
): MangroveGraph {
  const width = 1400;
  const height = 960;
  const centerX = width / 2;
  const centerY = height / 2;

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];

  const coreNode: GraphNode = {
    id: 'core',
    kind: 'core',
    label: 'Mindgrove Core',
    subtitle: `${memories.length} memor${memories.length === 1 ? 'y' : 'ies'} rooted`,
    category: 'Core',
    x: centerX,
    y: centerY,
    radius: 42,
    accentColor: '#45DDF5',
    parentId: null,
  };
  nodes.push(coreNode);

  const taskCountByMemory = new Map<string, number>();
  for (const t of tasks) {
    if (t.sourceMemoryId && !t.completed) {
      taskCountByMemory.set(
        t.sourceMemoryId,
        (taskCountByMemory.get(t.sourceMemoryId) || 0) + 1
      );
    }
  }

  const visibleMemoryIds = new Set<string>();

  KNOWLEDGE_CATEGORIES.forEach((category, catIdx) => {
    if (
      options.activeCategoryFilter !== 'All' &&
      options.activeCategoryFilter !== category
    ) {
      return;
    }

    const catMemories = memories.filter((m) => m.category === category);
    const angleRad = (CATEGORY_ANGLES_DEG[category] * Math.PI) / 180;
    const baseDist = catMemories.length > 0 ? 225 : 175;
    const catX = centerX + Math.cos(angleRad) * baseDist;
    const catY = centerY + Math.sin(angleRad) * baseDist * 0.84;
    const catId = `cat:${category}`;
    const color = getCategoryColor(category);

    nodes.push({
      id: catId,
      kind: 'category',
      label: category,
      subtitle:
        catMemories.length > 0
          ? `${catMemories.length} memor${catMemories.length === 1 ? 'y' : 'ies'}`
          : 'Ready for memories',
      category,
      x: catX,
      y: catY,
      radius: catMemories.length > 0 ? 23 : 15,
      accentColor: color,
      memoryCount: catMemories.length,
      parentId: 'core',
    });

    edges.push({
      id: `edge_core_${catId}`,
      fromId: 'core',
      toId: catId,
      kind: 'trunk',
      pathD: organicCurve(
        centerX,
        centerY,
        catX,
        catY,
        catIdx % 2 === 0 ? 1 : -1,
        angleRad > 0 ? 16 : -8
      ),
      color,
    });

    if (options.collapsedCategories.has(category)) {
      return;
    }

    const count = catMemories.length;
    const spreadRad = Math.min(1.25, 0.42 + count * 0.17);

    catMemories.forEach((memory, idx) => {
      const offsetRatio = count === 1 ? 0 : idx / (count - 1) - 0.5;
      const leafAngle = angleRad + offsetRatio * spreadRad;
      const ringOffset = (idx % 2) * 38 + Math.floor(idx / 3) * 32;
      const leafDist = 148 + ringOffset;

      const memX = Math.max(96, Math.min(width - 96, catX + Math.cos(leafAngle) * leafDist));
      const memY = Math.max(88, Math.min(height - 88, catY + Math.sin(leafAngle) * leafDist * 0.9));
      const linkedTaskCount = taskCountByMemory.get(memory.id) || 0;

      visibleMemoryIds.add(memory.id);
      nodes.push({
        id: memory.id,
        kind: 'memory',
        label: memory.title,
        subtitle: memory.sourceLabel,
        category,
        x: memX,
        y: memY,
        radius: 14 + Math.min(6, memory.connections.length * 1.5),
        accentColor: color,
        memory,
        linkedTaskCount,
        parentId: catId,
      });

      edges.push({
        id: `edge_${catId}_${memory.id}`,
        fromId: catId,
        toId: memory.id,
        kind: 'branch',
        pathD: organicCurve(catX, catY, memX, memY, idx % 2 === 0 ? -1 : 1, 6),
        color,
      });
    });
  });

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const seenCrossLinks = new Set<string>();

  for (const memory of memories) {
    if (!visibleMemoryIds.has(memory.id)) continue;
    const sourceNode = nodeMap.get(memory.id);
    if (!sourceNode) continue;

    for (const conn of memory.connections) {
      if (!visibleMemoryIds.has(conn.targetMemoryId)) continue;
      const targetNode = nodeMap.get(conn.targetMemoryId);
      if (!targetNode) continue;

      const pairKey = [memory.id, conn.targetMemoryId].sort().join('::');
      if (seenCrossLinks.has(pairKey)) continue;
      seenCrossLinks.add(pairKey);

      edges.push({
        id: `root_${pairKey}`,
        fromId: memory.id,
        toId: conn.targetMemoryId,
        kind: 'root-link',
        pathD: organicCurve(sourceNode.x, sourceNode.y, targetNode.x, targetNode.y, 1, 22),
        color: '#45DDF5',
        label: conn.reason,
        score: conn.score,
      });
    }
  }

  return {
    width,
    height,
    centerX,
    centerY,
    nodes,
    edges,
    nodeMap,
  };
}

export function getHighlightedGraphSets(
  graph: MangroveGraph,
  focusNodeId: string | null
): {
  nodeIds: Set<string>;
  edgeIds: Set<string>;
} {
  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  if (!focusNodeId) return { nodeIds, edgeIds };

  const target = graph.nodeMap.get(focusNodeId);
  if (!target) return { nodeIds, edgeIds };

  nodeIds.add(target.id);

  // Walk upward to Core trunk
  let cursor: GraphNode | undefined = target;
  while (cursor?.parentId) {
    const parent = graph.nodeMap.get(cursor.parentId);
    if (!parent) break;
    nodeIds.add(parent.id);
    const parentEdge = graph.edges.find(
      (e) =>
        (e.fromId === parent.id && e.toId === cursor!.id) ||
        (e.toId === parent.id && e.fromId === cursor!.id)
    );
    if (parentEdge) edgeIds.add(parentEdge.id);
    cursor = parent;
  }

  // Highlight direct children / cross-linked roots
  for (const edge of graph.edges) {
    if (edge.fromId === target.id || edge.toId === target.id) {
      edgeIds.add(edge.id);
      nodeIds.add(edge.fromId);
      nodeIds.add(edge.toId);
    }
  }

  return { nodeIds, edgeIds };
}
