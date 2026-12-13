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
 * 对外只有四样东西：CellState、PuzzleDefinition / GameOptions、CellPos，以及 PicrossGame。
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

/** 校验关卡结构，返回问题列表（空数组表示没问题）。只查结构，不查是否有解。 */
function validatePuzzle(puzzle: PuzzleDefinition): string[] {
    const problems: string[] = [];
    const width = puzzle.columnClues.length;
    const height = puzzle.rowClues.length;
    if (width === 0) problems.push("columnClues 不能为空");
    if (height === 0) problems.push("rowClues 不能为空");

    const gapFromBorder = puzzle.gapFromBorder === true;

    const check = (clues: readonly ClueInput[], length: number, label: string): void => {
        clues.forEach((clueInput, index) => {
            let segments: Segment[];
            try {
                segments = compileClue(normalizeClueInput(clueInput), gapFromBorder);
            } catch (error) {
                problems.push(`第 ${index} ${label}线索非法：${String(error)}`);
                return;
            }
            const needed = segmentMinLength(segments);
            if (needed > length) problems.push(`第 ${index} ${label}线索至少要 ${needed} 格，放不进长度 ${length}`);
        });
    };

    check(puzzle.rowClues, width, "行");
    check(puzzle.columnClues, height, "列");
    return problems;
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

/** 安全读取数字数组，越界按 0 处理。只用于前缀和这类一定有界的内部计算。 */
function numberAt(values: readonly number[], index: number): number {
    const value = values[index];
    return value === undefined ? 0 : value;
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

    // 前缀和：到第 i 格（不含）为止的"已知空"与"已涂"数量
    const blankPrefix: number[] = [0];
    const filledPrefix: number[] = [0];
    line.forEach(state => {
        blankPrefix.push(numberAt(blankPrefix, blankPrefix.length - 1) + (isBlank(state) ? 1 : 0));
        filledPrefix.push(numberAt(filledPrefix, filledPrefix.length - 1) + (state === CellState.Filled ? 1 : 0));
    });

    /** [start, end) 能否整体当作 kind 类型（含"还没填"的格子）。 */
    const canPlace = (start: number, end: number, kind: "fill" | "gap"): boolean => {
        if (start < 0 || end > length || start > end) return false;
        const blocked =
            kind === "fill"
                ? numberAt(blankPrefix, end) - numberAt(blankPrefix, start)
                : numberAt(filledPrefix, end) - numberAt(filledPrefix, start);
        return blocked === 0;
    };

    // 从每一格起，连续能当作"实心"或"空"的最大长度
    const fillReach = new Uint16Array(length + 1);
    const gapReach = new Uint16Array(length + 1);
    for (let i = length - 1; i >= 0; i--) {
        const state = cellAt(line, i);
        fillReach[i] = isBlank(state) ? 0 : (fillReach[i + 1] ?? 0) + 1;
        gapReach[i] = state === CellState.Filled ? 0 : (gapReach[i + 1] ?? 0) + 1;
    }
    const maxReach = (start: number, kind: "fill" | "gap"): number =>
        kind === "fill" ? (fillReach[start] ?? 0) : (gapReach[start] ?? 0);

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
            const minLength = segment.length;
            const limit = segment.exact ? segment.length : maxReach(i, segment.kind);
            let ok = false;
            for (let size = minLength; size <= limit; size++) {
                const end = i + size;
                if (end > length) break;
                if (!canPlace(i, end, segment.kind)) break;
                if (flagAt(feasible, end * stride + (k + 1))) {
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
            const minLength = segment.length;
            const limit = segment.exact ? segment.length : maxReach(i, segment.kind);
            for (let size = minLength; size <= limit; size++) {
                const end = i + size;
                if (end > length) break;
                if (!canPlace(i, end, segment.kind)) break;
                from[end * stride + (k + 1)] = 1;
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
            const minLength = segment.length;
            const limit = segment.exact ? segment.length : maxReach(start, segment.kind);
            for (let size = minLength; size <= limit; size++) {
                const end = start + size;
                if (end > length) break;
                if (!canPlace(start, end, segment.kind)) break;
                if (!flagAt(feasible, end * stride + (k + 1))) continue;
                for (let c = start; c < end; c++) {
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

    const canPlace = (start: number, end: number, kind: "fill" | "gap"): boolean => {
        for (let i = start; i < end; i++) {
            const state = cellAt(line, i);
            if (kind === "fill" ? isBlank(state) : state === CellState.Filled) return false;
        }
        return true;
    };

    const walk = (start: number, k: number): void => {
        if (k === segments.length) {
            if (start === length) patterns.push(current.slice());
            return;
        }

        const segment = segments[k]!;
        const minLength = segment.length;
        const limit = segment.exact
            ? segment.length
            : segment.kind === "fill"
              ? (fillReach[start] ?? 0)
              : (gapReach[start] ?? 0);

        for (let size = minLength; size <= limit; size++) {
            const end = start + size;
            if (end > length) break;
            if (!canPlace(start, end, segment.kind)) break;
            for (let i = start; i < end; i++) current[i] = segment.kind === "fill";
            walk(end, k + 1);
        }
    };

    walk(0, 0);
    return patterns;
}

/**
 * 求解，返回最多 maxSolutions 个解（每个解是扁平的 boolean[]，true 表示实心）。
 * 无解时返回空数组；超出节点上限时抛错。
 */
function solvePuzzle(puzzle: PuzzleDefinition, maxSolutions: number): boolean[][] {
    const width = puzzle.columnClues.length;
    const height = puzzle.rowClues.length;
    if (width === 0 || height === 0) return [];

    const gapFromBorder = puzzle.gapFromBorder === true;
    const rowSegments = puzzle.rowClues.map(clue => compileClue(normalizeClueInput(clue), gapFromBorder));
    const columnSegments = puzzle.columnClues.map(clue => compileClue(normalizeClueInput(clue), gapFromBorder));

    const total = width * height;
    const cells = new Array<CellState>(total).fill(CellState.Unknown);
    const solutions: boolean[][] = [];
    let nodes = 0;

    const rowStates = (row: number): CellState[] =>
        Array.from({ length: width }, (_, column) => cellAt(cells, row * width + column));
    const columnStates = (column: number): CellState[] =>
        Array.from({ length: height }, (_, row) => cellAt(cells, row * width + column));

    const restore = (snapshot: readonly CellState[]): void => {
        for (let i = 0; i < total; i++) cells[i] = cellAt(snapshot, i);
    };

    /** 反复扫描所有行列推导到不动点，只重算被改动过的行列。返回 false 表示矛盾。 */
    const propagate = (): boolean => {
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
    };

    const search = (): void => {
        if (solutions.length >= maxSolutions) return;
        if (++nodes > SOLVE_NODE_LIMIT) throw new Error("线索过于复杂，超出求解上限");

        const snapshot = cells.slice();
        if (!propagate()) {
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
            solutions.push(cells.map(state => state === CellState.Filled));
            restore(snapshot);
            return;
        }

        for (const pattern of enumerateLinePatterns(rowStates(bestRow), rowSegments[bestRow] ?? [])) {
            for (let column = 0; column < width; column++) {
                cells[bestRow * width + column] = pattern[column] === true ? CellState.Filled : CellState.Blank;
            }
            search();
            restore(snapshot);
            if (solutions.length >= maxSolutions) break;
        }
        restore(snapshot);
    };

    search();
    return solutions;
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
        const problems = validatePuzzle(puzzle);
        if (problems.length > 0) throw new Error(`谜题定义有误：${problems.join("；")}`);

        this.width = puzzle.columnClues.length;
        this.height = puzzle.rowClues.length;
        this.gapFromBorder = puzzle.gapFromBorder === true;
        this.rowClues = Object.freeze(puzzle.rowClues.map(cloneClue));
        this.columnClues = Object.freeze(puzzle.columnClues.map(cloneClue));
        this.rowSegments = Object.freeze(this.rowClues.map(clue => Object.freeze(compileClue(clue, this.gapFromBorder))));
        this.columnSegments = Object.freeze(this.columnClues.map(clue => Object.freeze(compileClue(clue, this.gapFromBorder))));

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

    private setState(row: number, column: number, state: CellState): void {
        this.assertInBounds(row, column);
        const index = this.index(row, column);
        if (this.cells[index] === CellState.Locked) return;
        this.cells[index] = state;
    }

    // #endregion

    // #region - 判定

    /** 整盘是否完成：所有行、所有列的实心布局都满足各自的线索。 */
    isSolved(): boolean {
        const rowsDone = this.rowSegments.every((segments, row) => this.lineSatisfied(this.rowStates(row), segments));
        if (!rowsDone) return false;
        return this.columnSegments.every((segments, column) => this.lineSatisfied(this.columnStates(column), segments));
    }

    /** 把还没处理的格子视为空，再问"这行还满不满足线索"。 */
    private lineSatisfied(states: readonly CellState[], segments: readonly Segment[]): boolean {
        const resolved = states.map(state => (state === CellState.Filled ? CellState.Filled : CellState.Blank));
        return !analyzeLine(resolved, segments).contradiction;
    }

    /**
     * 当前线索是否有唯一解。
     * 找到第二个解就立刻返回 false，不必搜完整个解空间。
     */
    hasUniqueSolution(): boolean {
        return solvePuzzle(this.toPuzzle(), 2).length === 1;
    }

    // #endregion

    // #region - 求解

    /**
     * 由线索求出一个答案（true 表示实心）。
     * 多解时只给出其中任意一个；无解时返回`undefined`。
     */
    static getAnswerFromClue(puzzle: PuzzleDefinition): boolean[][] | undefined {
        const width = puzzle.columnClues.length;
        const height = puzzle.rowClues.length;
        const solution = solvePuzzle(puzzle, 1)[0];
        if (solution === undefined) return;

        return Array.from({ length: height }, (_, row) => solution.slice(row * width, (row + 1) * width));
    }

    // #endregion

    // #region - 内部

    private toPuzzle(): PuzzleDefinition {
        return {
            rowClues: [...this.rowClues],
            columnClues: [...this.columnClues],
            gapFromBorder: this.gapFromBorder,
        };
    }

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
