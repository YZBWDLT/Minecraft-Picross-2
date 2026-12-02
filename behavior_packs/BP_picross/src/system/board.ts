// *-*-*-*-*-*-* 关卡面板 *-*-*-*-*-*-*
// 面板的几何定义、布局计算与面板操作。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as constants from "../constants";
import * as picross from "./picross";
import { getCurrentTheme } from "../registry/theme";
import { settings } from "./settings";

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

/** 面板上的一个数字方块。 */
export interface BoardNumber {
    readonly location: minecraft.Vector3;
    readonly value: number;
}

/** 行线索方块，`row` 用于让它跟着所在行一起出现。 */
export interface BoardRowClue extends BoardNumber {
    readonly row: number;
}

/** 获取一局数织游戏所对应的面板布局。 */
export function getLayout(game: picross.PicrossGame): BoardLayout {
    const rowClues = game.rowClues;
    const columnClues = game.columnClues;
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
    const center = getCurrentTheme(settings).boardCenter;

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
    const locked = game.getLockedCells().map(position => ({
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

/** 面板上的填涂模式。仅用于铅笔与橡皮。 */
export type PaintMode = "mark" | "erase";

/** 一次标记操作的视听反馈。 */
export interface PaintFeedback {
    /** 播放的音效。 */
    readonly sound: string;

    /** 播放音效的可选项。 */
    readonly soundOptions?: minecraft.PlayerSoundOptions;

    /** 是否播放挥笔动作。 */
    readonly animation?: boolean;
}

/** 格子方块的标记反馈，会播放挥笔动作。 */
const CellFeedback: Record<PaintMode, PaintFeedback> = {
    mark: { animation: true, sound: "block.cartography_table.use" },
    erase: { animation: true, sound: "item.bone_meal.use", soundOptions: { pitch: 1.5 } },
};

/** 线索方块与箭头方块的标记反馈。 */
const ClueFeedback: Record<PaintMode, PaintFeedback> = {
    mark: { sound: "block.cartography_table.use" },
    erase: { sound: "item.bone_meal.use", soundOptions: { pitch: 1.5 } },
};

/** 面板允许的操作。教程关卡等需要限制操作的场合可以实现它。 */
export interface BoardPolicy {
    /** 能否挖掉这一格（填涂）。 */
    canBreakCell(pos: picross.CellPos): boolean;

    /** 能否用格子方块复原这一格。 */
    canPlaceCell(pos: picross.CellPos): boolean;

    /** 能否标记/取消标记这一格。 */
    canMarkCell(pos: picross.CellPos): boolean;

    /** 能否标记指定行或列的线索。`kind` 为行或列，`index` 是行号或列号。 */
    canMarkClue(kind: "row" | "column", index: number): boolean;

    /** 能否标记不属于任何行列的线索方块，例如玩家自己摆的箭头方块。 */
    canMarkFreeClue(pos: picross.CellPos): boolean;
}

/** 允许一切操作的面板规则。 */
const OpenBoardPolicy: BoardPolicy = {
    canBreakCell: () => true,
    canPlaceCell: () => true,
    canMarkCell: () => true,
    canMarkClue: () => true,
    canMarkFreeClue: () => true,
};

/** 代表一个游戏面板。负责布局、方块改写与玩家交互，不含关卡流程。 */
export class Board {
    constructor(readonly game: picross.PicrossGame) {
        this.layout = getLayout(game);
    }

    /** 面板的布局。 */
    readonly layout: BoardLayout;

    /** 面板是否可操作。播放动画时会临时关闭。 */
    operable = false;

    /** 面板允许的操作。 */
    policy: BoardPolicy = OpenBoardPolicy;

    /** 面板状态发生变化后的回调。 */
    onChanged?: () => void;

    /** 每位玩家本轮按住期间已经处理过的方块。 */
    private readonly handledBlocks = new Map<string, Set<string>>();

    /** 每位玩家本轮按住期间锁定的填涂模式，只有「铅笔和橡皮」会用到。 */
    private readonly lockedPaintModes = new Map<string, PaintMode>();

    // ===== 坐标换算 =====

    /** 将面板坐标换算成世界坐标。 */
    toLocation(pos: picross.CellPos): minecraft.Vector3 {
        const start = this.layout.startLocation;
        return { x: start.x + pos.column, y: start.y, z: start.z + pos.row };
    }

    /** 将世界坐标换算成面板坐标。坐标为负数时代表落在棋盘外。 */
    toCellPos(location: minecraft.Vector3): picross.CellPos {
        const start = this.layout.startLocation;
        return { row: location.z - start.z, column: location.x - start.x };
    }

    /** 面板坐标是否落在棋盘范围内。 */
    contains(pos: picross.CellPos): boolean {
        return pos.row >= 0 && pos.row < this.game.height && pos.column >= 0 && pos.column < this.game.width;
    }

    /** 世界坐标是否落在棋盘格子上。 */
    isCellLocation(location: minecraft.Vector3): boolean {
        return location.y === this.layout.startLocation.y && this.contains(this.toCellPos(location));
    }

    // ===== 格子操作 =====

    /** 挖掉一格。方块已被原版移除，这里只同步状态。 */
    breakCell(location: minecraft.Vector3) {
        const pos = this.toCellPos(location);
        if (!this.contains(pos)) return;
        this.applyCellState(pos, picross.CellState.Filled);
    }

    /** 复原一格。方块已被原版放置，这里只同步状态。 */
    placeCell(location: minecraft.Vector3) {
        const pos = this.toCellPos(location);
        if (!this.contains(pos)) return;
        this.applyCellState(pos, picross.CellState.Unknown);
    }

    /** 标记一格为空。 */
    markCell(block: minecraft.Block) {
        if (block.typeId !== constants.CellBlockId) return;
        lib.BlockUtils.set({ id: constants.CellMarkedBlockId, location: block.location });
        this.applyCellState(this.toCellPos(block.location), picross.CellState.Blank);
    }

    /** 取消一格的标记。 */
    unmarkCell(block: minecraft.Block) {
        if (block.typeId !== constants.CellMarkedBlockId) return;
        lib.BlockUtils.set({ id: constants.CellBlockId, location: block.location });
        this.applyCellState(this.toCellPos(block.location), picross.CellState.Unknown);
    }

    /** 把状态写进数织实例，并通知外部。 */
    private applyCellState(pos: picross.CellPos, state: picross.CellState) {
        if (state === picross.CellState.Blank) this.game.markBlank(pos.row, pos.column);
        else if (state === picross.CellState.Filled) this.game.markFilled(pos.row, pos.column);
        else this.game.markUnknown(pos.row, pos.column);
        this.onChanged?.();
    }

    // ===== 线索操作 =====

    /** 线索方块、箭头方块是否已被标记为已解。 */
    isClueSolved(block: minecraft.Block): boolean {
        // @ts-ignore 原版补全没有考虑附加包的自定义状态
        return block.permutation.getState("picross:solved") === true;
    }

    /** 设置线索方块、箭头方块的已解状态。 */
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

    // ===== 面板重置 =====

    /** 把整个面板恢复到关卡的初始状态：格子方块全部复原，线索方块全部取消标记。
     * @remarks 锁定格会重新摆回去，玩家的交互缓存一并清空。
     */
    reset() {
        const { boardVolume, rowClues, columnClues, locked } = this.layout;

        // 格子区整片重铺，挖掉的、标记过的一并复原
        lib.BlockUtils.fill({ id: constants.CellBlockId, from: boardVolume.from, to: boardVolume.to });
        for (const location of locked) lib.BlockUtils.set({ id: constants.CellLockedBlockId, location });

        // 数织状态：锁定格不受影响
        for (let row = 0; row < this.game.height; row++) {
            for (let column = 0; column < this.game.width; column++) this.game.markUnknown(row, column);
        }

        // 线索方块全部回到未解
        for (const { location } of [...rowClues, ...columnClues]) {
            const block = lib.BlockUtils.get(location);
            if (block === undefined || !constants.ClueTags.some(tag => block.hasTag(tag))) continue;
            this.setClueSolved(block, false);
        }

        // 上一轮记下的方块与本轮锁定的模式都已经失效
        this.handledBlocks.clear();
        this.lockedPaintModes.clear();

        this.onChanged?.();
    }

    // ===== 辅助网格 =====

    /** 罗列辅助网格的所有方块。每块 5×5 的区域用一个结构方块罩住，不足 5 的部分单独用一个。 */
    private getGridTiles() {
        const { startLocation, boardVolume } = this.layout;
        const width = boardVolume.to.x - boardVolume.from.x + 1;
        const height = boardVolume.to.z - boardVolume.from.z + 1;
        // 结构方块沉到格子层下方两格，边框正好从格子层的底面罩到顶面，方块本体就藏在里面
        const y = getCurrentTheme(settings).boardCenter.y - 2;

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

    // ===== 事件处理 =====

    /** 处理玩家破坏方块。只有棋盘内、且规则允许的格子方块可以被挖掉。 */
    handleBreak(event: minecraft.PlayerBreakBlockBeforeEvent) {
        const { block, player } = event;
        event.cancel = !player.hasTag(constants.AllowBreakBlock);
        if (!this.operable) return;

        // 只有格子方块能挖，标记格与锁定格都不行
        if (!block.hasTag(constants.CellBlockId)) return;
        const pos = this.toCellPos(block.location);
        if (!this.contains(pos)) return;
        if (!this.policy.canBreakCell(pos)) return;

        event.cancel = false;
        minecraft.system.run(() => this.breakCell(block.location));
    }

    /** 处理玩家与方块的交互。
     * @remarks 默认拦下玩家的一切交互，只有「用格子方块复原」这一支会放行给原版处理。
     */
    handleInteract(event: minecraft.PlayerInteractWithBlockBeforeEvent) {
        const { player, itemStack: item, isFirstEvent, block } = event;

        // 默认拦掉一切交互，只给开发者放行
        event.cancel = !player.hasTag(constants.AllowInteract);
        if (!this.operable) return;

        // 新一轮交互开始，清掉上一轮记下的方块与本轮锁定的模式
        if (isFirstEvent) {
            this.handledBlocks.delete(player.id);
            this.lockedPaintModes.delete(player.id);
        }

        // --- 1. 用格子方块复原挖错的格子 ---
        if (item?.typeId === constants.CellBlockId) {
            const placeLocation = lib.BlockUtils.getPlaceLocation(event);
            const pos = this.toCellPos(placeLocation);
            if (this.isCellLocation(placeLocation) && this.policy.canPlaceCell(pos) && !this.tryHandle(player, placeLocation)) {
                event.cancel = false;
                minecraft.system.run(() => this.placeCell(placeLocation));
                return;
            }
        }

        // --- 2. 用道具标记格子方块、线索方块与箭头方块 ---
        const paintMode = this.resolvePaintMode(player, block, item?.typeId);
        if (paintMode === undefined) return; // 空手与其它物品都不能标记

        // 线索方块与箭头方块：mark 只负责标为已解，erase 只负责标回未解
        if (constants.ClueTags.some(clueTag => block.hasTag(clueTag))) {
            const pos = this.toCellPos(block.location);
            if (!this.canMarkClueBlock(pos)) return;

            const solved = paintMode === "mark";
            if (this.isClueSolved(block) === solved) return; // 已经是这个状态，不重复处理
            this.paint(player, block, ClueFeedback[paintMode], () => this.setClueSolved(block, solved));
            return;
        }

        // 格子方块：mark 把格子方块标成标记的格子方块，erase 把标记的格子方块还原成格子方块
        const pos = this.toCellPos(block.location);
        if (!this.contains(pos) || !this.policy.canMarkCell(pos)) return;
        if (paintMode === "mark" && block.typeId === constants.CellBlockId) {
            this.paint(player, block, CellFeedback.mark, () => this.markCell(block));
        } else if (paintMode === "erase" && block.typeId === constants.CellMarkedBlockId) {
            this.paint(player, block, CellFeedback.erase, () => this.unmarkCell(block));
        }
    }

    /** 线索方块是否允许被标记。行线索在棋盘左侧，列线索在棋盘上方，其余位置（玩家自己摆的箭头）单算。 */
    private canMarkClueBlock(pos: picross.CellPos): boolean {
        if (pos.row >= 0 && pos.row < this.game.height && pos.column < 0) return this.policy.canMarkClue("row", pos.row);
        if (pos.column >= 0 && pos.column < this.game.width && pos.row < 0) return this.policy.canMarkClue("column", pos.column);
        return this.policy.canMarkFreeClue(pos);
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
     * @returns 当交互的方块既不是格子方块、标记的格子方块，也不是线索方块/箭头方块时、或不为铅笔、橡皮、铅笔与橡皮中的任意一个时返回 `undefined`（不锁定）。
     */
    private resolvePaintMode(player: minecraft.Player, block: minecraft.Block, tool: string | undefined): PaintMode | undefined {
        // 当使用对应工具时，使用对应模式
        if (tool === constants.PencilId) return "mark";
        if (tool === constants.EraserId) return "erase";
        if (tool !== constants.PencilAndEraserId) return undefined; // 空手与其它物品都不能标记

        // 如果已经确定过填涂模式，则直接使用之
        const locked = this.lockedPaintModes.get(player.id);
        if (locked) return locked;

        // 否则，由初始交互的方块的当前状态确定这一笔是标记还是取消，并同步到 lockedPaintModes 中
        let mode: PaintMode | undefined;
        if (block.typeId === constants.CellBlockId) mode = "mark";
        else if (block.typeId === constants.CellMarkedBlockId) mode = "erase";
        else if (constants.ClueTags.some(tag => block.hasTag(tag))) mode = this.isClueSolved(block) ? "erase" : "mark";
        if (mode) this.lockedPaintModes.set(player.id, mode);
        return mode;
    }

    /** 记录这次标记、播放视听反馈，并在下一刻真正改动方块。
     * @remarks 同一轮按住期间扫过的方块只会被处理一次。
     */
    private paint(player: minecraft.Player, block: minecraft.Block, feedback: PaintFeedback, apply: () => void) {
        if (this.tryHandle(player, block.location)) return;

        minecraft.system.run(() => {
            if (feedback.animation) player.playAnimation("animation.picross.tool_swing_right", { blendOutTime: 0.1 });
            lib.PlayerUtils.broadcast({ sound: feedback.sound, soundOptions: feedback.soundOptions, location: block.location });
            apply();
        });
    }
}
