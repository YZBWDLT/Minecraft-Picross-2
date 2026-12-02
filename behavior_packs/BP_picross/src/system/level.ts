// *-*-*-*-*-*-* 关卡 *-*-*-*-*-*-*
// 游戏关卡本身的定义：面板操作、方块交互与关卡流程。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as constants from "../constants";
import * as picross from "./picross";
import type { LevelData } from "../registry/levels";
import { getCurrentTheme } from "../registry/theme";
import { settings } from "./settings";
import { LevelAnimation } from "./animation";
import { progress } from "./progress";
import type { Menu } from "./menu";
import { type BoardLayout, getLayout } from "./board";

/** 代表一个普通关卡。 */
export class Level {
    constructor(menu: Menu, data: LevelData, level: number) {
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
    readonly menu: Menu;

    /** 代表本关使用的数织实例。 */
    readonly game: picross.PicrossGame;

    /** 通关后展示的图案结构 ID。 */
    readonly figureStructureId: string | undefined;

    /** 本关的名称，应指定为语言文件键名。 */
    readonly name: string | undefined;

    /** 本关的关卡编号。 */
    readonly level: number;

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

        /** 是否为格子方块。 */
        const isCellBlock = (typeId: string): boolean => {
            let permutation: minecraft.BlockPermutation;
            try {
                permutation = minecraft.BlockPermutation.resolve(typeId);
            } catch {
                return false;
            }
            return permutation.hasTag(constants.CellBlockId);
        };

        const ClueTags = ["picross:clue", "picross:arrow"];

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
                this.setGrid();
            },
        });
    }

    /** 结束关卡。 */
    finish() {
        if (this.finished) return;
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
        if (this.exiting) return;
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

    // ===== 设置辅助网格 =====

    /** 罗列辅助网格的所有方块。每块 5×5 的区域用一个结构方块罩住，不足 5 的部分单独用一个。 */
    private getGridTiles() {
        const { startLocation, boardVolume } = this.boardLayout;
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
}
