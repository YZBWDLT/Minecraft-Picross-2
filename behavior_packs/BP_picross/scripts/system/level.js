// *-*-*-*-*-*-* 关卡 *-*-*-*-*-*-*
// 包括主菜单界面、选关界面和游戏关卡本身的定义，
// 前两者将作为广义上的“关卡”。
import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as constants from "../constants";
import * as picross from "./picross";
import { levels } from "../registry/levels";
import { getCurrentTheme } from "../registry/theme";
import { setCurrentPuzzleProvider, settings } from "./settings";
import { LevelAnimation } from "./animation";
// ========== 关卡定义 ==========
/** 代表一个菜单关卡。 */
export class Menu {
    constructor() {
        this.placeEntities();
        // 设置界面要查「当前关卡的谜题」，把取关卡的途径登记过去
        setCurrentPuzzleProvider(() => this.level?.game);
        this.start(constants.MenuPage.ChooseLevel);
        this.activate();
    }
    /** 摆放选关界面的 15 个关卡按钮、翻页条、退出按钮与教程按钮。 */
    placeEntities() {
        const LevelButtonFamily = "picross:level_button";
        const LevelButtonGrid = { columns: 5, spacing: 5, firstX: -10, firstZ: 4 };
        const { boardCenter } = getCurrentTheme(settings);
        const y = boardCenter.y + 1;
        // 清除原有实体
        lib.EntityUtils.removeAll({ families: [LevelButtonFamily] });
        lib.EntityUtils.removeAll({ type: "picross:page" });
        // 关卡实体
        for (let level = 1; level <= 15; level++) {
            const index = level - 1;
            const column = index % LevelButtonGrid.columns;
            const row = Math.floor(index / LevelButtonGrid.columns);
            lib.EntityUtils.add(`picross:level_button_${level}`, {
                x: boardCenter.x + LevelButtonGrid.firstX + column * LevelButtonGrid.spacing + 0.5, // 中心化处理
                y,
                z: boardCenter.z + LevelButtonGrid.firstZ + row * LevelButtonGrid.spacing + 0.5,
            });
        }
        // 翻页条
        lib.EntityUtils.add("picross:page", { x: boardCenter.x + 0.5, y, z: boardCenter.z + 19 });
        // 退出与教程按钮
        lib.EntityUtils.add("picross:level_button_quit", { x: boardCenter.x - 14.5, y, z: boardCenter.z + 1.5 });
        lib.EntityUtils.add("picross:level_button_tutorial", { x: boardCenter.x + 15.5, y, z: boardCenter.z + 1.5 });
    }
    /** 当前所处的页面。 */
    page = constants.MenuPage.MainMenu;
    /** 当前页面所开启的章节。 */
    chapter = 1;
    /** 该选关页面所对应的模式。 */
    mode = constants.Mode.Main;
    /** 当前正在运行的关卡。若当前不存在正在运行的关卡，返回`undefined`。 */
    level;
    /** 启动主菜单。 */
    start(page, mode = constants.Mode.Main, chapter = 1) {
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
    startLevel(level) {
        const levelData = levels[this.mode][this.chapter]?.[level - 1];
        if (!levelData)
            return minecraft.world.sendMessage(`§c不合法的关卡。请确认关卡 ${this.mode}: ${this.chapter}-${level} 是否存在`);
        this.level = new Level(this, levelData);
        lib.PlayerUtils.getAll().forEach(player => player.stopMusic());
    }
    /** 当主菜单初始化或玩家重新进入时，初始化玩家。 */
    initPlayer(player) {
        player.playMusic("select_common_level", { loop: true, fade: 1 });
        lib.ItemUtils.removeItem(player);
    }
    /** 清空上一阶段的时间线与事件，重新挂上主菜单需要的监听。 */
    activate() {
        // ===== 终止所有时间线和事件 =====
        lib.gameSystem.unsubscribeAllTimelines();
        lib.gameSystem.unsubscribeAllEvents();
        // ===== 玩家破坏方块检测 =====
        // 阻止玩家破坏一切方块，不阻止开发者
        lib.gameSystem.subscribeEvent("playerBreakBlockTest", minecraft.world.beforeEvents.playerBreakBlock, event => {
            event.cancel = !event.player.hasTag(constants.AllowBreakBlock);
        });
        // ===== 玩家与方块交互检测 =====
        // 阻止玩家的一切交互，不阻止开发者
        lib.gameSystem.subscribeEvent("playerInteractWithBlockTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => {
            event.cancel = !event.player.hasTag(constants.AllowInteract);
            if (!event.isFirstEvent)
                return;
            // 如果玩家和关卡编号交互，则尝试启动关卡（临时）
            if (event.block.typeId === "picross:clue_block_1")
                minecraft.system.run(() => this.startLevel(1));
            else if (event.block.typeId === "picross:clue_block_2")
                minecraft.system.run(() => this.startLevel(2));
            else if (event.block.typeId === "picross:clue_block_3")
                minecraft.system.run(() => this.startLevel(3));
            else if (event.block.typeId === "picross:clue_block_4")
                minecraft.system.run(() => this.startLevel(4));
            else if (event.block.typeId === "picross:clue_block_5")
                minecraft.system.run(() => this.startLevel(5));
            else if (event.block.typeId === "picross:clue_block_6")
                minecraft.system.run(() => this.startLevel(6));
            else if (event.block.typeId === "picross:clue_block_7")
                minecraft.system.run(() => this.startLevel(7));
            else if (event.block.typeId === "picross:clue_block_8")
                minecraft.system.run(() => this.startLevel(8));
            else if (event.block.typeId === "picross:clue_block_9")
                minecraft.system.run(() => this.startLevel(9));
            else if (event.block.typeId === "picross:clue_block_10")
                minecraft.system.run(() => this.startLevel(10));
            else if (event.block.typeId === "picross:clue_block_11")
                minecraft.system.run(() => this.startLevel(11));
            else if (event.block.typeId === "picross:clue_block_12")
                minecraft.system.run(() => this.startLevel(12));
            else if (event.block.typeId === "picross:clue_block_13")
                minecraft.system.run(() => this.startLevel(13));
            else if (event.block.typeId === "picross:clue_block_14")
                minecraft.system.run(() => this.startLevel(14));
            else if (event.block.typeId === "picross:clue_block_15")
                minecraft.system.run(() => this.startLevel(15));
        });
        // ===== 有新玩家加入时 =====
        // 播放音乐
        lib.gameSystem.subscribeEvent("playerJoinGame", minecraft.world.afterEvents.playerSpawn, event => {
            const { initialSpawn, player } = event;
            if (!initialSpawn)
                return;
            this.initPlayer(player);
        });
    }
}
/** 代表一个普通关卡。 */
export class Level {
    constructor(menu, data) {
        this.menu = menu;
        this.game = new picross.PicrossGame(data, data);
        this.boardLayout = getLayout(this.game);
        this.figureStructureId = data.figureStructureId;
        this.name = data.name;
        this.activate();
        this.start();
    }
    /** 该关卡对应的选关界面。 */
    menu;
    /** 代表本关使用的数织实例。 */
    game;
    /** 通关后展示的图案结构 ID。 */
    figureStructureId;
    /** 本关的名称，应指定为语言文件键名。 */
    name;
    /** 清空上一阶段的时间线与事件，重新挂上本关卡需要的监听。 */
    activate() {
        // 终止所有时间线和事件
        lib.gameSystem.unsubscribeAllTimelines();
        lib.gameSystem.unsubscribeAllEvents();
        // ===== 玩家破坏方块检测 =====
        // 阻止玩家破坏除了格子方块之外的一切方块，不阻止开发者
        lib.gameSystem.subscribeEvent("playerBreakBlockTest", minecraft.world.beforeEvents.playerBreakBlock, event => {
            const { block, player } = event;
            event.cancel = !player.hasTag(constants.AllowBreakBlock);
            if (!this.boardOperable)
                return; // 在播放动画时也禁止，防止玩家在播放动画时和面板交互
            if (block.hasTag(constants.CellBlockId)) {
                event.cancel = false;
                minecraft.system.run(() => this.breakCellBlock(block.location));
            }
        });
        // ===== 玩家使用物品检测 =====
        // 当玩家使用了退出物品后，离开关卡
        lib.gameSystem.subscribeEvent("playerUseItemTest", minecraft.world.afterEvents.itemUse, event => {
            const { itemStack } = event;
            if (itemStack.typeId === constants.QuitLevelId)
                this.exit();
        });
        /** 每位玩家本轮按住期间已经处理过的方块。 */
        const handledBlocks = new Map();
        /** 每位玩家本轮按住期间锁定的工具模式，只有「铅笔和橡皮」会用到。 */
        const lockedPaintModes = new Map();
        /** 尝试处理正被交互的格子方块/标记的格子方块。
         * @returns 返回格子方块/标记的格子方块在本轮交互中是否已被交互过。
         */
        const tryHandle = (player, location) => {
            let handled = handledBlocks.get(player.id);
            if (!handled) {
                handled = new Set();
                handledBlocks.set(player.id, handled);
            }
            const key = lib.Vector3Utils.toString(location);
            if (handled.has(key))
                return true;
            handled.add(key);
            return false;
        };
        /** 解析铅笔、橡皮、铅笔和橡皮在本次交互中使用的填涂模式。
         * @returns 当初始填涂的方块不是格子方块/标记的格子方块时、或不为铅笔、橡皮、铅笔与橡皮中的任意一个时返回 `undefined`（不锁定）。
         */
        const resolvePaintMode = (player, block, tool) => {
            // 当使用对应工具时，使用对应模式
            if (tool === constants.PencilId)
                return "mark";
            if (tool === constants.EraserId)
                return "erase";
            if (tool !== constants.PencilAndEraserId)
                return undefined;
            // 如果已经确定过填涂模式，则直接使用之
            const locked = lockedPaintModes.get(player.id);
            if (locked)
                return locked;
            // 否则，由初始填涂的方块确定填涂模式，并同步到 lockedPaintModes 中
            const mode = block.typeId === constants.CellBlockId ? "mark" : block.typeId === constants.CellMarkedBlockId ? "erase" : undefined;
            if (mode)
                lockedPaintModes.set(player.id, mode);
            return mode;
        };
        /** 是否为格子方块。 */
        const isCellBlock = (typeId) => {
            let permutation;
            try {
                permutation = minecraft.BlockPermutation.resolve(typeId);
            }
            catch {
                return false;
            }
            return permutation.hasTag(constants.CellBlockId);
        };
        const ClueTags = ["picross:clue", "picross:arrow"];
        lib.gameSystem.subscribeEvent("playerInteractWithBlockTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => {
            const { player, itemStack: item, isFirstEvent, block } = event;
            event.cancel = !player.hasTag(constants.AllowInteract); // 允许开发者的交互
            if (!this.boardOperable)
                return; // 在播放动画时也禁止，防止玩家在播放动画时和面板交互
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
            if (ClueTags.some(clueTag => block.hasTag(clueTag))) {
                if (tryHandle(player, block.location))
                    return;
                minecraft.system.run(() => this.changeClueAndArrowBlockState(block));
                return;
            }
            const paintMode = resolvePaintMode(player, block, item?.typeId);
            if (paintMode === "mark" && block.typeId === constants.CellBlockId) {
                if (tryHandle(player, block.location))
                    return;
                minecraft.system.run(() => {
                    player.playAnimation("animation.picross.tool_swing_right", { blendOutTime: 0.1 });
                    lib.PlayerUtils.broadcast({ sound: "block.cartography_table.use", location: block.location });
                    this.setCellBlockMarked(block);
                });
                return;
            }
            if (paintMode === "erase" && block.typeId === constants.CellMarkedBlockId) {
                if (tryHandle(player, block.location))
                    return;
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
    finished = false;
    /** 退场流程是否已经启动。 */
    exiting = false;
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
        if (this.finished)
            return;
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
        if (this.exiting)
            return;
        this.exiting = true;
        // 终止所有时间线和事件，重新挂上菜单的监听
        this.menu.activate();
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
    saveBoard() { }
    /** 加载当前的面板。 */
    loadBoard() { }
    // ===== 面板操作 =====
    /** 本关的面板布局。 */
    boardLayout;
    /** 关卡的面板是否可操作，当不可操作时会阻止玩家对面板的操作。 */
    boardOperable = false;
    /** 将 Minecraft 层面的方块更改应用到 Picross 游戏实例上。 */
    applyChangeToGameInstance(location, state) {
        // 将 Minecraft 的坐标转化为 Picross 的坐标
        const start = this.boardLayout.startLocation;
        const column = location.x - start.x;
        const row = location.z - start.z;
        // 对行列状态进行修改
        if (state === picross.CellState.Blank)
            this.game.markBlank(row, column);
        else if (state === picross.CellState.Filled)
            this.game.markFilled(row, column);
        else if (state === picross.CellState.Unknown)
            this.game.markUnknown(row, column);
        // 检查谜题是否已解决
        const puzzleSolved = this.game.isSolved();
        if (puzzleSolved)
            this.finish();
    }
    /** 更改线索方块或箭头方块的状态。 */
    changeClueAndArrowBlockState(block) {
        // @ts-ignore
        const isSolved = block.permutation.getState("picross:solved");
        lib.BlockUtils.setState(block, { "picross:solved": !isSolved });
    }
    /** 标记格子方块。会自动判断输入的方块是否为标准格子方块。 */
    setCellBlockMarked(block) {
        if (block.typeId !== constants.CellBlockId)
            return;
        lib.BlockUtils.set({ id: constants.CellMarkedBlockId, location: block.location });
        this.applyChangeToGameInstance(block.location, picross.CellState.Blank);
    }
    /** 取消标记格子方块。 */
    setCellBlockUnmarked(block) {
        if (block.typeId !== constants.CellMarkedBlockId)
            return;
        lib.BlockUtils.set({ id: constants.CellBlockId, location: block.location });
        this.applyChangeToGameInstance(block.location, picross.CellState.Unknown);
    }
    /** 玩家放置格子方块。 */
    placeCellBlock(location) {
        this.applyChangeToGameInstance(location, picross.CellState.Unknown);
    }
    /** 玩家破坏格子方块。 */
    breakCellBlock(location) {
        this.applyChangeToGameInstance(location, picross.CellState.Filled);
    }
}
/** 获取一局数织游戏所对应的面板布局。 */
function getLayout(game) {
    const rowClues = game.rowClues;
    const columnClues = game.columnClues;
    const height = rowClues.length;
    const width = columnClues.length;
    if (height === 0 || width === 0)
        throw new Error("面板尺寸为 0，无法放置面板");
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
    const boardRowVolumes = [];
    for (let row = 0; row < height; row++) {
        boardRowVolumes.push({
            row,
            from: { x: boardX, y: cellY, z: boardZ + row },
            to: { x: boardX + width - 1, y: cellY, z: boardZ + row },
        });
    }
    // 行线索：右对齐到面板左边
    const rowClueList = [];
    for (let row = 0; row < height; row++) {
        const clue = rows[row];
        if (clue === undefined)
            continue;
        for (let index = 0; index < clue.length; index++) {
            const value = clue[index];
            if (value === undefined)
                continue;
            rowClueList.push({
                row,
                value,
                location: { x: boardX - (clue.length - index), y: numberY, z: boardZ + row },
            });
        }
    }
    // 列线索：下对齐到面板上边
    const columnClueList = [];
    for (let column = 0; column < width; column++) {
        const clue = columns[column];
        if (clue === undefined)
            continue;
        for (let index = 0; index < clue.length; index++) {
            const value = clue[index];
            if (value === undefined)
                continue;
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
