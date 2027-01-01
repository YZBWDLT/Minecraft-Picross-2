// *-*-*-*-*-*-* 关卡面板 *-*-*-*-*-*-*
// 面板的几何定义、布局计算与面板操作。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as common from "./common";
import * as picross from "./picross";
import type { MinecraftPicrossGame } from "./game";

// #region 接口定义

/** 关卡的面板布局。 */
export interface BoardLayout {
    /** 面板左上角（第 0 行第 0 列）的坐标。 */
    readonly startLocation: minecraft.Vector3;

    /** 格子区（不含线索区）的中心，用于摆放镜头和玩家站位。 */
    readonly cellCenter: minecraft.Vector3;

    /** 整个面板的矩形，用于一次性铺满。 */
    readonly boardVolume: BoardVolume;

    /** 整块面板（含线索区）的矩形，用于开场取景。 */
    readonly panelVolume: BoardVolume;

    /** 每行的格子矩形，用于逐行填充。 */
    readonly boardRowVolumes: BoardRowVolume[];

    readonly rowClues: BoardRowClue[];
    readonly columnClues: BoardNumber[];

    /** 锁定格的坐标。 */
    readonly locked: minecraft.Vector3[];
}

/** 一块矩形区域（含两端），用方块坐标表示。 */
export interface BoardVolume {
    readonly from: minecraft.Vector3;
    readonly to: minecraft.Vector3;
}

/** 面板里的一行格子，整行可以一次填充。 */
export interface BoardRowVolume extends BoardVolume {
    readonly row: number;
}

/** 面板上的一个线索方块。 */
export interface BoardNumber {
    readonly location: minecraft.Vector3;
    readonly value: picross.ClueItem;
}

/** 行线索方块，`row` 用于让它跟着所在行一起出现。 */
export interface BoardRowClue extends BoardNumber {
    readonly row: number;
}

/** 面板上的填涂模式。仅用于铅笔与橡皮。 */
export type PaintMode = "mark" | "erase";

/** 面板的完整快照（用于保存与加载面板）。 */
export interface BoardSnapshot {
    /** 数织核心的格子状态快照。 */
    readonly puzzle: picross.PicrossSnapshot;

    /** 快照保存时面板上所有锁定标记格（绿叉）的坐标键（格式 `"row,column"`）。 */
    readonly lockedKeys: readonly string[];

    /** 行线索方块的已解状态（与 `layout.rowClues` 一一对应）。 */
    readonly rowCluesSolved: readonly boolean[];

    /** 列线索方块的已解状态（与 `layout.columnClues` 一一对应）。 */
    readonly columnCluesSolved: readonly boolean[];
}

/** 面板允许的操作规则。 */
export interface BoardPolicy {
    /** 能否挖掉这一格（填涂）。 */
    canBreakCell(pos: picross.CellPos): boolean;

    /** 能否用格子方块复原这一格。 */
    canPlaceCell(pos: picross.CellPos): boolean;

    /** 能否标记/取消标记这一格。 */
    canMarkCell(pos: picross.CellPos): boolean;

    /** 能否标记指定行或列的线索。`type` 为行或列，`index` 是行号或列号。 */
    canMarkClue(type: "row" | "column", index: number): boolean;
}

/** 允许一切操作的面板规则。 */
const OpenBoardPolicy: BoardPolicy = {
    canBreakCell: () => true,
    canPlaceCell: () => true,
    canMarkCell: () => true,
    canMarkClue: () => true,
};

// #endregion
// #region 面板

/** 代表一个游戏面板。负责布局、方块改写与玩家交互，不含关卡流程。 */
export class Board {
    constructor(game: MinecraftPicrossGame, puzzle: picross.PicrossGame) {
        this.game = game;
        this.puzzle = puzzle;
        this.layout = Board.getLayout(game, puzzle);
        this.answer = puzzle.getUniqueAnswer();
        this.subscribeEvents();
    }

    /** 所属的游戏实例。 */
    readonly game: MinecraftPicrossGame;

    /** 本面板对应的数织实例。 */
    readonly puzzle: picross.PicrossGame;

    /** 面板的布局。 */
    readonly layout: BoardLayout;

    /** 面板是否可操作。播放动画时会临时关闭。 */
    operable = false;

    /** 面板允许的操作。 */
    policy: BoardPolicy = OpenBoardPolicy;

    /** 面板状态发生变化后的回调。 */
    onChanged?: () => void;

    /** 玩家挖错格子并被自动纠正时的回调，可返回本次罚时的分钟数用于提示玩家。 */
    onMistake?: () => number | void;

    /** 面板的唯一答案，用于自动纠正与自动标记。无解、多解或超出求解上限时为`undefined`。 */
    readonly answer: boolean[][] | undefined;

    /** 本局已保存的面板快照（随面板实例销毁自动失效）。 */
    savedSnapshot: BoardSnapshot | undefined;

    /** 每位玩家本轮按住期间已经处理过的方块。 */
    private readonly handledBlocks = new Map<string, Set<string>>();

    /** 每位玩家本轮按住期间锁定的填涂模式，只有「铅笔和橡皮」会用到。 */
    private readonly lockedPaintModes = new Map<string, PaintMode>();

    // #region - 面板布局

    static getLayout(game: MinecraftPicrossGame, puzzle: picross.PicrossGame): BoardLayout {
        const rowClues = puzzle.rowClues;
        const columnClues = puzzle.columnClues;
        const height = rowClues.length;
        const width = columnClues.length;
        if (height === 0 || width === 0) throw new Error("面板尺寸为 0，无法放置面板");

        // 空线索用 0 表示
        const rows = rowClues.map(clue => (clue.length === 0 ? [0] : clue));
        const columns = columnClues.map(clue => (clue.length === 0 ? [0] : clue));

        // 线索区大小取所有行列里最宽的那一条
        const clueColumns = Math.max(...rows.map(clue => clue.length));
        const clueRows = Math.max(...columns.map(clue => clue.length));

        const panelWidth = width + clueColumns;
        const panelHeight = height + clueRows;
        const center = game.themeManager.current.boardCenter;

        // 将面板放在正中间
        const boardX = center.x - Math.floor(panelWidth / 2) + clueColumns;
        const boardZ = center.z - Math.floor(panelHeight / 2) + clueRows;
        const cellY = center.y;
        const numberY = center.y + 1;

        const boardRowVolumes: BoardRowVolume[] = [];
        for (let row = 0; row < height; row++) {
            boardRowVolumes.push({
                row,
                from: { x: boardX, y: cellY, z: boardZ + row },
                to: { x: boardX + width - 1, y: cellY, z: boardZ + row },
            });
        }

        // 行线索：右对齐到面板左边
        const rowClueList: BoardRowClue[] = [];
        for (let row = 0; row < height; row++) {
            const clue = rows[row];
            if (clue === undefined) continue;
            for (let index = 0; index < clue.length; index++) {
                const value = clue[index];
                if (value === undefined) continue;
                rowClueList.push({
                    row,
                    value,
                    location: { x: boardX - (clue.length - index), y: numberY, z: boardZ + row },
                });
            }
        }

        // 列线索：下对齐到面板上边
        const columnClueList: BoardNumber[] = [];
        for (let column = 0; column < width; column++) {
            const clue = columns[column];
            if (clue === undefined) continue;
            for (let index = 0; index < clue.length; index++) {
                const value = clue[index];
                if (value === undefined) continue;
                columnClueList.push({
                    value,
                    location: { x: boardX + column, y: numberY, z: boardZ - (clue.length - index) },
                });
            }
        }

        // 锁定格直接由行列坐标换算
        const locked = puzzle.getLockedCells().map(position => ({
            x: position.column + boardX,
            y: cellY,
            z: position.row + boardZ,
        }));

        return {
            startLocation: { x: boardX, y: cellY, z: boardZ },
            cellCenter: { x: boardX + (width - 1) / 2, y: cellY, z: boardZ + (height - 1) / 2 },
            boardVolume: { from: { x: boardX, y: cellY, z: boardZ }, to: { x: boardX + width - 1, y: cellY, z: boardZ + height - 1 } },
            panelVolume: {
                from: { x: boardX - clueColumns, y: cellY, z: boardZ - clueRows },
                to: { x: boardX + width - 1, y: cellY, z: boardZ + height - 1 },
            },
            boardRowVolumes,
            rowClues: rowClueList,
            columnClues: columnClueList,
            locked,
        };
    }

    // #endregion
    // #region - 坐标换算

    /** 将面板坐标换算成世界坐标。 */
    toWorldLocation(pos: picross.CellPos): minecraft.Vector3 {
        const start = this.layout.startLocation;
        return { x: start.x + pos.column, y: start.y, z: start.z + pos.row };
    }

    /** 将世界坐标换算成面板坐标。坐标为负数时代表落在面板外。 */
    toPicrossLocation(location: minecraft.Vector3): picross.CellPos {
        const start = this.layout.startLocation;
        return { row: location.z - start.z, column: location.x - start.x };
    }

    /** 面板坐标是否落在面板范围内。 */
    contains(pos: picross.CellPos): boolean {
        return pos.row >= 0 && pos.row < this.puzzle.height && pos.column >= 0 && pos.column < this.puzzle.width;
    }

    /** 世界坐标是否落在面板格子上。 */
    isCellLocation(location: minecraft.Vector3): boolean {
        return location.y === this.layout.startLocation.y && this.contains(this.toPicrossLocation(location));
    }

    // #endregion
    // #region - 格子操作

    /** 挖掉格子方块。 */
    breakCell(location: minecraft.Vector3) {
        const pos = this.toPicrossLocation(location);
        if (!this.contains(pos)) return;
        this.puzzle.markFilled(pos.row, pos.column);
        if (!this.puzzle.isSolved()) this.tryAutoMark(pos.row, pos.column);
        this.onChanged?.();
    }

    /** 复原格子方块。 */
    placeCell(location: minecraft.Vector3) {
        const pos = this.toPicrossLocation(location);
        if (!this.contains(pos)) return;
        this.puzzle.markUnknown(pos.row, pos.column);
        if (!this.puzzle.isSolved()) this.tryAutoMark(pos.row, pos.column);
        this.onChanged?.();
    }

    /** 标记格子方块。 */
    markCell(block: minecraft.Block) {
        if (block.typeId !== common.CellBlockId) return;
        lib.BlockUtils.set({ id: common.CellMarkedBlockId, location: block.location });
        this.applyCellState(this.toPicrossLocation(block.location), picross.CellState.Blank);
    }

    /** 取消标记格子方块。 */
    unmarkCell(block: minecraft.Block) {
        if (block.typeId !== common.CellMarkedBlockId) return;
        lib.BlockUtils.set({ id: common.CellBlockId, location: block.location });
        this.applyCellState(this.toPicrossLocation(block.location), picross.CellState.Unknown);
    }

    /** 把状态写进数织实例，并通知外部。 */
    private applyCellState(pos: picross.CellPos, state: picross.CellState) {
        if (state === picross.CellState.Blank) this.puzzle.markBlank(pos.row, pos.column);
        else if (state === picross.CellState.Filled) this.puzzle.markFilled(pos.row, pos.column);
        else this.puzzle.markUnknown(pos.row, pos.column);
        this.onChanged?.();
    }

    // #endregion
    // #region - 线索操作

    /** 线索方块是否已被标记为已解。 */
    isClueSolved(block: minecraft.Block): boolean {
        // @ts-ignore 原版补全没有考虑附加包的自定义状态
        return block.permutation.getState("picross:solved") === true;
    }

    /** 设置线索方块的已解状态。 */
    setClueSolved(block: minecraft.Block, solved: boolean) {
        lib.BlockUtils.setState(block, { "picross:solved": solved });
    }

    /** 指定行的线索是否全部被标记为已解。 */
    isRowCluesMarked(row: number): boolean {
        const clues = this.layout.rowClues.filter(clue => clue.row === row);
        if (clues.length === 0) return false;
        return clues.every(clue => {
            const block = lib.BlockUtils.get(clue.location);
            return block !== undefined && this.isClueSolved(block);
        });
    }

    /** 指定列的线索是否全部被标记为已解。 */
    isColumnCluesMarked(column: number): boolean {
        const x = this.layout.startLocation.x + column;
        const clues = this.layout.columnClues.filter(clue => clue.location.x === x);
        if (clues.length === 0) return false;
        return clues.every(clue => {
            const block = lib.BlockUtils.get(clue.location);
            return block !== undefined && this.isClueSolved(block);
        });
    }

    // #endregion
    // #region - 自动标记

    /** 扫描整张面板，自动标记所有当前已满足线索的行和列（如开局的 0 线索行/列）。 */
    autoMarkAllSatisfied() {
        if (!this.game.settings.autoMark) return;

        let markedAny = false;
        for (let row = 0; row < this.puzzle.height; row++) {
            if (this.autoMarkLine("row", row)) markedAny = true;
        }
        for (let column = 0; column < this.puzzle.width; column++) {
            if (this.autoMarkLine("column", column)) markedAny = true;
        }

        if (markedAny) {
            lib.PlayerUtils.broadcast({ sound: "random.levelup", soundOptions: { pitch: 2.0 } });
        }
    }

    /** 检查刚发生变动的行与列，若满足线索则执行自动标记。 */
    private tryAutoMark(row: number, column: number) {
        if (!this.game.settings.autoMark) return;

        const rowMarked = this.autoMarkLine("row", row);
        const columnMarked = this.autoMarkLine("column", column);
        if (rowMarked || columnMarked) {
            lib.PlayerUtils.broadcast({ sound: "random.levelup", soundOptions: { pitch: 2.0 } });
        }
    }

    /** 尝试对指定行或列执行自动标记。仅当实际改动了格子或线索状态时通知玩家并返回 `true`。 */
    private autoMarkLine(type: "row" | "column", index: number): boolean {
        const satisfied = type === "row" ? this.puzzle.isRowSatisfied(index) : this.puzzle.isColumnSatisfied(index);
        if (!satisfied) return false;

        const useLocked = this.shouldLockAutoMarkLine(type, index);
        const targetBlockId = useLocked ? common.CellLockedBlockId : common.CellMarkedBlockId;
        let changed = false;

        // 1. 标记该行/列的所有线索方块为已解
        const clues =
            type === "row"
                ? this.layout.rowClues.filter(clue => clue.row === index)
                : this.layout.columnClues.filter(clue => clue.location.x === this.layout.startLocation.x + index);
        for (const clue of clues) {
            const block = lib.BlockUtils.get(clue.location);
            if (block === undefined || !block.hasTag(common.ClueTag)) continue;
            if (this.isClueSolved(block)) continue;
            this.setClueSolved(block, true);
            changed = true;
        }

        // 2. 将该行/列未挖开的格子方块改为标记格或锁定标记格
        const length = type === "row" ? this.puzzle.width : this.puzzle.height;
        for (let offset = 0; offset < length; offset++) {
            const pos: picross.CellPos = type === "row" ? { row: index, column: offset } : { row: offset, column: index };
            const location = this.toWorldLocation(pos);
            const block = lib.BlockUtils.get(location);
            if (block === undefined) continue;

            const shouldReplace = block.typeId === common.CellBlockId || (useLocked && block.typeId === common.CellMarkedBlockId);
            if (!shouldReplace) continue;

            lib.BlockUtils.set({ id: targetBlockId, location });
            this.puzzle.markBlank(pos.row, pos.column);
            changed = true;
        }

        if (!changed) return false;

        lib.PlayerUtils.broadcast({
            message: {
                translate: type === "row" ? "chat.autoMark.row" : "chat.autoMark.column",
                with: [String(index + 1)],
            },
        });
        return true;
    }

    /** 自动标记该行/列时是否应使用锁定标记格（绿叉）。
     * @remarks 必须同时满足：开启了自动纠正、关卡存在唯一解，且该行/列已挖开所有唯一解中的实心格（防止混合间隔线索提前锁死未挖格）。
     */
    private shouldLockAutoMarkLine(type: "row" | "column", index: number): boolean {
        if (!this.game.settings.autoCorrect || this.answer === undefined) return false;

        const length = type === "row" ? this.puzzle.width : this.puzzle.height;
        for (let offset = 0; offset < length; offset++) {
            const row = type === "row" ? index : offset;
            const column = type === "row" ? offset : index;
            if (this.answer[row]?.[column] === true && this.puzzle.getCellState(row, column) !== picross.CellState.Filled) {
                return false;
            }
        }
        return true;
    }

    // #endregion
    // #region - 正确性检查

    /** 检查当前面板中所有已挖开和已标记的格子是否均与唯一解一致。
     * 若全部正确，将场上所有普通标记格（蓝叉）替换为锁定标记格（绿叉）并返回 `true`；否则返回 `false`。
     */
    checkAndLockMarks(): boolean {
        if (this.answer === undefined) return false;

        for (let row = 0; row < this.puzzle.height; row++) {
            for (let column = 0; column < this.puzzle.width; column++) {
                const state = this.puzzle.getCellState(row, column);
                const shouldFill = this.answer[row]?.[column] === true;
                if (state === picross.CellState.Filled && !shouldFill) return false;
                if (state === picross.CellState.Blank && shouldFill) return false;
            }
        }

        // 全部正确：把场上所有蓝叉替换为绿叉
        for (let row = 0; row < this.puzzle.height; row++) {
            for (let column = 0; column < this.puzzle.width; column++) {
                const location = this.toWorldLocation({ row, column });
                const block = lib.BlockUtils.get(location);
                if (block?.typeId !== common.CellMarkedBlockId) continue;
                lib.BlockUtils.set({ id: common.CellLockedBlockId, location });
            }
        }

        return true;
    }

    // #endregion
    // #region - 面板快照

    /** 将当前面板状态保存到本面板的快照槽位并返回快照。 */
    saveSnapshot(): BoardSnapshot {
        this.savedSnapshot = this.createSnapshot();
        return this.savedSnapshot;
    }

    /** 从本面板已保存的快照槽位恢复面板状态。若尚未保存过快照则返回 `false`。 */
    loadSnapshot(): boolean {
        if (this.savedSnapshot === undefined) return false;
        this.restoreSnapshot(this.savedSnapshot);
        return true;
    }

    /** 导出当前面板的完整快照（含数织状态、绿叉位置与线索已解状态）。 */
    createSnapshot(): BoardSnapshot {
        const lockedKeys: string[] = [];
        for (let row = 0; row < this.puzzle.height; row++) {
            for (let column = 0; column < this.puzzle.width; column++) {
                const block = lib.BlockUtils.get(this.toWorldLocation({ row, column }));
                if (block?.typeId === common.CellLockedBlockId) lockedKeys.push(`${row},${column}`);
            }
        }

        const readClueSolved = (location: minecraft.Vector3): boolean => {
            const block = lib.BlockUtils.get(location);
            return block !== undefined && block.hasTag(common.ClueTag) && this.isClueSolved(block);
        };

        return {
            puzzle: this.puzzle.createSnapshot(),
            lockedKeys,
            rowCluesSolved: this.layout.rowClues.map(clue => readClueSolved(clue.location)),
            columnCluesSolved: this.layout.columnClues.map(clue => readClueSolved(clue.location)),
        };
    }

    /** 从快照恢复当前面板，同时保留场上所有已存在的锁定标记格（绿叉）。 */
    restoreSnapshot(snapshot: BoardSnapshot) {
        // 先记录当前面板上已有的所有绿叉，加载快照时必须保留它们
        const preservedLocked = new Set<string>();
        for (let row = 0; row < this.puzzle.height; row++) {
            for (let column = 0; column < this.puzzle.width; column++) {
                const block = lib.BlockUtils.get(this.toWorldLocation({ row, column }));
                if (block?.typeId === common.CellLockedBlockId) preservedLocked.add(`${row},${column}`);
            }
        }

        // 先恢复数织逻辑核心状态
        this.puzzle.restoreSnapshot(snapshot.puzzle);

        // 还原所有格子方块，同时保留已有绿叉与快照中的绿叉
        const snapshotLocked = new Set<string>(snapshot.lockedKeys);
        for (let row = 0; row < this.puzzle.height; row++) {
            for (let column = 0; column < this.puzzle.width; column++) {
                const key = `${row},${column}`;
                const location = this.toWorldLocation({ row, column });
                const currentBlock = lib.BlockUtils.get(location);

                let targetBlockId: string;
                if (preservedLocked.has(key) || snapshotLocked.has(key)) {
                    targetBlockId = common.CellLockedBlockId;
                    this.puzzle.markBlank(row, column);
                } else {
                    const state = this.puzzle.getCellState(row, column);
                    if (state === picross.CellState.Filled) targetBlockId = "minecraft:air";
                    else if (state === picross.CellState.Locked) targetBlockId = common.CellLockedBlockId;
                    else if (state === picross.CellState.Blank) targetBlockId = common.CellMarkedBlockId;
                    else targetBlockId = common.CellBlockId;
                }

                if (currentBlock?.typeId !== targetBlockId) {
                    lib.BlockUtils.set({ id: targetBlockId, location });
                }
            }
        }

        // 还原行/列线索方块的已解状态
        this.layout.rowClues.forEach((clue, index) => {
            const block = lib.BlockUtils.get(clue.location);
            if (block === undefined || !block.hasTag(common.ClueTag)) return;
            const solved = snapshot.rowCluesSolved[index] === true;
            if (this.isClueSolved(block) !== solved) this.setClueSolved(block, solved);
        });
        this.layout.columnClues.forEach((clue, index) => {
            const block = lib.BlockUtils.get(clue.location);
            if (block === undefined || !block.hasTag(common.ClueTag)) return;
            const solved = snapshot.columnCluesSolved[index] === true;
            if (this.isClueSolved(block) !== solved) this.setClueSolved(block, solved);
        });

        // 清空本轮交互缓存并通知外部（若还原后恰好已解可立刻触发通关）
        this.handledBlocks.clear();
        this.lockedPaintModes.clear();
        this.onChanged?.();
    }

    // #endregion
    // #region - 面板重置

    /** 把整个面板恢复到关卡的初始状态：格子方块全部复原，线索方块全部取消标记。
     * @remarks 锁定格会重新摆回去，玩家的交互缓存一并清空。
     */
    reset() {
        const { boardVolume, rowClues, columnClues, locked } = this.layout;

        // 格子区整片重铺，挖掉的、标记过的一并复原
        lib.BlockUtils.fill({ id: common.CellBlockId, from: boardVolume.from, to: boardVolume.to });
        for (const location of locked) lib.BlockUtils.set({ id: common.CellLockedBlockId, location });

        // 数织状态：锁定格不受影响
        for (let row = 0; row < this.puzzle.height; row++) {
            for (let column = 0; column < this.puzzle.width; column++) this.puzzle.markUnknown(row, column);
        }

        // 线索方块全部回到未解
        for (const { location } of [...rowClues, ...columnClues]) {
            const block = lib.BlockUtils.get(location);
            if (block === undefined || !block.hasTag(common.ClueTag)) continue;
            this.setClueSolved(block, false);
        }

        // 上一轮记下的方块与本轮锁定的模式都已经失效
        this.handledBlocks.clear();
        this.lockedPaintModes.clear();

        this.onChanged?.();
    }

    // #endregion
    // #region - 辅助网格

    /** 罗列辅助网格的所有方块。每块 5×5 的区域用一个结构方块罩住，不足 5 的部分单独用一个。 */
    private getGridTiles() {
        const { startLocation, boardVolume } = this.layout;
        const width = boardVolume.to.x - boardVolume.from.x + 1;
        const height = boardVolume.to.z - boardVolume.from.z + 1;
        // 结构方块沉到格子层下方两格，边框正好从格子层的底面罩到顶面，方块本体就藏在里面
        const y = startLocation.y - 2;

        const tiles: { structureId: string; location: minecraft.Vector3 }[] = [];
        for (let row = 0; row < height; row += 5) {
            const tileHeight = Math.min(5, height - row);
            for (let column = 0; column < width; column += 5) {
                const tileWidth = Math.min(5, width - column);
                tiles.push({
                    structureId: `picross:grid/${tileWidth}x${tileHeight}`,
                    location: { x: startLocation.x + column, y, z: startLocation.z + row },
                });
            }
        }
        return tiles;
    }

    /** 放置场景的辅助网格。 */
    setGrid() {
        for (const { structureId, location } of this.getGridTiles()) lib.StructureUtils.placeAsync(structureId, location);
    }

    /** 移除场景的辅助网格。 */
    removeGrid() {
        for (const { location } of this.getGridTiles()) {
            if (!lib.BlockUtils.match({ id: "minecraft:structure_block", location })) continue;
            lib.BlockUtils.set({ id: "minecraft:air", location });
        }
    }

    // #endregion
    // #region - 望远镜俯视镜头

    /** 当前正手持望远镜处于俯视镜头的玩家 ID。 */
    private readonly overviewPlayers = new Set<string>();

    /** 同步所有在线玩家的望远镜俯视状态（用于发完道具时检测玩家是否恰好停在望远镜槽位）。 */
    syncOverviewCameras() {
        if (!this.operable) return;
        for (const player of lib.PlayerUtils.getAll()) {
            if (!player.isValid) continue;
            const held = lib.ItemUtils.inventory.get(player)?.container.getItem(player.selectedSlotIndex);
            this.updateOverviewCamera(player, held?.typeId === common.BinocularsId);
        }
    }

    /** 清除所有通过望远镜进入俯视状态的玩家的镜头（用于关卡结束或退出时清理）。 */
    clearOverviewCameras() {
        if (this.overviewPlayers.size === 0) return;
        for (const player of lib.PlayerUtils.getAll()) {
            if (!player.isValid || !this.overviewPlayers.has(player.id)) continue;
            player.camera.clear();
        }
        this.overviewPlayers.clear();
    }

    /** 根据玩家是否手持望远镜，切换或还原俯视镜头。 */
    private updateOverviewCamera(player: minecraft.Player, active: boolean) {
        if (!player.isValid) return;
        if (active) {
            this.overviewPlayers.add(player.id);
            this.game.animationManager.setOverviewCamera(player, this.layout);
        } else if (this.overviewPlayers.delete(player.id)) {
            player.camera.clear();
        }
    }

    // #endregion
    // #region - 事件处理

    /** 监听玩家对面板的操作事件。 */
    private subscribeEvents() {
        // 玩家破坏方块检测
        // 只允许挖掉面板内的格子方块，不阻止开发者
        lib.gameSystem.subscribeEvent("playerBreakBlockTest", minecraft.world.beforeEvents.playerBreakBlock, event =>
            this.handleBreak(event),
        );

        // 玩家与方块交互检测
        lib.gameSystem.subscribeEvent("playerInteractWithBlockTest", minecraft.world.beforeEvents.playerInteractWithBlock, event =>
            this.handleInteract(event),
        );

        // 玩家切换快捷栏检测（手持望远镜时俯视全局，切走时还原镜头）
        lib.gameSystem.subscribeEvent(
            "playerHotbarSlotChangeTest",
            minecraft.world.afterEvents.playerHotbarSelectedSlotChange,
            event => {
                if (!this.operable) return;
                this.updateOverviewCamera(event.player, event.itemStack?.typeId === common.BinocularsId);
            },
        );
    }

    /** 处理玩家破坏方块。只有面板内、且规则允许的格子方块可以被挖掉。 */
    private handleBreak(event: minecraft.PlayerBreakBlockBeforeEvent) {
        const { block, player } = event;
        event.cancel = !player.hasTag(common.AllowBreakBlock);

        // #34 对玩家尝试破坏辅助网格的结构方块的修复：
        // 这是一个由两个 Minecraft 基岩版的 bug 组成的热血沸腾的组合技，ojng 你真无敌了
        // 1. 因为有服务端与客户端不同步的 bug，所以玩家在挖开地板时可能会看到地板“被挖开”，但实际上并没有
        // 2. 这时，玩家可以试图通过那个“被挖开”的地板挖到结构方块，但 ojng 没有考虑带有 NBT 的方块在方块破坏前事件的表现，
        //    所以被挖掉的结构方块会直接回退到默认值
        // 如果不做这个修复，具体表现就是结构方块的边框将高出面板一格
        // 所以，这里在检查到玩家破坏了结构方块之后需要在前事件结束后复原回去
        if (block.typeId === "minecraft:structure_block") {
            const blockLocation = block.location;
            const tile = this.getGridTiles().find(
                tile =>
                    tile.location.x === blockLocation.x && tile.location.y === blockLocation.y && tile.location.z === blockLocation.z,
            );
            if (tile !== undefined) {
                event.cancel = true;
                const { structureId, location } = tile;
                minecraft.system.run(() => lib.StructureUtils.placeAsync(structureId, location));
                return;
            }
        }

        if (!this.operable) return;

        // 望远镜俯视状态下禁止挖掘格子方块，防止误挖脚下方块
        if (this.overviewPlayers.has(player.id) || event.itemStack?.typeId === common.BinocularsId) return;

        // 只有格子方块能挖，标记格与锁定格都不行
        if (!block.hasTag(common.CellBlockId)) return;
        const pos = this.toPicrossLocation(block.location);
        if (!this.contains(pos)) return;
        if (!this.policy.canBreakCell(pos)) return;

        const location = block.location;
        event.cancel = false;

        // 开启了自动纠正且挖错了：把这一格替换为锁定标记的格子方块，并提示玩家
        if (this.game.settings.autoCorrect && this.isWrongCell(pos)) {
            minecraft.system.run(() => {
                lib.BlockUtils.set({ id: common.CellLockedBlockId, location });
                this.applyCellState(pos, picross.CellState.Blank);
                const penaltyMinutes = this.onMistake?.();
                lib.PlayerUtils.notify(player, {
                    message:
                        penaltyMinutes !== undefined && penaltyMinutes > 0
                            ? { translate: "chat.warning.wrongDigPenalty", with: [String(penaltyMinutes)] }
                            : { translate: "subtitle.warning.wrongDig" },
                    sound: "mob.villager.no",
                });
            });
            return;
        }

        minecraft.system.run(() => this.breakCell(location));
    }

    /** 处理玩家与方块的交互。 */
    private handleInteract(event: minecraft.PlayerInteractWithBlockBeforeEvent) {
        const { player, itemStack: item, isFirstEvent, block } = event;

        // 默认拦掉一切交互，只给开发者放行
        event.cancel = !player.hasTag(common.AllowInteract);
        if (!this.operable) return;

        // 新一轮交互开始，清掉上一轮记下的方块与本轮锁定的模式
        if (isFirstEvent) {
            this.handledBlocks.delete(player.id);
            this.lockedPaintModes.delete(player.id);
        }

        // --- 1. 用格子方块复原挖错的格子 ---
        if (item?.typeId === common.CellBlockId) {
            const placeLocation = lib.BlockUtils.getPlaceLocation(event);
            const pos = this.toPicrossLocation(placeLocation);
            if (this.isCellLocation(placeLocation) && this.policy.canPlaceCell(pos)) {
                event.cancel = false;
                minecraft.system.run(() => this.placeCell(placeLocation));
                return;
            }
        }

        // --- 2. 用道具标记格子方块与线索方块 ---
        const paintMode = this.resolvePaintMode(player, block, item?.typeId);
        if (paintMode === undefined) return; // 空手与其它物品都不能标记

        // 线索方块：mark 只负责标为已解，erase 只负责标回未解
        if (block.hasTag(common.ClueTag)) {
            const pos = this.toPicrossLocation(block.location);
            if (!this.canMarkClueBlock(pos)) return;

            const solved = paintMode === "mark";
            if (this.isClueSolved(block) === solved) return; // 已经是这个状态，不重复处理
            this.paint(player, block, paintMode, () => this.setClueSolved(block, solved));
            return;
        }

        // 格子方块：mark 把格子方块标成标记的格子方块，erase 把标记的格子方块还原成格子方块
        const pos = this.toPicrossLocation(block.location);
        if (!this.contains(pos) || !this.policy.canMarkCell(pos)) return;
        if (paintMode === "mark" && block.typeId === common.CellBlockId) {
            this.paint(player, block, paintMode, () => this.markCell(block));
        } else if (paintMode === "erase" && block.typeId === common.CellMarkedBlockId) {
            this.paint(player, block, paintMode, () => this.unmarkCell(block));
        }
    }

    /** 判断这一格是否是挖错的格子。 */
    private isWrongCell(pos: picross.CellPos): boolean {
        return this.answer?.[pos.row]?.[pos.column] === false;
    }

    /** 线索方块是否允许被标记。 */
    private canMarkClueBlock(pos: picross.CellPos): boolean {
        if (pos.row >= 0 && pos.row < this.puzzle.height && pos.column < 0) return this.policy.canMarkClue("row", pos.row);
        if (pos.column >= 0 && pos.column < this.puzzle.width && pos.row < 0) return this.policy.canMarkClue("column", pos.column);
        return false;
    }

    /** 尝试处理正被交互的方块。
     * @returns 返回该方块在本轮交互中是否已被交互过。
     */
    private tryHandle(player: minecraft.Player, location: minecraft.Vector3): boolean {
        let handled = this.handledBlocks.get(player.id);
        if (!handled) {
            handled = new Set<string>();
            this.handledBlocks.set(player.id, handled);
        }
        const key = lib.Vector3Utils.toString(location);
        if (handled.has(key)) return true;
        handled.add(key);
        return false;
    }

    /** 解析铅笔、橡皮、铅笔和橡皮在本次交互中使用的填涂模式。
     * @returns 当交互的方块既不是格子方块、标记的格子方块，也不是线索方块时、或不为铅笔、橡皮、铅笔与橡皮中的任意一个时返回 `undefined`（不锁定）。
     */
    private resolvePaintMode(player: minecraft.Player, block: minecraft.Block, tool: string | undefined): PaintMode | undefined {
        // 当使用对应工具时，使用对应模式
        if (tool === common.PencilId) return "mark";
        if (tool === common.EraserId) return "erase";
        if (tool !== common.PencilAndEraserId) return undefined; // 空手与其它物品都不能标记

        // 如果已经确定过填涂模式，则直接使用之
        const locked = this.lockedPaintModes.get(player.id);
        if (locked) return locked;

        // 否则，由初始交互的方块的当前状态确定这一笔是标记还是取消，并同步到 lockedPaintModes 中
        let mode: PaintMode | undefined;
        if (block.typeId === common.CellBlockId) mode = "mark";
        else if (block.typeId === common.CellMarkedBlockId) mode = "erase";
        else if (block.hasTag(common.ClueTag)) mode = this.isClueSolved(block) ? "erase" : "mark";
        if (mode) this.lockedPaintModes.set(player.id, mode);
        return mode;
    }

    /** 记录这次标记、播放视听反馈，并在下一刻真正改动方块。
     * @remarks 同一轮按住期间扫过的方块只会被处理一次。
     */
    private paint(player: minecraft.Player, block: minecraft.Block, mode: PaintMode, apply: () => void) {
        if (this.tryHandle(player, block.location)) return;

        const sound =
            mode === "mark" ? { sound: "block.cartography_table.use" } : { sound: "item.bone_meal.use", soundOptions: { pitch: 1.5 } };

        minecraft.system.run(() => {
            player.playAnimation("animation.picross.tool_swing_right", { blendOutTime: 0.1 });
            lib.PlayerUtils.broadcast({ ...sound, location: block.location });
            apply();
        });
    }
}
