/**
 * picross.ts —— 数织（Picross / Nonogram）纯逻辑核心。
 *
 * 设计约束：
 *   1. 不依赖 Minecraft API，也不依赖任何宿主环境（无 DOM、无 console、无计时器），只做纯数据计算。
 *   2. 便于未来照搬到中国版 ModAPI（Python 2.7）：只用枚举、类、数组、普通函数与循环。
 *   3. 只负责"面板与线索的真相"，不关心怎么显示。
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

/** 一行/一列线索的表达：例如 [3, 1] 表示"连续 3 格 + 连续 1 格"。 */
export type Clue = readonly number[];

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
    rowClues: Clue[];
    /** 每列的线索，数组长度即面板宽度。 */
    columnClues: Clue[];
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

/**
 * 规范化线索：去掉 0、校验非负整数。返回新数组，不修改入参。
 */
function normalizeClue(clue: Clue): number[] {
    const result: number[] = [];
    clue.forEach(value => {
        if (!Number.isInteger(value)) throw new Error(`线索必须是整数，收到：${value}`);
        if (value < 0) throw new Error(`线索不能是负数，收到：${value}`);
        // 0 代表"没有线索"，等价于空数组
        if (value === 0) return;
        result.push(value);
    });
    return result;
}

/** 从一行单元格状态生成线索（连续实心段长度）。 */
function clueFromLine(line: readonly CellState[]): Clue {
    const clue: number[] = [];
    let run = 0;
    line.forEach(state => {
        if (state === CellState.Filled) {
            run++;
        } else if (run > 0) {
            clue.push(run);
            run = 0;
        }
    });
    if (run > 0) clue.push(run);
    return clue;
}

/** 两个线索是否完全相同。 */
function cluesEqual(a: Clue, b: Clue): boolean {
    if (a.length !== b.length) return false;
    return a.every((value, index) => value === b[index]);
}

/** 线索在给定长度的行里是否放得下（段与段之间至少留一格）。 */
function clueFits(clue: Clue, length: number): boolean {
    if (clue.length === 0) return length >= 0;
    const total = clue.reduce((sum, value) => sum + value, 0);
    return total + clue.length - 1 <= length;
}

/** 校验关卡结构，返回问题列表（空数组表示没问题）。只查结构，不查是否有解。 */
function validatePuzzle(puzzle: PuzzleDefinition): string[] {
    const problems: string[] = [];
    const width = puzzle.columnClues.length;
    const height = puzzle.rowClues.length;
    if (width === 0) problems.push("columnClues 不能为空");
    if (height === 0) problems.push("rowClues 不能为空");

    const check = (clues: readonly Clue[], length: number, label: string): void => {
        clues.forEach((clue, index) => {
            let runs: number[];
            try {
                runs = normalizeClue(clue);
            } catch (error) {
                problems.push(`第 ${index} ${label}线索非法：${String(error)}`);
                return;
            }
            if (!clueFits(runs, length)) problems.push(`第 ${index} ${label}线索在长度 ${length} 里放不下`);
        });
    };

    check(puzzle.rowClues, width, "行");
    check(puzzle.columnClues, height, "列");
    return problems;
}

// #endregion

// #region 单行推导
//
// 把"当前已知信息 + 线索"下所有合法的线段摆放方式求出来，
// 再对每一格判断"是否在所有方案里都被涂 / 都没被涂"，得到必然结论。
// 用两次动态规划实现，复杂度 O(行长 × 线索段数)。
//
//   feasible[i][k]：从第 i 格开始、还剩第 k 段及以后没放，能否放完。
//   from[i][k]   ：从第 0 格走到第 i 格、已放完前 k 段，是否可达。
//
// 这一段刻意保留 for：两张 DP 表都是"扁平数组 + i * stride + k"的下标寻址，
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
function analyzeLine(line: readonly CellState[], clue: Clue): LineAnalysis {
    const length = line.length;
    const runs = normalizeClue(clue);
    const runCount = runs.length;

    const empty: LineAnalysis = { contradiction: true, forcedFilled: [], forcedBlank: [] };

    // 本行没有任何线索：整行必须为空。
    if (runCount === 0) {
        if (line.some(state => state === CellState.Filled)) return empty;
        const forcedBlank = line.flatMap((state, i) => (state === CellState.Unknown ? [i] : []));
        return { contradiction: false, forcedFilled: [], forcedBlank };
    }

    if (length === 0) return empty;

    // 预处理：空格前缀、后缀是否还残留实心格
    const blankPrefix = line.reduce<number[]>(
        (prefix, state) => {
            const last = numberAt(prefix, prefix.length - 1);
            prefix.push(last + (isBlank(state) ? 1 : 0));
            return prefix;
        },
        [0],
    );

    const noFilledFrom = new Uint8Array(length + 1);
    noFilledFrom[length] = 1;
    for (let i = length - 1; i >= 0; i--) {
        const clear = cellAt(line, i) !== CellState.Filled && flagAt(noFilledFrom, i + 1);
        noFilledFrom[i] = clear ? 1 : 0;
    }

    // 从 start 开始放长度为 runLength 的段是否合法（段内不能有已标记的空格）
    const canPlace = (start: number, runLength: number): boolean => {
        if (runLength <= 0 || start < 0 || start + runLength > length) return false;
        const blanks = numberAt(blankPrefix, start + runLength) - numberAt(blankPrefix, start);
        return blanks === 0;
    };

    const stride = runCount + 1;

    // feasible：从后往前
    const feasible = new Uint8Array((length + 1) * stride);
    for (let i = length; i >= 0; i--) {
        for (let k = runCount; k >= 0; k--) {
            const offset = i * stride + k;
            if (i === length) {
                // 已走到末尾，只有"段也放完了"才算成功
                feasible[offset] = k === runCount ? 1 : 0;
                continue;
            }
            if (k === runCount) {
                // 段放完了，剩下的格必须都不是实心
                feasible[offset] = flagAt(noFilledFrom, i) ? 1 : 0;
                continue;
            }
            let ok = false;
            // 选择 1：本格留空
            if (cellAt(line, i) !== CellState.Filled && flagAt(feasible, (i + 1) * stride + k)) ok = true;
            // 选择 2：本格作为第 k 段的起点
            if (!ok) {
                const runLength = numberAt(runs, k);
                if (canPlace(i, runLength)) {
                    const next = i + runLength;
                    if (next === length) {
                        ok = flagAt(feasible, length * stride + (k + 1));
                    } else if (cellAt(line, next) !== CellState.Filled) {
                        // 段后至少留一个空格作分隔
                        ok = flagAt(feasible, (next + 1) * stride + (k + 1));
                    }
                }
            }
            feasible[offset] = ok ? 1 : 0;
        }
    }

    if (!flagAt(feasible, 0)) return empty;

    // from：从前往后
    const from = new Uint8Array((length + 1) * stride);
    from[0] = 1;
    for (let i = 0; i < length; i++) {
        for (let k = 0; k <= runCount; k++) {
            if (!flagAt(from, i * stride + k)) continue;
            if (cellAt(line, i) !== CellState.Filled) from[(i + 1) * stride + k] = 1;
            if (k < runCount) {
                const runLength = numberAt(runs, k);
                if (canPlace(i, runLength)) {
                    const next = i + runLength;
                    if (next === length) {
                        from[length * stride + (k + 1)] = 1;
                    } else if (cellAt(line, next) !== CellState.Filled) {
                        from[(next + 1) * stride + (k + 1)] = 1;
                    }
                }
            }
        }
    }

    // 统计：某格能否被涂 / 能否为空
    const canFilled = new Uint8Array(length);
    const canBlank = new Uint8Array(length);

    // 情形 A：作为某一段的组成部分（必然被涂），
    //         以及作为"段与段之间的分隔空格"（必然为空）。
    //         注意：分隔格不在 DP 的决策点上，必须单独补进来，否则会被漏判成"必涂"。
    for (let i = 0; i < length; i++) {
        for (let k = 0; k < runCount; k++) {
            if (!flagAt(from, i * stride + k)) continue;
            const runLength = numberAt(runs, k);
            if (!canPlace(i, runLength)) continue;
            const end = i + runLength;
            if (end === length) {
                if (!flagAt(feasible, length * stride + (k + 1))) continue;
            } else {
                // 段后必须留一个空格，那一格不能已经是实心
                if (cellAt(line, end) === CellState.Filled) continue;
                if (!flagAt(feasible, (end + 1) * stride + (k + 1))) continue;
                canBlank[end] = 1;
            }
            for (let c = i; c < end; c++) canFilled[c] = 1;
        }
    }

    // 情形 B：作为自由决策点上的空格
    line.forEach((state, i) => {
        if (state === CellState.Filled) return;
        for (let k = 0; k <= runCount; k++) {
            if (flagAt(from, i * stride + k) && flagAt(feasible, (i + 1) * stride + k)) {
                canBlank[i] = 1;
                break;
            }
        }
    });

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

/** 枚举一行所有满足线索的候选模式（true 表示实心）。 */
function enumerateLinePatterns(line: readonly CellState[], clue: Clue): boolean[][] {
    const length = line.length;
    const runs = normalizeClue(clue);
    const patterns: boolean[][] = [];
    const current = new Array<boolean>(length).fill(false);

    const walk = (runIndex: number, start: number): void => {
        // 所有段都放完了，剩下的格子必须能全部为空
        if (runIndex === runs.length) {
            for (let i = start; i < length; i++) {
                if (line[i] === CellState.Filled) return;
            }
            for (let i = start; i < length; i++) current[i] = false;
            patterns.push(current.slice());
            return;
        }

        const runLength = runs[runIndex] ?? 0;
        // 本段加上后续各段（含分隔）至少还要占多少格
        let needed = runLength;
        for (let k = runIndex + 1; k < runs.length; k++) needed += (runs[k] ?? 0) + 1;

        const lastStart = length - needed;
        for (let begin = start; begin <= lastStart; begin++) {
            // begin 之前的格都要留空，碰到实心格就不能再往后挪了
            if (begin > start && line[begin - 1] === CellState.Filled) return;

            // 段内不能有已标记为空的格子
            let blocked = false;
            for (let i = begin; i < begin + runLength; i++) {
                if (isBlank(cellAt(line, i))) {
                    blocked = true;
                    break;
                }
            }
            if (blocked) continue;

            // 段后至少要留一格分隔，那一格不能已经是实心
            const after = begin + runLength;
            if (after < length && line[after] === CellState.Filled) continue;

            for (let i = start; i < begin; i++) current[i] = false;
            for (let i = begin; i < after; i++) current[i] = true;
            if (after < length) current[after] = false;

            walk(runIndex + 1, after + 1 < length ? after + 1 : length);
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

    const rowClues = puzzle.rowClues.map(normalizeClue);
    const columnClues = puzzle.columnClues.map(normalizeClue);
    const total = width * height;
    const cells = new Array<CellState>(total).fill(CellState.Unknown);
    const solutions: boolean[][] = [];
    let nodes = 0;

    const rowStates = (row: number): CellState[] => Array.from({ length: width }, (_, column) => cellAt(cells, row * width + column));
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

                const analysis = analyzeLine(rowStates(row), rowClues[row] ?? []);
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

                const analysis = analyzeLine(columnStates(column), columnClues[column] ?? []);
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

        for (const pattern of enumerateLinePatterns(rowStates(bestRow), rowClues[bestRow] ?? [])) {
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

    private readonly cells: CellState[];

    constructor(puzzle: PuzzleDefinition, options?: GameOptions) {
        const problems = validatePuzzle(puzzle);
        if (problems.length > 0) throw new Error(`谜题定义有误：${problems.join("；")}`);

        this.width = puzzle.columnClues.length;
        this.height = puzzle.rowClues.length;
        this.rowClues = Object.freeze(puzzle.rowClues.map(clue => Object.freeze(normalizeClue(clue))));
        this.columnClues = Object.freeze(puzzle.columnClues.map(clue => Object.freeze(normalizeClue(clue))));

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

    /** 整盘是否完成：所有行、所有列的实心段都等于线索。 */
    isSolved(): boolean {
        const rowsDone = this.rowClues.every((clue, row) => cluesEqual(clueFromLine(this.rowStates(row)), clue));
        if (!rowsDone) return false;
        return this.columnClues.every((clue, column) => cluesEqual(clueFromLine(this.columnStates(column)), clue));
    }

    /**
     * 当前线索是否有唯一解。
     * 找到第二个解就立刻返回 false，不必搜完整个解空间。
     */
    hasUniqueSolution(): boolean {
        const puzzle: PuzzleDefinition = { rowClues: [...this.rowClues], columnClues: [...this.columnClues] };
        return solvePuzzle(puzzle, 2).length === 1;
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
