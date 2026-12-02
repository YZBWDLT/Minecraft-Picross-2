// *-*-*-*-*-*-* 关卡 *-*-*-*-*-*-*
// 游戏关卡本身的定义：面板操作、方块交互与关卡流程。
import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as constants from "../constants";
import * as picross from "./picross";
import { getCurrentTheme } from "../registry/theme";
import { settings } from "./settings";
import { LevelAnimation } from "./animation";
import { progress } from "./progress";
import { getLayout } from "./board";
/** 代表一个普通关卡。 */
export class Level {
    constructor(menu, data, level) {
        this.menu = menu;
        this.game = new picross.PicrossGame(data, data);
        this.boardLayout = getLayout(this.game);
        this.figureStructureId = data.figureStructureId;
        this.name = data.name;
        this.level = level;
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
    /** 本关的关卡编号。 */
    level;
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
        // ===== 玩家与方块交互检测 =====
        lib.gameSystem.subscribeEvent("playerInteractWithBlockTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => this.handleBoardInteract(event));
    }
    // ===== 面板交互 =====
    /** 每位玩家本轮按住期间已经处理过的方块。 */
    handledBlocks = new Map();
    /** 每位玩家本轮按住期间锁定的填涂模式。 */
    lockedPaintModes = new Map();
    /** 处理玩家与面板的交互。
     * @remarks 默认拦下玩家的一切交互，只有「用格子方块复原」这一支会放行给原版处理。
     */
    handleBoardInteract(event) {
        const { player, itemStack: item, isFirstEvent, block } = event;
        // 默认拦掉一切交互，只给开发者放行
        event.cancel = !player.hasTag(constants.AllowInteract);
        if (!this.boardOperable)
            return; // 在播放动画时也禁止，防止玩家在播放动画时和面板交互
        // 新一轮交互开始，清掉上一轮记下的方块与本轮锁定的模式
        if (isFirstEvent) {
            this.handledBlocks.delete(player.id);
            this.lockedPaintModes.delete(player.id);
        }
        // --- 1. 用格子方块复原挖错的格子 ---
        if (item?.typeId === constants.CellBlockId) {
            const placeLocation = lib.BlockUtils.getPlaceLocation(event);
            if (placeLocation.y === getCurrentTheme(settings).boardCenter.y) {
                event.cancel = false;
                minecraft.system.run(() => this.placeCellBlock(placeLocation));
                return;
            }
        }
        // --- 2. 用道具标记格子方块、线索方块与箭头方块 ---
        const paintMode = this.resolvePaintMode(player, block, item?.typeId);
        if (paintMode === undefined)
            return; // 空手与其它物品都不能标记
        // 线索方块与箭头方块：mark 只负责标为已解，erase 只负责标回未解
        if (constants.ClueTags.some(clueTag => block.hasTag(clueTag))) {
            const solved = paintMode === "mark";
            if (this.isClueSolved(block) === solved)
                return; // 已经是这个状态，不重复处理
            this.paint(player, block, paintMode === "mark"
                ? { sound: "block.cartography_table.use" }
                : { sound: "item.bone_meal.use", soundOptions: { pitch: 1.5 } }, () => this.changeClueAndArrowBlockState(block, solved));
            return;
        }
        // 格子方块：mark 把格子方块标成标记的格子方块，erase 把标记的格子方块还原成格子方块
        if (paintMode === "mark" && block.typeId === constants.CellBlockId) {
            this.paint(player, block, { sound: "block.cartography_table.use" }, () => this.setCellBlockMarked(block));
        }
        else if (paintMode === "erase" && block.typeId === constants.CellMarkedBlockId) {
            this.paint(player, block, { sound: "item.bone_meal.use", soundOptions: { pitch: 1.5 } }, () => this.setCellBlockUnmarked(block));
        }
    }
    /** 尝试处理正被交互的方块。
     * @returns 返回该方块在本轮交互中是否已被交互过。
     */
    tryHandle(player, location) {
        let handled = this.handledBlocks.get(player.id);
        if (!handled) {
            handled = new Set();
            this.handledBlocks.set(player.id, handled);
        }
        const key = lib.Vector3Utils.toString(location);
        if (handled.has(key))
            return true;
        handled.add(key);
        return false;
    }
    /** 线索方块、箭头方块是否已被标记为已解。 */
    isClueSolved(block) {
        // @ts-ignore 原版补全没有考虑附加包的自定义状态
        return block.permutation.getState("picross:solved") === true;
    }
    /** 解析铅笔、橡皮、铅笔和橡皮在本次交互中使用的填涂模式。
     * @returns 当交互的方块不是格子方块、标记的格子方块、线索方块、箭头方块时；或不为铅笔、橡皮、铅笔与橡皮中的任意一个时返回 `undefined`。
     */
    resolvePaintMode(player, block, tool) {
        // 当使用对应工具时，使用对应模式
        if (tool === constants.PencilId)
            return "mark";
        if (tool === constants.EraserId)
            return "erase";
        if (tool !== constants.PencilAndEraserId)
            return undefined; // 空手与其它物品都不能标记
        // 如果已经确定过填涂模式，则直接使用之
        const locked = this.lockedPaintModes.get(player.id);
        if (locked)
            return locked;
        // 否则，由初始交互的方块的当前状态确定这一笔是标记还是取消，并同步到 lockedPaintModes 中
        let mode;
        if (block.typeId === constants.CellBlockId)
            mode = "mark";
        else if (block.typeId === constants.CellMarkedBlockId)
            mode = "erase";
        else if (constants.ClueTags.some(tag => block.hasTag(tag)))
            mode = this.isClueSolved(block) ? "erase" : "mark";
        if (mode)
            this.lockedPaintModes.set(player.id, mode);
        return mode;
    }
    /** 进行涂画操作。 */
    paint(player, block, feedback, apply) {
        if (this.tryHandle(player, block.location))
            return;
        minecraft.system.run(() => {
            player.playAnimation("animation.picross.tool_swing_right", { blendOutTime: 0.1 });
            lib.PlayerUtils.broadcast({ sound: feedback.sound, soundOptions: feedback.soundOptions, location: block.location });
            apply();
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
                this.setGrid();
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
        // 标记关卡已完成
        progress.markCleared(this.menu.mode, this.menu.chapter, this.level);
        // 撤销辅助网格
        this.removeGrid();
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
        // 撤销辅助网格
        this.removeGrid();
        // 播放结束动画，并在播放结束之后返回菜单
        LevelAnimation.playExitAnimation(this, {
            onSceneLoaded: () => {
                lib.PlayerUtils.getAll().forEach(player => player.runCommand("clear @s"));
            },
            onFadeOut: () => {
                const { page, mode, chapter } = this.menu;
                // 退出或通关后回到菜单时，默认选中刚才这一关
                this.menu.start(page, mode, chapter, this.level);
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
    /** 更改线索方块或箭头方块的已解状态。 */
    changeClueAndArrowBlockState(block, solved) {
        lib.BlockUtils.setState(block, { "picross:solved": solved });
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
    // ===== 设置辅助网格 =====
    /** 罗列辅助网格的所有方块。每块 5×5 的区域用一个结构方块罩住，不足 5 的部分单独用一个。 */
    getGridTiles() {
        const { startLocation, boardVolume } = this.boardLayout;
        const width = boardVolume.to.x - boardVolume.from.x + 1;
        const height = boardVolume.to.z - boardVolume.from.z + 1;
        // 结构方块沉到格子层下方两格，边框正好从格子层的底面罩到顶面，方块本体就藏在里面
        const y = getCurrentTheme(settings).boardCenter.y - 2;
        const tiles = [];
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
        for (const { structureId, location } of this.getGridTiles())
            lib.StructureUtils.placeAsync(structureId, location);
    }
    /** 移除场景的辅助网格。 */
    removeGrid() {
        for (const { location } of this.getGridTiles()) {
            if (!lib.BlockUtils.match({ id: "minecraft:structure_block", location }))
                continue;
            lib.BlockUtils.set({ id: "minecraft:air", location });
        }
    }
}
