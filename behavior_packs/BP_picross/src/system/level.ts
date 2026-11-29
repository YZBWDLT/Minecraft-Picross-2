// *-*-*-*-*-*-* 关卡 *-*-*-*-*-*-*
// 包括主菜单界面、选关界面和游戏关卡本身的定义，
// 前两者将作为广义上的“关卡”。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as constants from "../constants";
import { type LevelData, levels } from "../registry/levels";
import { getCurrentTheme } from "../registry/theme";
import { settings } from "./settings";
import * as picross from "./picross";

// ========== 关卡定义 ==========

/** 代表一个菜单关卡。 */
export class Menu {
    constructor() {
        this.start(constants.MenuPage.ChooseLevel);
        this.runtime();
    }

    /** 当前所处的页面。 */
    page: constants.MenuPage = constants.MenuPage.MainMenu;

    /** 当前页面所开启的章节。 */
    chapter: number = 1;

    /** 该选关页面所对应的模式。 */
    mode: constants.Mode = constants.Mode.Main;

    /** 当前正在运行的关卡。若当前不存在正在运行的关卡，返回`undefined`。 */
    level: Level | undefined;

    /** 启动主菜单。 */
    start(page: constants.MenuPage, mode: constants.Mode = constants.Mode.Main, chapter: number = 1) {
        // 设置当前未开启任何关卡
        this.level = void 0;

        // 设置菜单状态
        this.page = page;
        this.mode = mode;
        this.chapter = chapter;

        // 播放音乐并移除玩家的物品
        lib.PlayerUtils.getAll().forEach(player => this.initPlayer(player));

        // 放置关卡编号（临时）
        lib.BlockUtils.set({
            id: "picross:clue_block_1",
            location: { x: -4, y: -40, z: -2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_2",
            location: { x: -2, y: -40, z: -2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_3",
            location: { x: 0, y: -40, z: -2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_4",
            location: { x: 2, y: -40, z: -2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_5",
            location: { x: 4, y: -40, z: -2 },
            states: { "minecraft:cardinal_direction": "north" },
        });

        lib.BlockUtils.set({
            id: "picross:clue_block_6",
            location: { x: -4, y: -40, z: 0 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_7",
            location: { x: -2, y: -40, z: 0 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_8",
            location: { x: 0, y: -40, z: 0 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_9",
            location: { x: 2, y: -40, z: 0 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_10",
            location: { x: 4, y: -40, z: 0 },
            states: { "minecraft:cardinal_direction": "north" },
        });

        lib.BlockUtils.set({
            id: "picross:clue_block_11",
            location: { x: -4, y: -40, z: 2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_12",
            location: { x: -2, y: -40, z: 2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_13",
            location: { x: 0, y: -40, z: 2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_14",
            location: { x: 2, y: -40, z: 2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
        lib.BlockUtils.set({
            id: "picross:clue_block_15",
            location: { x: 4, y: -40, z: 2 },
            states: { "minecraft:cardinal_direction": "north" },
        });
    }

    /** 开始关卡。 */
    startLevel(level: number) {
        const levelData = levels[this.mode][this.chapter]?.[level - 1];
        if (!levelData)
            return minecraft.world.sendMessage(`§c不合法的关卡。请确认关卡 ${this.mode}: ${this.chapter}-${level} 是否存在`);
        this.level = new Level(this, levelData);
        lib.PlayerUtils.getAll().forEach(player => player.stopMusic());
    }

    /** 当主菜单初始化或玩家重新进入时，初始化玩家。 */
    initPlayer(player: minecraft.Player) {
        player.playMusic("select_common_level", { loop: true, fade: 1 });
        lib.ItemUtils.removeItem(player);
    }

    /** 主菜单的运行时执行的时间线和事件。 */
    runtime() {
        // ===== 终止所有时间线和事件 =====
        lib.gameSystem.unsubscribeAllTimelines();
        lib.gameSystem.unsubscribeAllEvents();

        // ===== 玩家破坏方块检测 =====
        // 阻止玩家破坏一切方块，不阻止开发者
        lib.gameSystem.subscribeEvent("playerBreakBlockTest", minecraft.world.beforeEvents.playerBreakBlock, event => {
            event.cancel = !event.player.hasTag(constants.AllowBreakBlock);
        });

        // ===== 玩家破坏方块检测 =====
        // 阻止玩家的一切交互，不阻止开发者
        lib.gameSystem.subscribeEvent("playerInteractWithBlockTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => {
            event.cancel = !event.player.hasTag(constants.AllowInteract);

            if (!event.isFirstEvent) return;

            // 如果玩家和关卡编号交互，则尝试启动关卡（临时）
            if (event.block.typeId === "picross:clue_block_1") minecraft.system.run(() => this.startLevel(1));
            else if (event.block.typeId === "picross:clue_block_2") minecraft.system.run(() => this.startLevel(2));
            else if (event.block.typeId === "picross:clue_block_3") minecraft.system.run(() => this.startLevel(3));
            else if (event.block.typeId === "picross:clue_block_4") minecraft.system.run(() => this.startLevel(4));
            else if (event.block.typeId === "picross:clue_block_5") minecraft.system.run(() => this.startLevel(5));
            else if (event.block.typeId === "picross:clue_block_6") minecraft.system.run(() => this.startLevel(6));
            else if (event.block.typeId === "picross:clue_block_7") minecraft.system.run(() => this.startLevel(7));
            else if (event.block.typeId === "picross:clue_block_8") minecraft.system.run(() => this.startLevel(8));
            else if (event.block.typeId === "picross:clue_block_9") minecraft.system.run(() => this.startLevel(9));
            else if (event.block.typeId === "picross:clue_block_10") minecraft.system.run(() => this.startLevel(10));
            else if (event.block.typeId === "picross:clue_block_11") minecraft.system.run(() => this.startLevel(11));
            else if (event.block.typeId === "picross:clue_block_12") minecraft.system.run(() => this.startLevel(12));
            else if (event.block.typeId === "picross:clue_block_13") minecraft.system.run(() => this.startLevel(13));
            else if (event.block.typeId === "picross:clue_block_14") minecraft.system.run(() => this.startLevel(14));
            else if (event.block.typeId === "picross:clue_block_15") minecraft.system.run(() => this.startLevel(15));
        });

        // ===== 有新玩家加入时 =====
        // 播放音乐
        lib.gameSystem.subscribeEvent("playerJoinGame", minecraft.world.afterEvents.playerSpawn, event => {
            const { initialSpawn, player } = event;
            if (!initialSpawn) return;
            this.initPlayer(player);
        });
    }
}

/** 代表一个普通关卡。 */
export class Level {
    constructor(menu: Menu, data: LevelData) {
        this.menu = menu;
        this.game = new picross.PicrossGame(data, data);
        this.boardLayout = getLayout(this.game);
        this.runtime();
        this.start();
    }

    /** 该关卡对应的选关界面。 */
    readonly menu: Menu;

    /** 代表本关使用的数织实例。 */
    readonly game: picross.PicrossGame;

    /** 通关后展示的图案结构 ID。 */
    readonly figureStructureId: string | undefined;

    /** 关卡的运行时执行的时间线和事件。 */
    runtime() {
        // 终止所有时间线和事件
        lib.gameSystem.unsubscribeAllTimelines();
        lib.gameSystem.unsubscribeAllEvents();

        // ===== 玩家破坏方块检测 =====
        // 阻止玩家破坏除了格子方块之外的一切方块，不阻止开发者
        lib.gameSystem.subscribeEvent("playerBreakBlockTest", minecraft.world.beforeEvents.playerBreakBlock, event => {
            const { block, player } = event;
            event.cancel = !player.hasTag(constants.AllowBreakBlock);
            if (!this.boardOperable) return; // 在播放动画时也禁止，防止玩家在播放动画时和面板交互
            if (block.hasTag(constants.CellBlockId)) {
                event.cancel = false;
                minecraft.system.run(() => this.breakCellBlock(block.location));
            }
        });

        // ===== 玩家使用物品检测 =====
        // 当玩家使用了退出物品后，离开关卡
        lib.gameSystem.subscribeEvent("playerUseItemTest", minecraft.world.afterEvents.itemUse, event => {
            const { itemStack } = event;
            if (itemStack.typeId === constants.QuitLevelId) this.exit();
        });

        // ===== 玩家与方块交互检测 =====
        // 阻止玩家进行一切非以下类型的交互：
        // 1. 在允许的高度下使用格子方块的交互
        //    玩家可以放置格子方块以复原挖错的格子方块。
        // 2. 与格子方块、标记的格子方块的方块交互，以及和线索方块的交互
        //    玩家可以使用铅笔、橡皮、铅笔与橡皮与格子方块进行交互，以标记/取消标记格子方块。可以直接和线索方块、箭头方块交互。
        //    当玩家使用铅笔与橡皮和格子方块交互时，因为需要在扫过时快速标记（不然一个一个点手感很差），所以这里必须记录玩家在本轮已处理过的方块和本轮使用的模式。
        // 3. 开发者的交互

        /** 工具在本次交互时使用的填涂模式。仅用于铅笔与橡皮。 */
        type PaintMode = "mark" | "erase";

        /** 每位玩家本轮按住期间已经处理过的方块。 */
        const handledBlocks = new Map<string, Set<string>>();

        /** 每位玩家本轮按住期间锁定的工具模式，只有「铅笔和橡皮」会用到。 */
        const lockedPaintModes = new Map<string, PaintMode>();

        /** 尝试处理正被交互的格子方块/标记的格子方块。
         * @returns 返回格子方块/标记的格子方块在本轮交互中是否已被交互过。
         */
        const tryHandle = (player: minecraft.Player, location: minecraft.Vector3): boolean => {
            let handled = handledBlocks.get(player.id);
            if (!handled) {
                handled = new Set<string>();
                handledBlocks.set(player.id, handled);
            }
            const key = lib.Vector3Utils.toString(location);
            if (handled.has(key)) return true;
            handled.add(key);
            return false;
        };

        /** 解析铅笔、橡皮、铅笔和橡皮在本次交互中使用的填涂模式。
         * @returns 当初始填涂的方块不是格子方块/标记的格子方块时、或不为铅笔、橡皮、铅笔与橡皮中的任意一个时返回 `undefined`（不锁定）。
         */
        const resolvePaintMode = (
            player: minecraft.Player,
            block: minecraft.Block,
            tool: string | undefined,
        ): PaintMode | undefined => {
            // 当使用对应工具时，使用对应模式
            if (tool === constants.PencilId) return "mark";
            if (tool === constants.EraserId) return "erase";
            if (tool !== constants.PencilAndEraserId) return undefined;

            // 如果已经确定过填涂模式，则直接使用之
            const locked = lockedPaintModes.get(player.id);
            if (locked) return locked;

            // 否则，由初始填涂的方块确定填涂模式，并同步到 lockedPaintModes 中
            const mode: PaintMode | undefined =
                block.typeId === constants.CellBlockId ? "mark" : block.typeId === constants.CellMarkedBlockId ? "erase" : undefined;
            if (mode) lockedPaintModes.set(player.id, mode);
            return mode;
        };

        lib.gameSystem.subscribeEvent("playerInteractWithBlockTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => {
            const { player, itemStack: item, isFirstEvent, block } = event;

            event.cancel = !player.hasTag(constants.AllowInteract); // 允许开发者的交互
            if (!this.boardOperable) return; // 在播放动画时也禁止，防止玩家在播放动画时和面板交互

            // --- 1. 在允许的高度下使用格子方块的交互 ---
            if (isCellBlock(item?.typeId ?? "")) {
                const placeLocation = lib.BlockUtils.getPlaceLocation(event);
                if (placeLocation.y === getCurrentTheme(settings).boardCenter.y && !tryHandle(player, placeLocation)) {
                    event.cancel = false;
                    minecraft.system.run(() => this.placeCellBlock(placeLocation));
                    return;
                }
            }

            // --- 2. 与格子方块、标记的格子方块的方块交互，以及和线索方块的交互 ---
            if (isFirstEvent) {
                handledBlocks.delete(player.id);
                lockedPaintModes.delete(player.id);
            }
            const ClueTags = ["picross:clue", "picross:arrow"];
            if (ClueTags.some(clueTag => block.hasTag(clueTag))) {
                if (tryHandle(player, block.location)) return;
                minecraft.system.run(() => this.changeClueAndArrowBlockState(block));
                return;
            }
            const paintMode = resolvePaintMode(player, block, item?.typeId);
            if (paintMode === "mark" && block.typeId === constants.CellBlockId) {
                if (tryHandle(player, block.location)) return;
                minecraft.system.run(() => {
                    player.playAnimation("animation.picross.tool_swing_right", { blendOutTime: 0.1 });
                    lib.PlayerUtils.broadcast({ sound: "block.cartography_table.use", location: block.location });
                    this.setCellBlockMarked(block);
                });
                return;
            }
            if (paintMode === "erase" && block.typeId === constants.CellMarkedBlockId) {
                if (tryHandle(player, block.location)) return;
                minecraft.system.run(() => {
                    player.playAnimation("animation.picross.tool_swing_right", { blendOutTime: 0.1 });
                    lib.PlayerUtils.broadcast({ sound: "item.bone_meal.use", soundOptions: { pitch: 1.5 }, location: block.location });
                    this.setCellBlockUnmarked(block);
                });
                return;
            }
        });
    }

    // ===== 关卡基础操作 =====

    /** 关卡是否已结束。 */
    private finished = false;

    /** 退场流程是否已经启动。 */
    private exiting = false;

    /** 启动关卡。 */
    start() {
        // 播放开始动画
        LevelAnimation.playStartAnimation(this, {
            onBoardAppear: () => {
                lib.PlayerUtils.getAll().forEach(player => player.playMusic("game_1", { loop: true }));
            },
            onFinished: () => {
                // 给予玩家物品
                lib.PlayerUtils.getAll().forEach(player => {
                    lib.ItemUtils.inventory.set(player, 0, constants.PencilAndEraserId, { itemLock: minecraft.ItemLockMode.slot });
                    lib.ItemUtils.inventory.set(player, 1, constants.CellBlockId, { itemLock: minecraft.ItemLockMode.slot });
                    lib.ItemUtils.inventory.set(player, 8, constants.QuitLevelId, { itemLock: minecraft.ItemLockMode.slot });
                });
            },
        });
    }

    /** 结束关卡。 */
    finish() {
        if (this.finished) return;
        this.finished = true;

        // 禁止玩家操作面板
        this.boardOperable = false;

        // 播放结束音乐和动画
        lib.PlayerUtils.getAll().forEach(player => player.playMusic("finish", { loop: true }));
        LevelAnimation.playFinishAnimation(this, {
            onFinished: () => {
                this.exit();
            },
        });
    }

    /** 离开关卡并播放退场动画。 */
    exit() {
        if (this.exiting) return;
        this.exiting = true;

        // 终止所有时间线和事件
        this.menu.runtime();

        // 禁止玩家操作面板
        this.boardOperable = false;

        // 播放结束动画，并在播放结束之后返回菜单
        LevelAnimation.playExitAnimation(this, {
            onSceneLoaded: () => {
                lib.PlayerUtils.getAll().forEach(player => player.runCommand("clear @s"));
            },
            onFadeOut: () => {
                const { page, mode, chapter } = this.menu;
                this.menu.start(page, mode, chapter);
            },
        });
    }

    /** 保存当前的面板。 */
    saveBoard() {}

    /** 加载当前的面板。 */
    loadBoard() {}

    // ===== 面板操作 =====

    /** 本关的面板布局。 */
    readonly boardLayout: BoardLayout;

    /** 关卡的面板是否可操作，当不可操作时会阻止玩家对面板的操作。 */
    boardOperable = false;

    /** 将 Minecraft 层面的方块更改应用到 Picross 游戏实例上。 */
    private applyChangeToGameInstance(location: minecraft.Vector3, state: picross.CellState) {
        // 将 Minecraft 的坐标转化为 Picross 的坐标
        const start = this.boardLayout.startLocation;
        const column = location.x - start.x;
        const row = location.z - start.z;

        // 对行列状态进行修改
        if (state === picross.CellState.Blank) this.game.markBlank(row, column);
        else if (state === picross.CellState.Filled) this.game.markFilled(row, column);
        else if (state === picross.CellState.Unknown) this.game.markUnknown(row, column);

        // 检查谜题是否已解决
        const puzzleSolved = this.game.isSolved();
        if (puzzleSolved) this.finish();
    }

    /** 更改线索方块或箭头方块的状态。 */
    changeClueAndArrowBlockState(block: minecraft.Block) {
        // @ts-ignore
        const isSolved = block.permutation.getState("picross:solved");
        lib.BlockUtils.setState(block, { "picross:solved": !isSolved });
    }

    /** 标记格子方块。会自动判断输入的方块是否为标准格子方块。 */
    setCellBlockMarked(block: minecraft.Block) {
        if (block.typeId !== constants.CellBlockId) return;
        lib.BlockUtils.set({ id: constants.CellMarkedBlockId, location: block.location });
        this.applyChangeToGameInstance(block.location, picross.CellState.Blank);
    }

    /** 取消标记格子方块。 */
    setCellBlockUnmarked(block: minecraft.Block) {
        if (block.typeId !== constants.CellMarkedBlockId) return;
        lib.BlockUtils.set({ id: constants.CellBlockId, location: block.location });
        this.applyChangeToGameInstance(block.location, picross.CellState.Unknown);
    }

    /** 玩家放置格子方块。 */
    placeCellBlock(location: minecraft.Vector3) {
        this.applyChangeToGameInstance(location, picross.CellState.Unknown);
    }

    /** 玩家破坏格子方块。 */
    breakCellBlock(location: minecraft.Vector3) {
        this.applyChangeToGameInstance(location, picross.CellState.Filled);
    }
}

// ===== 关卡面板接口定义 =====

/** 关卡的面板布局。 */
interface BoardLayout {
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
interface BoardVolume {
    readonly from: minecraft.Vector3;
    readonly to: minecraft.Vector3;
}

/** 面板里的一行格子，整行可以一次填充。 */
interface BoardRowVolume extends BoardVolume {
    readonly row: number;
}

/** 面板上的一个数字方块。 */
interface BoardNumber {
    readonly location: minecraft.Vector3;
    readonly value: number;
}

/** 行线索方块，`row` 用于让它跟着所在行一起出现。 */
interface BoardRowClue extends BoardNumber {
    readonly row: number;
}

// ========== 关卡动画 ==========
// 控制游戏关卡的动画。主要负责面板的显示动画、清除动画，以及退出关卡的动画。
// 可以通过 LevelAnimation 的 play*Animation 方法以播放动画。

function isCellBlock(typeId: string): boolean {
    let permutation: minecraft.BlockPermutation;
    try {
        permutation = minecraft.BlockPermutation.resolve(typeId);
    } catch {
        return false;
    }
    return permutation.hasTag(constants.CellBlockId);
}

/** 获取一局数织游戏所对应的面板布局。 */
function getLayout(game: picross.PicrossGame): BoardLayout {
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

/** 代表在开场动画不同的时间点额外执行的函数。 */
interface StartAnimationAdditionalCallback {
    /** 场地加载后执行的函数。
     * @description 动画第 1 步：黑屏淡入后，加载场地，禁止玩家操作，镜头固定在面板上方。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onSceneLoaded?: () => void;

    /** 面板出现时执行的函数。
     * @description 动画第 2 步：黑屏淡出后，面板逐层出现。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onBoardAppear?: () => void;

    /** 动画结束时执行的函数。
     * @description 动画第 3 步：面板出现后，等待一段时间并恢复玩家操作。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onFinished?: () => void;
}

/** 代表在结束动画不同的时间点额外执行的函数。 */
interface FinishAnimationAdditionalCallback {
    /** 动画开始时执行的函数。
     * @description 动画第 1 步：黑屏淡入后，禁止玩家操作，镜头固定在格子区面板上方。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onStarted?: () => void;

    /** 面板擦除时执行的函数。
     * @description 动画第 2 步：黑屏淡出后，面板逐层擦除数字。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但会立刻擦除所有数字。
     */
    onBoardErase?: () => void;

    /** 图案展示时执行的函数。
     * @description 动画第 3 步：数字擦除完毕后，等待一段时间（默认值 4s）展示图案与关卡名。
     * @remarks 在关闭动画后，该动画仍将照常执行。
     */
    onFigureShowing?: () => void;

    /** 动画结束时执行的函数。
     * @description 动画第 4 步：图案与关卡名展示完毕后，等待一段时间（默认值 8s）动画结束。
     * @remarks 在关闭动画后，该动画仍将照常执行。
     */
    onFinished?: () => void;
}

/** 代表在离场动画不同的时间点额外执行的函数。 */
interface ExitAnimationAdditionalCallback {
    /** 场地加载后执行的函数。
     * @description 动画第 1 步：黑屏淡入后，加载场地，禁止玩家操作，镜头固定在面板上方。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onSceneLoaded?: () => void;

    /** 镜头淡出时执行的函数。
     * @description 动画第 2 步：黑屏淡出开始时，恢复玩家操作。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onFadeOut?: () => void;

    /** 动画结束时执行的函数。
     * @description 动画第 3 步：动画结束。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onFinished?: () => void;
}

class LevelAnimation {
    // ===== 通用 =====

    /** 当动画执行失败时执行的回调。 */
    private static onFailed(level: Level, cause: unknown) {
        minecraft.world.sendMessage(`§c关卡出错：${cause}`);
        level.boardOperable = true;
        lib.PlayerUtils.unlockPlayers();
    }

    /** 按 z 轴坐标将方块分层，同一层的会一起出现或一起消失。 */
    private static groupByZ<T extends { readonly location: minecraft.Vector3 }>(items: readonly T[]): Map<number, T[]> {
        const layers = new Map<number, T[]>();
        for (const item of items) {
            const layer = layers.get(item.location.z);
            if (layer === undefined) layers.set(item.location.z, [item]);
            else layer.push(item);
        }
        return layers;
    }

    /** 将给定的各步动画在特定的时间内播放完毕。 */
    private static runSteps(level: Level, steps: (() => void)[], targetTicks: number) {
        /** 动画的总帧数。 */
        const frames = steps.length;

        /** 动画的总时长。 */
        const ticks = Math.max(1, targetTicks);

        /** 动画播放的速率。 */
        const rate = frames / ticks;

        /** 本次动画实际已加载的帧。 */
        let loadedFrames = 0;

        lib.gameSystem.unsubscribeTimeline("runSteps");
        lib.gameSystem.subscribeTimeline("runSteps", time => {
            try {
                /** 本次加载应该显示到的帧（动画速率 x 时间）。 */
                const frameProgress = Math.min(frames, Math.round(rate * time)); // 防止越界

                // 将仍未加载的目标帧加载出来
                while (loadedFrames < frameProgress) {
                    steps[loadedFrames]?.(); // 此时应加载第 n 帧，这时 loadedFrames = n-1，这时它在帧函数数组中的索引刚好是 n-1
                    loadedFrames++;
                }
            } catch (cause) {
                this.onFailed(level, cause);
                return false;
            }

            // 所有帧都加载出来后，立刻终止运行
            if (loadedFrames >= frames) return false;
        });
    }

    /** 获取玩家在播放动画时的站立位置。 */
    private static getStandingLocation(layout: BoardLayout): minecraft.Vector3 {
        return { x: layout.cellCenter.x + 0.5, y: layout.cellCenter.y + 1, z: layout.boardVolume.to.z + 1.5 };
    }

    /** 获取面板格子区的中心坐标。 */
    private static getCellCenter(layout: BoardLayout): minecraft.Vector3 {
        return { x: layout.cellCenter.x + 0.5, y: layout.cellCenter.y, z: layout.cellCenter.z + 0.5 };
    }

    /** 获取整个面板的中心坐标。 */
    private static getPanelCenter(layout: BoardLayout): minecraft.Vector3 {
        const panel = layout.panelVolume;
        // from 是起始方块坐标，to 是结束方块坐标，方块跨 [from, to + 1)，所以几何中心是 (from + to + 1) / 2
        return {
            x: (panel.from.x + panel.to.x + 1) / 2,
            y: layout.cellCenter.y,
            z: (panel.from.z + panel.to.z + 1) / 2,
        };
    }

    /** 获取播放动画时的镜头高度。镜头高度会随着传入面板的大小而动态变化。 */
    private static getCameraHeight(center: minecraft.Vector3, volume: BoardVolume) {
        const halfSpan = Math.max(
            center.x - volume.from.x,
            volume.to.x + 1 - center.x,
            center.z - volume.from.z,
            volume.to.z + 1 - center.z,
        );
        /** 俯视镜头的高度系数。竖直视角约 70°，半幅高度 ≈ 0.7 × 高度，这里取 2 倍再加一点余量。 */
        const CameraFitFactor = 2;
        const fitted = Math.ceil(halfSpan * CameraFitFactor);
        return Math.min(settings.animation.cameraMaxHeight, Math.max(settings.animation.cameraMinHeight, fitted));
    }

    /** 设置玩家的镜头到给定面板布局的几何中心，并将玩家传送到面板的正下方。 */
    private static setCamera(players: minecraft.Player[], layout: BoardLayout, center: minecraft.Vector3, volume: BoardVolume) {
        const cameraLocation = { ...center, y: center.y + this.getCameraHeight(center, volume) };
        players.forEach(player => {
            player.teleport(this.getStandingLocation(layout), { rotation: { x: 0, y: 180 } });
            player.camera.setCamera("minecraft:free", { location: cameraLocation, rotation: { x: 89.9, y: 180 } });
        });
    }

    /** 对玩家的镜头进行淡入淡出操作。 */
    private static fadeCamera(players: minecraft.Player[]) {
        const animation = settings.animation;
        const fadeTime = {
            fadeInTime: animation.playerCameraFadeInTime,
            holdTime: animation.playerCameraHoldTime,
            fadeOutTime: animation.playerCameraFadeOutTime,
        };
        players.forEach(player => player.camera.fade({ fadeTime }));
    }

    // ===== 场地加载 =====

    /** 加载主题的场地。 */
    private static loadScene(animationSeconds = 1) {
        return lib.StructureUtils.placeAsync(getCurrentTheme(settings).structureId, getCurrentTheme(settings).structureLocation, {
            animationMode: minecraft.StructureAnimationMode.Layers,
            animationSeconds,
        });
    }

    /** 生成面板布局的渲染动画。 */
    private static createRenderSteps(layout: BoardLayout): (() => void)[] {
        const steps: (() => void)[] = [];

        // 列线索先按层出现：从面板最上边一路扫到棋盘顶边
        const clueLayers = this.groupByZ(layout.columnClues);
        for (const z of [...clueLayers.keys()].sort((left, right) => left - right)) {
            const layer = clueLayers.get(z);
            steps.push(() => {
                if (layer === undefined) return;
                for (const clue of layer) this.placeNumber(clue.location, clue.value);
            });
        }

        // 接着逐行铺棋盘，行线索和锁定格跟着所在行一起出现
        for (const volume of layout.boardRowVolumes) {
            steps.push(() => {
                lib.BlockUtils.fill({ id: constants.CellBlockId, from: volume.from, to: volume.to }, {});
                for (const clue of layout.rowClues) {
                    if (clue.row === volume.row) this.placeNumber(clue.location, clue.value);
                }
                for (const location of layout.locked) {
                    if (location.z === volume.from.z) lib.BlockUtils.set({ id: constants.CellLockedBlockId, location });
                }
            });
        }

        return steps;
    }

    /** 立刻渲染完成面板布局。 */
    private static renderInstantly(layout: BoardLayout) {
        lib.BlockUtils.fill({ id: constants.CellBlockId, from: layout.boardVolume.from, to: layout.boardVolume.to }, {});

        for (const clue of layout.rowClues) this.placeNumber(clue.location, clue.value);
        for (const clue of layout.columnClues) this.placeNumber(clue.location, clue.value);

        for (const location of layout.locked) lib.BlockUtils.set({ id: constants.CellLockedBlockId, location });
    }

    /** 在面板上放一个线索方块。朝向统一为北。 */
    private static placeNumber(location: minecraft.Vector3, value: number) {
        // 如果越界，直接终止
        if (!Number.isInteger(value) || value < 0 || value > 30) return;

        const numberBlockPrefix = "picross:clue_block_";
        lib.BlockUtils.set({ id: `${numberBlockPrefix}${value}`, location, states: { "minecraft:cardinal_direction": "north" } });
    }

    // ===== 场地擦除 =====

    /** 生成面板布局的擦除动画。 */
    private static createEraseSteps(layout: BoardLayout) {
        const steps: (() => void)[] = [];

        // 线索按 z 收拢，同一层的列线索和行线索会一起消失
        const clueLayers = this.groupByZ([...layout.rowClues, ...layout.columnClues]);

        const boardTop = layout.boardVolume.from.z;
        const boardBottom = layout.boardVolume.to.z;

        // 从最上面一层线索开始扫
        let top = boardTop;
        for (const z of clueLayers.keys()) top = Math.min(top, z);

        for (let z = top; z <= boardBottom; z++) {
            const clues = clueLayers.get(z);
            const rowRect = layout.boardRowVolumes[z - boardTop];

            steps.push(() => {
                // 这一层的线索方块清成空气
                if (clues !== undefined) {
                    for (const clue of clues) lib.BlockUtils.set({ id: "minecraft:air", location: clue.location });
                }

                // 棋盘行：把标记格和锁定格还原成普通格子，已挖开的空气保持不动
                if (rowRect === undefined) return;
                for (let x = rowRect.from.x; x <= rowRect.to.x; x++) {
                    const location = { x, y: rowRect.from.y, z: rowRect.from.z };
                    const block = lib.BlockUtils.get(location);
                    if (block === undefined) continue;
                    if (block.typeId === constants.CellMarkedBlockId || block.typeId === constants.CellLockedBlockId) {
                        lib.BlockUtils.set({ location, id: constants.CellBlockId });
                    }
                }
            });
        }

        return steps;
    }

    // ===== 播放动画 =====

    /** 播放开场动画。可引入`additionalCallback`以在不同的关键帧执行函数。 */
    static playStartAnimation(level: Level, additionalCallback?: StartAnimationAdditionalCallback) {
        const layout = level.boardLayout;
        const animation = settings.animation;
        const players = lib.PlayerUtils.getAll();

        // ===== 关闭动画时 =====
        if (!animation.enabled) {
            this.loadScene().then(
                () => {
                    // --- Step 1：场地加载完毕 ---
                    additionalCallback?.onSceneLoaded?.();

                    // --- Step 2：开始出现面板 ---
                    additionalCallback?.onBoardAppear?.();
                    this.renderInstantly(layout);

                    // --- Step 3：动画结束 ---
                    level.boardOperable = true;
                    additionalCallback?.onFinished?.();
                },
                cause => {
                    this.onFailed(level, cause);
                    return false;
                },
            );
            return;
        }

        // ===== 开启动画时 =====

        /** Step 1：黑屏淡入的时间点。 */
        const step1Tick = animation.playerCameraFadeInTime * 20;

        /** Step 2：黑屏淡出的时间点（step1 + hold + fadeout）。 */
        const step2Tick = step1Tick + (animation.playerCameraHoldTime + animation.playerCameraFadeOutTime) * 20;

        /** 加载面板所需的时间。 */
        const boardTicks = animation.showCellAnimationTime * 20;

        /** Step 3：加载完毕的时间点（step2 + showCell）。 */
        const step3Tick = step2Tick + boardTicks + animation.holdCellTime * 20;

        this.fadeCamera(players);
        lib.gameSystem.unsubscribeTimeline("startAnimation");
        lib.gameSystem.subscribeTimeline("startAnimation", time => {
            try {
                // --- Step 1：场地加载完毕 ---
                if (time === step1Tick) {
                    this.loadScene().then(() => additionalCallback?.onSceneLoaded?.());
                    this.setCamera(players, layout, this.getPanelCenter(layout), layout.panelVolume);
                    lib.PlayerUtils.lockPlayers(players);
                }

                // --- Step 2：开始出现面板 ---
                else if (time === step2Tick) {
                    additionalCallback?.onBoardAppear?.();
                    this.runSteps(level, this.createRenderSteps(layout), boardTicks);
                }

                // --- Step 3：动画结束 ---
                else if (time >= step3Tick) {
                    lib.PlayerUtils.unlockPlayers(players);
                    level.boardOperable = true;
                    additionalCallback?.onFinished?.();
                    return false;
                }
            } catch (cause) {
                this.onFailed(level, cause);
                return false;
            }
        });
    }

    /** 播放关卡结束动画。可引入`additionalCallback`以在不同的关键帧执行函数。 */
    static playFinishAnimation(level: Level, additionalCallback?: FinishAnimationAdditionalCallback) {
        // ===== 变量准备 =====

        const layout = level.boardLayout;
        const animation = settings.animation;
        const players = lib.PlayerUtils.getAll();
        /** 在动作栏标题展示关卡名称。
         * @remarks 由于动作栏标题至多展示约 3 秒且不能添加空字符串以终止，故而需要使用此方法。
         */
        const showFigureName = () => {
            lib.gameSystem.subscribeTimeline("finishAnimationShowActionbar", time => {
                if (time > (animation.holdFigureTime - 3) * 20) return false;
                players.forEach(player => player.onScreenDisplay.setActionBar({ translate: level.game.name }));
            });
        };
        const animationEnabled = animation.enabled;

        /** Step 1：动画开始，黑屏淡入的时间点。关闭动画时在首刻执行。 */
        const step1Tick = animation.playerCameraFadeInTime * 20;

        /** Step 2：擦除数字的时间点（step1 + hold + fadeout）。关闭动画时在首刻执行。 */
        const step2Tick = step1Tick + (animation.playerCameraHoldTime + animation.playerCameraFadeOutTime) * 20;

        /** Step 3：显示图案的时间点（step2 + holdErase）。 */
        const step3Tick = step2Tick + animation.holdEraseTime * 20;

        /** Step 4：结束的时间点（step3 + holdFigure）。 */
        const step4Tick = step3Tick + animation.holdFigureTime * 20;

        // ===== 播放动画 =====

        // 相机黑屏
        if (animationEnabled) this.fadeCamera(players);

        lib.gameSystem.subscribeTimeline("finishAnimation", time => {
            try {
                // --- Step 1：动画开始 ---
                if (time === step1Tick) {
                    additionalCallback?.onStarted?.();
                    level.boardOperable = false;
                    if (animationEnabled) {
                        this.setCamera(players, layout, this.getCellCenter(layout), layout.boardVolume);
                        lib.PlayerUtils.lockPlayers(players);
                    }
                }

                // --- Step 2：擦除数字 ---
                if (time === step2Tick) {
                    additionalCallback?.onBoardErase?.();
                    if (animationEnabled) {
                        this.runSteps(level, this.createEraseSteps(layout), animation.showCellAnimationTime * 20); // 以和显示面板同样的速度擦除数字
                    } else {
                        for (const step of this.createEraseSteps(layout)) step();
                    }
                }

                // --- Step 3：展示图案并播放动作栏标题 ---
                if (time === step3Tick) {
                    additionalCallback?.onFigureShowing?.();
                    // 加载通关图案
                    const structureId = level.figureStructureId;
                    if (structureId) lib.StructureUtils.placeAsync(structureId, level.boardLayout.startLocation);

                    // 显示动作栏标题
                    players.forEach(player => player.onScreenDisplay.setActionBar({ translate: level.game.name }));
                    showFigureName();

                    // 播放音乐
                    lib.PlayerUtils.getAll().forEach(player => player.playMusic("show_picture", { loop: false }));
                }

                // --- Step 4：动画结束 ---
                if (time >= step4Tick) {
                    additionalCallback?.onFinished?.();
                    return false;
                }
            } catch (cause) {
                this.onFailed(level, cause);
                return false;
            }
        });
    }

    /** 播放离场动画。 */
    static playExitAnimation(level: Level, additionalCallback?: ExitAnimationAdditionalCallback) {
        const animation = settings.animation;
        const players = lib.PlayerUtils.getAll();

        // ===== 关闭动画时 =====

        // 直接重置场地并解锁玩家
        if (!animation.enabled) {
            additionalCallback?.onSceneLoaded?.();
            additionalCallback?.onFadeOut?.();
            additionalCallback?.onFinished?.();
            return;
        }

        // ===== 开启动画时 =====

        // 初始化变量
        const step1Tick = animation.playerCameraFadeInTime * 20;
        const step2Tick = step1Tick + animation.playerCameraHoldTime * 20;
        const step3Tick = step2Tick + animation.playerCameraFadeOutTime * 20;

        // 开始时，锁定玩家并黑屏淡入
        lib.PlayerUtils.lockPlayers(players);
        this.fadeCamera(players);
        lib.gameSystem.unsubscribeTimeline("exitAnimation");
        lib.gameSystem.subscribeTimeline("exitAnimation", time => {
            // 淡入结束后，立刻解锁玩家并加载场地，然后终止时间线
            if (time === step1Tick) {
                this.loadScene().then(() => additionalCallback?.onSceneLoaded?.());
            } else if (time === step2Tick) {
                lib.PlayerUtils.unlockPlayers(players);
                additionalCallback?.onFadeOut?.();
            } else if (time >= step3Tick) {
                additionalCallback?.onFinished?.();
                return false;
            }
        });
    }
}
