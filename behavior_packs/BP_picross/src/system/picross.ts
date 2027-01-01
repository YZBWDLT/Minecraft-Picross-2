/**
 * picross.ts —— 数织（Picross / Nonogram）纯逻辑核心。
 *
 * 设计约束：
 *   1. 不依赖 Minecraft API，也不依赖任何宿主环境（无 DOM、无 console、无计时器），只做纯数据计算。
 *   2. 便于未来照搬到中国版 ModAPI（Python 2.7）：只用枚举、类、数组、普通函数与循环。
 *   3. 只负责"面板与线索的真相"，不关心怎么显示。
 *
 * 线索的两种写法：
 *   - 普通线索：数字，约束"涂满几格"。`[3, 1]` 表示连续 3 格 + 连续 1 格。
 *   - 间隔线索：`"gN"`，约束"空几格"。`[3, "g1", 1]` 表示 3 格实心、恰好 1 格空、1 格实心。
 *   两者按位置交替解释，可以任意混用：
 *     - 相邻两个同类线索之间：隐含"至少 1 格"的相反类型；
 *     - 相邻两个异类线索之间：无缝衔接。
 *
 * 对外导出：CellState、ClueItem / Clue / GapClue / ClueInput、CellPos、
 *           PuzzleDefinition / GameOptions，以及 PicrossGame。
 */

// #region 常量与基础类型

/**
 * 单元格状态，与面板上的四种方块一一对应。
 *
 * 前三种由玩家操作产生，第四种 Locked 由关卡初始状态给定。
 */
export enum CellState {
    /** 未知：对应格子方块。可以铅笔标记，也可以挖掉填涂。 */
    Unknown = "unknown",
    /** 已涂：对应被挖掉的格子（空气），代表实心。 */
    Filled = "filled",
    /** 已标记为空：对应标记格子方块。可以橡皮取消，不能直接挖。 */
    Blank = "blank",
    /** 锁定标记：对应锁定标记格子方块。初始就有，玩家无法修改。 */
    Locked = "locked",
}

/**
 * 线索的一项。
 * - `number`：涂满 n 格。
 * - `` `g${number}` ``：空 n 格。`"g0"` 只在 `gapFromBorder` 为 true 时合法，表示把下一段钉在边缘。
 */
export type ClueItem = number | `g${number}`;

/** 一行/一列的线索（已展开的逐项列表）。 */
export type Clue = readonly ClueItem[];

/**
 * 一整行的间隔线索简写，等价于把每个数字逐个写成 `"gN"`。
 * 例如 `{ gap: [1, 1, 1] }` 与 `["g1", "g1", "g1"]` 完全等价。
 */
export interface GapClue {
    readonly gap: readonly number[];
}

/** 关卡定义里线索的输入形态：逐项列表，或整行间隔简写。 */
export type ClueInput = Clue | GapClue;

/** 面板坐标。 */
export interface CellPos {
    /** 行坐标。左上角的格子的行坐标为`0`，向右为正方向。 */
    row: number;

    /** 列坐标。左上角的格子的列坐标为`0`，向下为正方向。 */
    column: number;
}

/**
 * 关卡定义：只含线索，不含答案。
 * 面板尺寸不单独存储，直接由 rowClues / columnClues 的长度推导，避免"两处真相"。
 */
export interface PuzzleDefinition {
    /** 每行的线索，数组长度即面板高度。 */
    rowClues: ClueInput[];
    /** 每列的线索，数组长度即面板宽度。 */
    columnClues: ClueInput[];
    /**
     * 首尾是间隔线索时，是否必须从面板边缘起算。
     *
     * - `true`（1 代语义）：`["g2", "g1"]` 只能摆成 `□□■■□`，前导和后尾都不许有实心。
     * - `false`（2 代语义，默认）：`□□■□■`、`□□■■□`、`■□□■□` 都合法。
     *
     * 该标志也决定 `"g0"` 是否合法。
     */
    gapFromBorder?: boolean;
}

/** 构造 PicrossGame 的可选项。 */
export interface GameOptions {
    /**
     * 初始就锁定的格子（视为"已知为空"）。
     * 锁定格玩家无法修改，用于关卡作者预置线索、收紧解空间。
     */
    locked?: readonly CellPos[];
}

/** 一局数织的格子状态快照（纯数据，可直接 JSON 序列化，供保存/读取与断线恢复使用）。 */
export interface PicrossSnapshot {
    /** 面板宽度。 */
    readonly width: number;
    /** 面板高度。 */
    readonly height: number;
    /** 按行优先扁平排列的全部单元格状态（长度为 width × height）。 */
    readonly cells: readonly CellState[];
}

// #endregion

// #region 线索编译
//
// 把 Clue 编译成一串 Segment，之后 DP 和枚举只认这个模型。
// 相邻同类型线索之间插入"至少 1 格"的隐含段，把交替语义显式化；
// 两端各补一个"至少 0 格"的自由段，把边缘规则也折进同一套模型里。

interface Segment {
    /** 这一段要求是实心还是空。 */
    kind: "fill" | "gap";
    /** 这段占几格。 */
    length: number;
    /** false 表示"至少 length 格"，长度可以再延长（隐含段和两端自由段）。 */
    exact: boolean;
}

interface ClueAtom {
    kind: "fill" | "gap";
    length: number;
}

/** 把整行简写展开成逐项列表；本身就是列表时原样返回。 */
function normalizeClueInput(clue: ClueInput): Clue {
    return "gap" in clue ? clue.gap.map<ClueItem>(length => `g${length}`) : clue;
}

/** 把线索展开成"涂/空"原子序列，不处理隐含段和边缘。 */
function expandClue(clue: Clue, gapFromBorder: boolean): ClueAtom[] {
    const atoms: ClueAtom[] = [];

    const pushGap = (length: number): void => {
        if (!Number.isInteger(length)) throw new Error(`间隔线索必须是整数，收到：${length}`);
        if (length < 0) throw new Error(`间隔线索不能是负数，收到：${length}`);
        if (length === 0 && !gapFromBorder) {
            throw new Error(`"g0" 只在 gapFromBorder 为 true 时有意义，收到：g0`);
        }
        atoms.push({ kind: "gap", length });
    };

    clue.forEach(item => {
        if (typeof item === "number") {
            if (!Number.isInteger(item)) throw new Error(`线索必须是整数，收到：${item}`);
            if (item < 0) throw new Error(`线索不能是负数，收到：${item}`);
            // 普通线索里的 0 表示"没有这一段"
            if (item === 0) return;
            atoms.push({ kind: "fill", length: item });
            return;
        }

        const matched = /^g(\d+)$/.exec(item);
        if (matched === null) throw new Error(`无法识别的线索：${JSON.stringify(item)}`);
        pushGap(Number(matched[1]));
    });

    return atoms;
}

/**
 * 编译线索：插入隐含段、补齐两端自由段。
 * 返回的序列已经是"首尾各带一个自由段"的完整骨架，DP 里不再需要额外的边缘分支。
 */
function compileClue(clue: Clue, gapFromBorder: boolean): Segment[] {
    const atoms = expandClue(clue, gapFromBorder);
    if (atoms.length === 0) return [];

    const segments: Segment[] = [];
    atoms.forEach((atom, index) => {
        const previous = atoms[index - 1];
        // 同类相邻：中间至少隔 1 格相反类型
        if (previous !== undefined && previous.kind === atom.kind) {
            segments.push({ kind: atom.kind === "fill" ? "gap" : "fill", length: 1, exact: false });
        }
        segments.push({ kind: atom.kind, length: atom.length, exact: true });
    });

    const first = segments[0];
    const last = segments[segments.length - 1];
    if (first !== undefined && last !== undefined) {
        // 首段是实心：前面只能是空（长度任意）；首段是空：前面只能是实心
        if (first.kind === "fill") {
            segments.unshift({ kind: "gap", length: 0, exact: false });
        } else {
            // 从边缘起算时，前导实心被钉死为 0 格
            segments.unshift({ kind: "fill", length: 0, exact: gapFromBorder });
        }

        if (last.kind === "fill") {
            segments.push({ kind: "gap", length: 0, exact: false });
        } else {
            segments.push({ kind: "fill", length: 0, exact: gapFromBorder });
        }
    }

    return segments;
}

/** 线索至少需要多长（各段的固定长度之和）。 */
function segmentMinLength(segments: readonly Segment[]): number {
    return segments.reduce((sum, segment) => sum + segment.length, 0);
}

/** 深拷贝并冻结一份线索，供实例内部保存（整行简写会就地展开）。 */
function cloneClue(clue: ClueInput): Clue {
    return Object.freeze([...normalizeClueInput(clue)]);
}

/**
 * 编译一组线索，顺便把结构问题收集进 `problems`。
 * 编译失败的条目返回空骨架，反正调用方会因 `problems` 非空而抛错。
 */
function compileClueList(
    clues: readonly Clue[],
    length: number,
    label: string,
    gapFromBorder: boolean,
    problems: string[],
): Segment[][] {
    return clues.map((clue, index) => {
        try {
            const segments = compileClue(clue, gapFromBorder);
            const needed = segmentMinLength(segments);
            if (needed > length) problems.push(`第 ${index} ${label}线索至少要 ${needed} 格，放不进长度 ${length}`);
            return segments;
        } catch (error) {
            problems.push(`第 ${index} ${label}线索非法：${String(error)}`);
            return [];
        }
    });
}

// #endregion

// #region 内部小工具

/** 安全读取单元格，越界或脏值一律按 Unknown 处理。 */
function cellAt(cells: readonly CellState[], index: number): CellState {
    const value = cells[index];
    if (value === CellState.Filled) return value;
    if (value === CellState.Blank) return value;
    if (value === CellState.Locked) return value;
    return CellState.Unknown;
}

/**
 * 该状态是否属于"已知为空"。
 * 玩家标记的 Blank 和关卡给定的 Locked 在推理与判定里完全等价，只有能否修改的区别。
 */
function isBlank(state: CellState): boolean {
    return state === CellState.Blank || state === CellState.Locked;
}

/**
 * 读取 DP 的 0/1 可行性表。
 * 用 `=== 1` 而不是真假判断，避免把越界产生的 undefined 当成"不成立"。
 */
function flagAt(flags: Uint8Array, index: number): boolean {
    return flags[index] === 1;
}

// #endregion

// #region 单行推导
//
// 把"当前已知信息 + 线索骨架"下所有合法的摆放求出来，
// 再对每一格判断"是否在所有方案里都被涂 / 都没被涂"，得到必然结论。
// 用两张 DP 表实现：
//
//   feasible[i][k]：从第 i 格开始、还剩第 k 段及以后没放，能否放完。
//   from[i][k]   ：从第 0 格走到第 i 格、已放完前 k 段，是否可达。
//
// 这一段刻意保留 for：两张表都是"扁平数组 + i * stride + k"的下标寻址，
// 还要反向遍历和提前跳出，用数组方法只会更难读。

interface LineAnalysis {
    /** 当前已知条件下是否已经不可能满足线索。 */
    contradiction: boolean;
    /** 在所有合法解里都必须是实心格的列索引（只含原本未知的格子）。 */
    forcedFilled: number[];
    /** 在所有合法解里都必须是空格的列索引（只含原本未知的格子）。 */
    forcedBlank: number[];
}

/** 推导一行：返回必然涂、必然空的格子。不会修改入参数组。 */
function analyzeLine(line: readonly CellState[], segments: readonly Segment[]): LineAnalysis {
    const length = line.length;
    const empty: LineAnalysis = { contradiction: true, forcedFilled: [], forcedBlank: [] };

    // 空线索：整行必须为空
    if (segments.length === 0) {
        if (line.some(state => state === CellState.Filled)) return empty;
        const forcedBlank = line.flatMap((state, i) => (state === CellState.Unknown ? [i] : []));
        return { contradiction: false, forcedFilled: [], forcedBlank };
    }

    if (length === 0) return empty;

    const segCount = segments.length;
    const stride = segCount + 1;

    // 从每一格起，连续能当作"实心"或"空"的最大长度
    const fillReach = new Uint16Array(length + 1);
    const gapReach = new Uint16Array(length + 1);
    for (let i = length - 1; i >= 0; i--) {
        const state = cellAt(line, i);
        fillReach[i] = isBlank(state) ? 0 : (fillReach[i + 1] ?? 0) + 1;
        gapReach[i] = state === CellState.Filled ? 0 : (gapReach[i + 1] ?? 0) + 1;
    }

    /** 从 start 起放当前段，末端下标（不含）最多能到哪。连续可达长度已经保证段内不会碰到冲突格。 */
    const maxEnd = (start: number, segment: Segment): number => {
        const reach = segment.kind === "fill" ? (fillReach[start] ?? 0) : (gapReach[start] ?? 0);
        return start + (segment.exact ? Math.min(segment.length, reach) : reach);
    };

    // feasible：从后往前
    const feasible = new Uint8Array((length + 1) * stride);
    for (let i = length; i >= 0; i--) {
        for (let k = segCount; k >= 0; k--) {
            const offset = i * stride + k;
            if (k === segCount) {
                // 段全部放完，必须正好停在末尾
                feasible[offset] = i === length ? 1 : 0;
                continue;
            }
            const segment = segments[k]!;
            const end = maxEnd(i, segment);
            let ok = false;
            for (let size = segment.length; size <= end - i; size++) {
                if (flagAt(feasible, (i + size) * stride + (k + 1))) {
                    ok = true;
                    break;
                }
            }
            feasible[offset] = ok ? 1 : 0;
        }
    }

    if (!flagAt(feasible, 0)) return empty;

    // from：从前往后
    const from = new Uint8Array((length + 1) * stride);
    from[0] = 1;
    for (let i = 0; i <= length; i++) {
        for (let k = 0; k < segCount; k++) {
            if (!flagAt(from, i * stride + k)) continue;
            const segment = segments[k]!;
            const end = maxEnd(i, segment);
            for (let size = segment.length; size <= end - i; size++) {
                from[(i + size) * stride + (k + 1)] = 1;
            }
        }
    }

    // 统计：某格能否被涂 / 能否为空
    const canFilled = new Uint8Array(length);
    const canBlank = new Uint8Array(length);

    for (let start = 0; start <= length; start++) {
        for (let k = 0; k < segCount; k++) {
            if (!flagAt(from, start * stride + k)) continue;
            const segment = segments[k]!;
            const end = maxEnd(start, segment);
            for (let size = segment.length; size <= end - start; size++) {
                const stop = start + size;
                if (!flagAt(feasible, stop * stride + (k + 1))) continue;
                for (let c = start; c < stop; c++) {
                    if (segment.kind === "fill") canFilled[c] = 1;
                    else canBlank[c] = 1;
                }
            }
        }
    }

    // 结论：只对"目前未知"的格子下判断
    const forcedFilled: number[] = [];
    const forcedBlank: number[] = [];
    line.forEach((state, i) => {
        if (state !== CellState.Unknown) return;
        if (canBlank[i] !== 1) {
            forcedFilled.push(i);
        } else if (canFilled[i] !== 1) {
            forcedBlank.push(i);
        }
    });

    return { contradiction: false, forcedFilled, forcedBlank };
}

// #endregion

// #region 求解器
//
// 约束传播 + 按行分支：
//   1. 反复扫描所有行列，把能确定的格子全推完（逻辑可解的谜题到这一步就结束了）。
//   2. 推不动时，挑"未知格最少"的一行，按它的合法模式分叉。
// 逐格回溯的分支因子是 2、深度等于总格数；按行分叉把深度压到行数，代价是分支因子变大，
// 所以必须先用传播把空格填掉大半，否则会退化。

/** 求解节点上限，防止病态线索（大量多解）把脚本卡死。 */
const SOLVE_NODE_LIMIT = 5000;

/** 枚举一行所有满足线索骨架的候选模式（true 表示实心）。 */
function enumerateLinePatterns(line: readonly CellState[], segments: readonly Segment[]): boolean[][] {
    const length = line.length;
    const patterns: boolean[][] = [];
    const current = new Array<boolean>(length).fill(false);

    if (segments.length === 0) {
        if (!line.some(state => state === CellState.Filled)) patterns.push(current.slice());
        return patterns;
    }

    const fillReach = new Uint16Array(length + 1);
    const gapReach = new Uint16Array(length + 1);
    for (let i = length - 1; i >= 0; i--) {
        const state = cellAt(line, i);
        fillReach[i] = isBlank(state) ? 0 : (fillReach[i + 1] ?? 0) + 1;
        gapReach[i] = state === CellState.Filled ? 0 : (gapReach[i + 1] ?? 0) + 1;
    }

    // 后缀最小长度：从第 k 段起（含）至少还要占多少格，用来提前剪枝
    const suffixMin = new Array<number>(segments.length + 1).fill(0);
    for (let k = segments.length - 1; k >= 0; k--) {
        suffixMin[k] = (suffixMin[k + 1] ?? 0) + segments[k]!.length;
    }

    const walk = (start: number, k: number): void => {
        if (k === segments.length) {
            if (start === length) patterns.push(current.slice());
            return;
        }

        const segment = segments[k]!;
        const reach = segment.kind === "fill" ? (fillReach[start] ?? 0) : (gapReach[start] ?? 0);
        // 末端不能超出这一段的连续可达范围，也要给后面的段留足最小长度
        const lastEnd = Math.min(start + (segment.exact ? Math.min(segment.length, reach) : reach), length - (suffixMin[k + 1] ?? 0));

        for (let end = start + segment.length; end <= lastEnd; end++) {
            for (let i = start; i < end; i++) current[i] = segment.kind === "fill";
            walk(end, k + 1);
        }
    };

    walk(0, 0);
    return patterns;
}

/** 求解结果：包含找到的全部解（扁平数组）以及是否因达到解数/节点上限而被截断。 */
interface SolveResult {
    solutions: boolean[][];
    truncated: boolean;
}

/** 获取一盘全部解的默认上限，避免极端多解把脚本跑爆。 */
const DEFAULT_MAX_SOLUTIONS = 64;

/** 把扁平解转换成二维矩阵（row × column，true 表示实心）。 */
function toAnswerMatrix(solution: readonly boolean[], width: number, height: number): boolean[][] {
    return Array.from({ length: height }, (_, row) => solution.slice(row * width, (row + 1) * width));
}

/**
 * 反复扫描所有行列，将纯单行逻辑能确定的格子推导到不动点。
 * 会原地修改 `cells`，返回 `false` 表示出现矛盾（无解）。
 */
function propagateCells(
    cells: CellState[],
    width: number,
    height: number,
    rowSegments: readonly (readonly Segment[])[],
    columnSegments: readonly (readonly Segment[])[],
): boolean {
    const rowStates = (row: number): CellState[] => Array.from({ length: width }, (_, column) => cellAt(cells, row * width + column));
    const columnStates = (column: number): CellState[] =>
        Array.from({ length: height }, (_, row) => cellAt(cells, row * width + column));

    const dirtyRows = new Uint8Array(height).fill(1);
    const dirtyColumns = new Uint8Array(width).fill(1);

    let working = true;
    while (working) {
        working = false;

        for (let row = 0; row < height; row++) {
            if (dirtyRows[row] !== 1) continue;
            dirtyRows[row] = 0;
            working = true;

            const analysis = analyzeLine(rowStates(row), rowSegments[row] ?? []);
            if (analysis.contradiction) return false;
            for (const column of analysis.forcedFilled) {
                const index = row * width + column;
                if (cells[index] !== CellState.Unknown) continue;
                cells[index] = CellState.Filled;
                dirtyColumns[column] = 1;
            }
            for (const column of analysis.forcedBlank) {
                const index = row * width + column;
                if (cells[index] !== CellState.Unknown) continue;
                cells[index] = CellState.Blank;
                dirtyColumns[column] = 1;
            }
        }

        for (let column = 0; column < width; column++) {
            if (dirtyColumns[column] !== 1) continue;
            dirtyColumns[column] = 0;
            working = true;

            const analysis = analyzeLine(columnStates(column), columnSegments[column] ?? []);
            if (analysis.contradiction) return false;
            for (const row of analysis.forcedFilled) {
                const index = row * width + column;
                if (cells[index] !== CellState.Unknown) continue;
                cells[index] = CellState.Filled;
                dirtyRows[row] = 1;
            }
            for (const row of analysis.forcedBlank) {
                const index = row * width + column;
                if (cells[index] !== CellState.Unknown) continue;
                cells[index] = CellState.Blank;
                dirtyRows[row] = 1;
            }
        }
    }
    return true;
}

/** 根据尺寸与初始锁定格创建初始空白面板状态。 */
function createInitialCells(width: number, height: number, locked?: readonly CellPos[]): CellState[] {
    const cells = new Array<CellState>(width * height).fill(CellState.Unknown);
    if (locked !== undefined) {
        for (const pos of locked) {
            if (pos.row >= 0 && pos.row < height && pos.column >= 0 && pos.column < width) {
                cells[pos.row * width + pos.column] = CellState.Locked;
            }
        }
    }
    return cells;
}

/**
 * 用已编译的线索骨架求解，最多收集 `maxSolutions` 个解（内部会多探 1 个以区分"正好这么多"与"还有更多"）。
 * 达到节点上限或解数上限时保留已收集的解并标记 `truncated = true`。
 */
function solveSegments(
    width: number,
    height: number,
    rowSegments: readonly (readonly Segment[])[],
    columnSegments: readonly (readonly Segment[])[],
    maxSolutions: number,
    locked?: readonly CellPos[],
): SolveResult {
    if (width === 0 || height === 0 || maxSolutions <= 0) return { solutions: [], truncated: false };

    const total = width * height;
    const cells = createInitialCells(width, height, locked);
    const solutions: boolean[][] = [];
    let truncated = false;
    let nodes = 0;

    const rowStates = (row: number): CellState[] => Array.from({ length: width }, (_, column) => cellAt(cells, row * width + column));

    const restore = (snapshot: readonly CellState[]): void => {
        for (let i = 0; i < total; i++) cells[i] = cellAt(snapshot, i);
    };

    const search = (): void => {
        if (truncated) return;
        if (++nodes > SOLVE_NODE_LIMIT) {
            truncated = true;
            return;
        }

        const snapshot = cells.slice();
        if (!propagateCells(cells, width, height, rowSegments, columnSegments)) {
            restore(snapshot);
            return;
        }

        // 挑未知格最少的一行分叉，它的候选模式通常也最少
        let bestRow = -1;
        let bestUnknown = Number.POSITIVE_INFINITY;
        for (let row = 0; row < height; row++) {
            let unknown = 0;
            for (let column = 0; column < width; column++) {
                if (cells[row * width + column] === CellState.Unknown) unknown++;
            }
            if (unknown > 0 && unknown < bestUnknown) {
                bestUnknown = unknown;
                bestRow = row;
            }
        }

        // 没有未知格了，说明整盘已经确定
        if (bestRow < 0) {
            if (solutions.length >= maxSolutions) {
                truncated = true;
            } else {
                solutions.push(cells.map(state => state === CellState.Filled));
            }
            restore(snapshot);
            return;
        }

        for (const pattern of enumerateLinePatterns(rowStates(bestRow), rowSegments[bestRow] ?? [])) {
            for (let column = 0; column < width; column++) {
                cells[bestRow * width + column] = pattern[column] === true ? CellState.Filled : CellState.Blank;
            }
            search();
            restore(snapshot);
            if (truncated) break;
        }
        restore(snapshot);
    };

    search();
    return { solutions, truncated };
}

/** 编译关卡里的线索后求解。 */
function solvePuzzle(puzzle: PuzzleDefinition, maxSolutions: number, locked?: readonly CellPos[]): SolveResult {
    const width = puzzle.columnClues.length;
    const height = puzzle.rowClues.length;
    if (width === 0 || height === 0) return { solutions: [], truncated: false };

    const gapFromBorder = puzzle.gapFromBorder === true;
    const rowSegments = puzzle.rowClues.map(clue => compileClue(normalizeClueInput(clue), gapFromBorder));
    const columnSegments = puzzle.columnClues.map(clue => compileClue(normalizeClueInput(clue), gapFromBorder));
    return solveSegments(width, height, rowSegments, columnSegments, maxSolutions, locked);
}

// #endregion

// #region 游戏实例

/** 代表一局数织游戏。 */
export class PicrossGame {
    /** 数织游戏的宽度。 */
    readonly width: number;

    /** 数织游戏的高度。 */
    readonly height: number;

    /** 数织游戏的全部行线索。 */
    readonly rowClues: readonly Clue[];

    /** 数织游戏的全部列线索。 */
    readonly columnClues: readonly Clue[];

    /** 间隔线索是否必须从面板边缘起算。 */
    readonly gapFromBorder: boolean;

    private readonly cells: CellState[];
    private readonly rowSegments: readonly (readonly Segment[])[];
    private readonly columnSegments: readonly (readonly Segment[])[];

    constructor(puzzle: PuzzleDefinition, options?: GameOptions) {
        const gapFromBorder = puzzle.gapFromBorder === true;
        const rowClues = Object.freeze(puzzle.rowClues.map(cloneClue));
        const columnClues = Object.freeze(puzzle.columnClues.map(cloneClue));

        const problems: string[] = [];
        if (columnClues.length === 0) problems.push("columnClues 不能为空");
        if (rowClues.length === 0) problems.push("rowClues 不能为空");
        const rowSegments = compileClueList(rowClues, columnClues.length, "行", gapFromBorder, problems);
        const columnSegments = compileClueList(columnClues, rowClues.length, "列", gapFromBorder, problems);
        if (problems.length > 0) throw new Error(`谜题定义有误：${problems.join("；")}`);

        this.width = columnClues.length;
        this.height = rowClues.length;
        this.gapFromBorder = gapFromBorder;
        this.rowClues = rowClues;
        this.columnClues = columnClues;
        this.rowSegments = Object.freeze(rowSegments.map(segments => Object.freeze(segments)));
        this.columnSegments = Object.freeze(columnSegments.map(segments => Object.freeze(segments)));

        this.cells = new Array<CellState>(this.width * this.height).fill(CellState.Unknown);
        options?.locked?.forEach(position => {
            this.assertInBounds(position.row, position.column);
            this.cells[this.index(position.row, position.column)] = CellState.Locked;
        });
    }

    // #region - 读取

    /** 读取指定格子的当前状态。 */
    getCellState(row: number, column: number): CellState {
        this.assertInBounds(row, column);
        return cellAt(this.cells, this.index(row, column));
    }

    /**
     * 所有锁定格的坐标，按 row、column 升序排列。
     * 直接从面板状态里扫出来，不额外维护索引，避免"两处真相"。
     */
    getLockedCells(): CellPos[] {
        return this.cells.flatMap((state, index) => {
            if (state !== CellState.Locked) return [];
            const row = Math.floor(index / this.width);
            return [{ row, column: index - row * this.width }];
        });
    }

    // #endregion

    // #region - 写入

    /** 填涂一格（挖掉格子方块）。锁定格不受影响。 */
    markFilled(row: number, column: number): void {
        this.setState(row, column, CellState.Filled);
    }

    /** 标记一格为空（铅笔）。锁定格不受影响。 */
    markBlank(row: number, column: number): void {
        this.setState(row, column, CellState.Blank);
    }

    /** 取消标记（橡皮），回到格子方块。锁定格不受影响。 */
    markUnknown(row: number, column: number): void {
        this.setState(row, column, CellState.Unknown);
    }

    /** 导出当前面板状态的纯数据快照。 */
    createSnapshot(): PicrossSnapshot {
        return {
            width: this.width,
            height: this.height,
            cells: this.cells.slice(),
        };
    }

    /** 从快照恢复当前面板的全部单元格状态（初始锁定格始终保留不变）。 */
    restoreSnapshot(snapshot: PicrossSnapshot): void {
        const expected = this.width * this.height;
        if (snapshot.width !== this.width || snapshot.height !== this.height || snapshot.cells.length !== expected) {
            throw new Error(
                `快照尺寸不匹配：期望 ${this.width}×${this.height}（${expected} 格），收到 ${snapshot.width}×${snapshot.height}（${snapshot.cells.length} 格）`,
            );
        }
        for (let i = 0; i < expected; i++) {
            if (this.cells[i] === CellState.Locked) continue;
            const next = cellAt(snapshot.cells, i);
            this.cells[i] = next === CellState.Locked ? CellState.Blank : next;
        }
    }

    private setState(row: number, column: number, state: CellState): void {
        this.assertInBounds(row, column);
        const index = this.index(row, column);
        if (this.cells[index] === CellState.Locked) return;
        this.cells[index] = state;
    }

    // #endregion

    // #region - 判定

    /** 指定行当前的实心布局是否满足该行线索。 */
    isRowSatisfied(row: number): boolean {
        if (!Number.isInteger(row) || row < 0 || row >= this.height) throw new Error(`行号越界：${row}`);
        return this.lineSatisfied(this.rowStates(row), this.rowSegments[row] ?? []);
    }

    /** 指定列当前的实心布局是否满足该列线索。 */
    isColumnSatisfied(column: number): boolean {
        if (!Number.isInteger(column) || column < 0 || column >= this.width) throw new Error(`列号越界：${column}`);
        return this.lineSatisfied(this.columnStates(column), this.columnSegments[column] ?? []);
    }

    /** 整盘是否完成：所有行、所有列的实心布局都满足各自的线索。 */
    isSolved(): boolean {
        const rowsDone = this.rowSegments.every((segments, row) => this.lineSatisfied(this.rowStates(row), segments));
        if (!rowsDone) return false;
        return this.columnSegments.every((segments, column) => this.lineSatisfied(this.columnStates(column), segments));
    }

    /** 把还没处理的格子视为空，直接按骨架顺序核对每一段。 */
    private lineSatisfied(states: readonly CellState[], segments: readonly Segment[]): boolean {
        if (segments.length === 0) return !states.some(state => state === CellState.Filled);

        let position = 0;
        const matched = segments.every(segment => {
            const wantFilled = segment.kind === "fill";
            if (segment.exact) {
                if (position + segment.length > states.length) return false;
                for (let i = 0; i < segment.length; i++) {
                    if ((states[position + i] === CellState.Filled) !== wantFilled) return false;
                }
                position += segment.length;
                return true;
            }

            let length = 0;
            while (position < states.length && (states[position] === CellState.Filled) === wantFilled) {
                position++;
                length++;
            }
            return length >= segment.length;
        });
        return matched && position === states.length;
    }

    /**
     * 当前线索是否有唯一解。
     * 找到第二个解就立刻返回 false，不必搜完整个解空间；超出求解上限时同样返回 false（无法确认唯一）。
     */
    hasUniqueSolution(): boolean {
        const result = solveSegments(this.width, this.height, this.rowSegments, this.columnSegments, 1, this.getLockedCells());
        return !result.truncated && result.solutions.length === 1;
    }

    /**
     * 当前关卡是否仅靠纯单行逻辑推理（无猜测、无分支回溯）即可完全解出。
     * 无解、多解或需要假设试错的关卡均返回 `false`。
     */
    isLineSolvable(): boolean {
        const cells = createInitialCells(this.width, this.height, this.getLockedCells());
        if (!propagateCells(cells, this.width, this.height, this.rowSegments, this.columnSegments)) return false;
        return !cells.some(state => state === CellState.Unknown);
    }

    /**
     * 当前关卡是否需要猜测（纯单行逻辑推到停滞后，既未推出完整解、也未推出矛盾，必须分叉假设）。
     * - 纯逻辑可直接解出的无猜关 → `false`
     * - 纯逻辑可直接推出矛盾的无解关 → `false`
     * - 必须猜测/反证才能继续的关（含所有多解关与部分高难唯一解/无解关）→ `true`
     */
    requiresGuessing(): boolean {
        const cells = createInitialCells(this.width, this.height, this.getLockedCells());
        if (!propagateCells(cells, this.width, this.height, this.rowSegments, this.columnSegments)) return false;
        return cells.some(state => state === CellState.Unknown);
    }

    // #endregion

    // #region - 求解

    /**
     * 求出当前关卡的唯一答案（true 表示实心）。
     * 无解、多解或超出求解上限时返回 `undefined`。
     */
    getUniqueAnswer(): boolean[][] | undefined {
        const result = solveSegments(this.width, this.height, this.rowSegments, this.columnSegments, 1, this.getLockedCells());
        if (result.truncated || result.solutions.length !== 1) return;
        const solution = result.solutions[0];
        if (solution === undefined) return;
        return toAnswerMatrix(solution, this.width, this.height);
    }

    /** 尽可能求出当前关卡的所有解（受 `maxSolutions` 与求解节点上限保护），并返回是否因达到上限而截断。 */
    getAllAnswers(maxSolutions: number = DEFAULT_MAX_SOLUTIONS): {
        /** 求解出的所有答案。 */ answers: boolean[][][];
        /** 是否因步数太多而被截断。 */ truncated: boolean;
    } {
        const result = solveSegments(
            this.width,
            this.height,
            this.rowSegments,
            this.columnSegments,
            maxSolutions,
            this.getLockedCells(),
        );
        return {
            answers: result.solutions.map(solution => toAnswerMatrix(solution, this.width, this.height)),
            truncated: result.truncated,
        };
    }

    /**
     * 由线索尽可能求出所有答案（每个答案为 `boolean[][]`，true 表示实心）。
     * 无解时返回空数组 `[]`；单解返回 `[answer]`；多解返回多个解（受 `maxSolutions` 与求解节点上限保护）。
     */
    static getAnswerFromClue(puzzle: PuzzleDefinition, maxSolutions: number = DEFAULT_MAX_SOLUTIONS): boolean[][][] {
        const width = puzzle.columnClues.length;
        const height = puzzle.rowClues.length;
        const result = solvePuzzle(puzzle, maxSolutions);
        return result.solutions.map(solution => toAnswerMatrix(solution, width, height));
    }

    // #endregion

    // #region - 内部

    private index(row: number, column: number): number {
        return row * this.width + column;
    }

    private rowStates(row: number): CellState[] {
        return Array.from({ length: this.width }, (_, column) => cellAt(this.cells, this.index(row, column)));
    }

    private columnStates(column: number): CellState[] {
        return Array.from({ length: this.height }, (_, row) => cellAt(this.cells, this.index(row, column)));
    }

    private assertInBounds(row: number, column: number): void {
        if (!Number.isInteger(row) || !Number.isInteger(column)) throw new Error("坐标必须是整数");
        if (row < 0 || row >= this.height || column < 0 || column >= this.width) {
            throw new Error(`坐标越界：(${row}, ${column})`);
        }
    }

    // #endregion
}

// #endregion
